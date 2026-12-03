-- =====================================================================
-- Mon Garde-Manger — schéma de la base Supabase
-- À copier-coller en entier dans Supabase > SQL Editor > New query > Run
-- (peut être relancé sans risque : il ne recrée que ce qui manque)
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Foyers et membres ----------
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  invite_code text not null unique,
  created_at  timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null default auth.uid(),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);

-- ---------- Données du garde-manger ----------
create table if not exists public.categories (
  id           uuid primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  key          text,                       -- clé des catégories par défaut (null si créée à la main)
  name         text not null,
  icon         text,
  position     int  not null default 0,
  deleted      boolean not null default false,
  updated_at   timestamptz not null default now()
);

create table if not exists public.items (
  id               uuid primary key,
  household_id     uuid not null references public.households(id) on delete cascade,
  barcode          text,
  name             text not null,
  brand            text,
  image_url        text,                   -- URL Open Food Facts ou petite photo (data URL)
  size             text,                   -- contenance
  category_id      uuid,
  expiry           date,                   -- date de péremption
  expiry_precision text not null default 'day',  -- 'day' ou 'month'
  quantity         int  not null default 1,
  added_at         timestamptz not null default now(),
  deleted          boolean not null default false,
  updated_at       timestamptz not null default now()
);

-- Mémoire des corrections : code-barres -> catégorie
create table if not exists public.barcode_categories (
  household_id uuid not null references public.households(id) on delete cascade,
  barcode      text not null,
  category_id  uuid,
  updated_at   timestamptz not null default now(),
  primary key (household_id, barcode)
);

create index if not exists items_household_idx on public.items(household_id);
create index if not exists categories_household_idx on public.categories(household_id);

-- ---------- « La dernière modification gagne » ----------
-- Si un téléphone resté hors ligne envoie une version plus ancienne
-- qu'une modification déjà reçue, elle est ignorée.
create or replace function public.keep_newest()
returns trigger language plpgsql as $$
begin
  if new.updated_at < old.updated_at then
    return null;  -- on garde la version la plus récente
  end if;
  return new;
end $$;

drop trigger if exists items_keep_newest on public.items;
create trigger items_keep_newest before update on public.items
  for each row execute function public.keep_newest();
drop trigger if exists categories_keep_newest on public.categories;
create trigger categories_keep_newest before update on public.categories
  for each row execute function public.keep_newest();
drop trigger if exists barcodes_keep_newest on public.barcode_categories;
create trigger barcodes_keep_newest before update on public.barcode_categories
  for each row execute function public.keep_newest();

-- ---------- Sécurité : chaque foyer ne voit que ses données ----------
create or replace function public.is_member(hid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from household_members where household_id = hid and user_id = auth.uid());
$$;

alter table public.households         enable row level security;
alter table public.household_members  enable row level security;
alter table public.categories         enable row level security;
alter table public.items              enable row level security;
alter table public.barcode_categories enable row level security;

drop policy if exists "membres lisent leur foyer" on public.households;
create policy "membres lisent leur foyer" on public.households
  for select using (public.is_member(id));

drop policy if exists "membres voient les membres" on public.household_members;
create policy "membres voient les membres" on public.household_members
  for select using (user_id = auth.uid() or public.is_member(household_id));

drop policy if exists "membres gèrent les catégories" on public.categories;
create policy "membres gèrent les catégories" on public.categories
  for all using (public.is_member(household_id)) with check (public.is_member(household_id));

drop policy if exists "membres gèrent les produits" on public.items;
create policy "membres gèrent les produits" on public.items
  for all using (public.is_member(household_id)) with check (public.is_member(household_id));

drop policy if exists "membres gèrent la mémoire" on public.barcode_categories;
create policy "membres gèrent la mémoire" on public.barcode_categories
  for all using (public.is_member(household_id)) with check (public.is_member(household_id));

-- ---------- Créer / rejoindre un foyer ----------
-- Code d'invitation de 6 caractères, sans caractères ambigus (0/O, 1/I…)
create or replace function public.create_household(p_name text)
returns public.households language plpgsql security definer set search_path = public as $$
declare
  h public.households;
  code text;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from households where invite_code = code);
  end loop;
  insert into households(name, invite_code) values (coalesce(nullif(trim(p_name), ''), 'Mon foyer'), code) returning * into h;
  insert into household_members(household_id, user_id) values (h.id, auth.uid());
  return h;
end $$;

create or replace function public.join_household(p_code text)
returns public.households language plpgsql security definer set search_path = public as $$
declare h public.households;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  select * into h from households where invite_code = upper(trim(p_code));
  if h.id is null then raise exception 'Code d''invitation introuvable'; end if;
  insert into household_members(household_id, user_id) values (h.id, auth.uid()) on conflict do nothing;
  return h;
end $$;

revoke all on function public.create_household(text) from public, anon;
revoke all on function public.join_household(text)  from public, anon;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.join_household(text)  to authenticated;

-- ---------- Droits d'accès pour les utilisateurs connectés ----------
-- (les projets Supabase récents ne les donnent plus automatiquement ;
--  les règles RLS ci-dessus limitent toujours chacun à son foyer)
grant usage on schema public to authenticated;
grant select on public.households, public.household_members to authenticated;
grant select, insert, update, delete on public.categories, public.items, public.barcode_categories to authenticated;

-- ---------- Temps réel ----------
do $$
begin
  begin alter publication supabase_realtime add table public.items;              exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.categories;         exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.barcode_categories; exception when duplicate_object then null; end;
end $$;
