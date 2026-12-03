# 🥫 Mon Garde-Manger

Application web installable (PWA) pour gérer le stock de produits du foyer, partagée entre plusieurs téléphones (Android et iPhone).

- **Scan des codes-barres** (EAN-13, EAN-8, UPC) avec la caméra arrière, et identification automatique via Open Food Facts, Open Beauty Facts et Open Products Facts.
- **Classement automatique** dans 14 catégories modifiables. L'appli mémorise vos corrections pour chaque code-barres.
- **Pastilles de péremption** 🟢 🟠 🔴 recalculées chaque jour, avec un symbole (✓ ! ✕) pour les daltoniens.
- **Foyer partagé** avec un code d'invitation ou un QR code, et **synchronisation en temps réel**.
- **Fonctionne hors ligne** : les modifications sont envoyées au retour du réseau.
- Recherche instantanée, filtres (catégories, statut, dates), tri, écran « À consommer en priorité », notifications, export CSV/JSON, mode sombre.

---

## Sommaire

0. [Essayer tout de suite (sans rien configurer)](#0-essayer-tout-de-suite)
1. [Configurer le serveur gratuit Supabase](#1-configurer-le-serveur-gratuit-supabase)
2. [Mettre l'appli en ligne gratuitement](#2-mettre-lappli-en-ligne-gratuitement)
3. [Installer l'appli sur les téléphones](#3-installer-lappli-sur-les-téléphones)
4. [Créer le foyer et inviter les autres membres](#4-créer-le-foyer-et-inviter-les-autres-membres)
5. [Organisation du code](#5-organisation-du-code)
6. [Questions fréquentes](#6-questions-fréquentes)

---

## 0. Essayer tout de suite

Sans serveur, l'appli fonctionne en **mode local** : tout marche sur un seul appareil, sans partage.

Sur l'ordinateur, dans ce dossier :

```powershell
npx serve .
```

Ouvrez ensuite l'adresse affichée (souvent `http://localhost:3000`), puis touchez **« Charger les données de démo »** : 25 produits répartis sur 12 catégories et les 3 couleurs.

> Il faut passer par un petit serveur (`npx serve`) : ouvrir directement `index.html` en double-cliquant ne fonctionne pas, car les navigateurs bloquent les modules JavaScript en `file://`.
> La caméra ne fonctionne qu'en **HTTPS** (ou sur `localhost`). Pour tester le scan sur un téléphone, passez par l'étape 2.

---

## 1. Configurer le serveur gratuit Supabase

Supabase héberge la base de données partagée. L'offre gratuite suffit largement pour un foyer.

1. Créez un compte sur **https://supabase.com** (bouton *Start your project*, connexion possible avec GitHub).
2. **New project** : choisissez un nom (ex. `garde-manger`), un mot de passe de base de données (notez-le), la région **West EU (Paris)** ou **Central EU (Frankfurt)**, puis **Create new project**. Patientez 1 à 2 minutes.
3. **Créer les tables** : menu de gauche **SQL Editor**, puis **New query**. Copiez-collez **tout** le contenu du fichier [`supabase/schema.sql`](supabase/schema.sql), puis cliquez sur **Run**. Le message *Success. No rows returned* doit s'afficher.
4. **Autoriser la connexion anonyme** (personne n'a besoin de créer de compte) : **Authentication → Sign In / Providers** (ou *Providers* selon la version), section **Anonymous Sign-Ins**, activez **Allow anonymous sign-ins**, puis **Save**.
5. **Vérifier le temps réel** : **Database → Publications → supabase_realtime**. Les tables `items`, `categories` et `barcode_categories` doivent être cochées (le script s'en charge normalement).
6. **Récupérer les clés** : **Project Settings → API** (ou *Data API*) :
   - **Project URL**, de la forme `https://abcdefgh.supabase.co`
   - **anon public key** (ou *Publishable key*), une longue chaîne
7. Ouvrez [`js/config.js`](js/config.js) et collez-les :

   ```js
   export const SUPABASE_URL = 'https://abcdefgh.supabase.co';
   export const SUPABASE_ANON_KEY = 'eyJhbGciOi...';
   ```

> 🔒 La clé *anon* est faite pour être publique. La sécurité vient des règles RLS du script : un téléphone ne voit que les foyers dont il est membre, et il faut connaître le code d'invitation pour rejoindre un foyer.
>
> ⚠️ Un projet Supabase gratuit est **mis en pause après 7 jours sans aucune activité**. Une utilisation régulière suffit à l'éviter. S'il est en pause, il se relance en un clic depuis le tableau de bord, sans perte de données.

---

## 2. Mettre l'appli en ligne gratuitement

L'appli est un simple dossier de fichiers statiques : il n'y a **rien à compiler**. Trois solutions au choix.

### Option A : Netlify Drop (la plus simple, sans compte Git)

1. Allez sur **https://app.netlify.com/drop** et créez un compte gratuit.
2. Faites glisser le dossier **`mon-garde-manger`** entier dans la page.
3. En quelques secondes, vous obtenez une adresse du type `https://nom-au-hasard.netlify.app`.
4. Facultatif : **Site configuration → Change site name** pour choisir une adresse plus parlante (ex. `garde-manger-famille.netlify.app`).
5. **Mise à jour** : onglet **Deploys**, puis faites de nouveau glisser le dossier.

### Option B : Vercel

1. Créez un compte sur **https://vercel.com** et installez l'outil : `npm i -g vercel`.
2. Dans le dossier du projet, lancez `vercel`, puis `vercel --prod`. Acceptez les choix proposés (aucune commande de build).

### Option C : GitHub Pages

1. Créez un dépôt sur **https://github.com/new** (ex. `garde-manger`).
2. **Add file → Upload files** : déposez le *contenu* du dossier (`index.html` doit être à la racine), puis **Commit changes**.
3. **Settings → Pages** : *Source* = **Deploy from a branch**, *Branch* = `main` et `/ (root)`, puis **Save**.
4. Au bout d'une minute, l'appli est disponible sur `https://votre-pseudo.github.io/garde-manger/`.

> 🔁 **Après chaque mise à jour du code**, augmentez le numéro `VERSION` en haut de [`sw.js`](sw.js) (ex. `gm-v1` → `gm-v2`). Sinon, les téléphones garderont l'ancienne version en cache.

---

## 3. Installer l'appli sur les téléphones

### 📱 iPhone (Safari obligatoire)

1. Ouvrez l'adresse de l'appli dans **Safari** (pas Chrome : sur iPhone, seul Safari peut ajouter une appli à l'écran d'accueil).
2. Touchez le bouton **Partager** (le carré avec une flèche vers le haut).
3. Faites défiler et touchez **« Sur l'écran d'accueil »**.
4. Validez avec **Ajouter**. L'icône *Garde-Manger* apparaît.
5. Ouvrez l'appli **depuis cette icône**, puis autorisez la caméra au premier scan.

> Notifications sur iPhone : elles demandent iOS 16.4 ou plus récent, et l'appli doit être ouverte depuis l'icône de l'écran d'accueil.

### 🤖 Android (Chrome)

1. Ouvrez l'adresse de l'appli dans **Chrome**.
2. Une bannière **« Installer l'application »** apparaît. Sinon : menu **⋮**, puis **« Ajouter à l'écran d'accueil »** ou **« Installer l'application »**. Le bouton **Installer** est aussi disponible dans l'onglet *Réglages* de l'appli.
3. Ouvrez l'appli depuis son icône et autorisez la caméra au premier scan.

---

## 4. Créer le foyer et inviter les autres membres

1. Sur le **premier téléphone** : **Réglages → Foyer partagé**, saisissez un nom, puis **Créer le foyer**. Les produits déjà présents sur ce téléphone sont copiés dans le foyer.
2. Un **code de 6 caractères** et un **QR code** s'affichent.
3. Sur **chaque autre téléphone**, deux possibilités :
   - scanner le QR code avec l'appareil photo, ce qui ouvre l'appli et rejoint le foyer directement ;
   - ou installer l'appli, puis **Réglages → Foyer partagé**, saisir le code et toucher **Rejoindre ce foyer**.
4. Et voilà : chaque ajout ou modification apparaît en quelques instants sur tous les téléphones.

Le point coloré en haut à droite indique l'état de la synchronisation : 🟢 synchronisé, 🟠 en cours, 🔴 hors ligne (les modifications partiront au retour du réseau), gris pour le mode local.

---

## 5. Organisation du code

```
mon-garde-manger/
├── index.html              Structure de la page (en-tête, recherche, navigation, scanner)
├── manifest.webmanifest    Description de la PWA (nom, icônes, couleurs)
├── sw.js                   Service worker : hors ligne, cache, notifications en arrière-plan
├── css/styles.css          Styles (mobile-first, clair/sombre)
├── icons/                  Icônes de l'appli (PNG + SVG)
├── supabase/schema.sql     Tables, sécurité (RLS), fonctions foyer, temps réel
└── js/
    ├── app.js              Démarrage
    ├── config.js           ⚙️ Clés Supabase (à remplir)
    ├── db.js               Base locale IndexedDB (+ file d'envoi hors ligne)
    ├── store.js            État de l'appli et toutes les modifications
    ├── sync.js             Synchronisation Supabase (file d'envoi, temps réel, foyer)
    ├── status.js           Calcul des pastilles 🟢🟠🔴 et formats de date
    ├── categories.js       Catégories par défaut, illustrations, classement automatique
    ├── openfacts.js        Identification par code-barres (Open Food/Beauty/Products Facts)
    ├── scanner.js          Caméra + lecture des codes (BarcodeDetector, sinon ZXing)
    ├── ui.js               Écrans, recherche, filtres, fiches, ajout, réglages
    ├── notify.js           Notifications facultatives
    ├── export.js           Export JSON / CSV, restauration
    └── demo.js             Données de démonstration
```

**Choix techniques**

- **Sans framework ni compilation** : du JavaScript moderne (modules ES), facile à lire, à modifier et à déployer.
- **Le local d'abord** : toutes les données sont dans IndexedDB, et l'interface ne dépend jamais du réseau. Chaque modification est horodatée et placée dans une file d'envoi (`outbox`).
- **Gestion des conflits** : *la dernière modification gagne*, des deux côtés (dans le client et par un trigger côté serveur). Les suppressions sont « douces » (`deleted = true`) pour pouvoir être transmises aux autres téléphones.
- **Bibliothèques chargées à la demande** depuis jsDelivr, puis gardées en cache : `@supabase/supabase-js`, `@zxing/library` (scan sur iPhone) et `qrcode-generator`.
- **Règle des pastilles** ([`js/status.js`](js/status.js)) :
  - 🔴 date < aujourd'hui
  - 🟠 aujourd'hui ≤ date ≤ aujourd'hui + 6 mois
  - 🟢 au-delà, ou produit sans date

  Une date « mois/année » compte jusqu'au dernier jour du mois.

---

## 6. Questions fréquentes

**Le scan ne s'ouvre pas.** La caméra exige une adresse en **https://**. Vérifiez aussi l'autorisation de la caméra dans les réglages du navigateur. Le bouton **« Saisir le code »** permet toujours de taper les chiffres à la main.

**Le produit n'est pas reconnu.** Les bases Open Facts sont collaboratives, certains produits n'y sont pas encore. L'appli propose alors une fiche à remplir, avec une photo prise sur le moment. La prochaine fois que vous scannerez ce code, le produit sera reconnu, car il est déjà en stock.

**J'ai modifié le code, mais le téléphone affiche l'ancienne version.** Augmentez `VERSION` dans `sw.js`, redéployez, puis fermez et rouvrez l'appli (deux fois si besoin).

**Comment sauvegarder ?** **Réglages → Données → Sauvegarder (JSON)**. Le fichier se restaure avec **Restaurer une sauvegarde**. L'export **CSV** s'ouvre dans Excel ou LibreOffice.

**Un membre a changé de téléphone.** Il installe l'appli et rejoint le foyer avec le code : tout le stock se télécharge.

**Crédits.** Données produits : © les contributeurs d'Open Food Facts, Open Beauty Facts et Open Products Facts (licence ODbL). Illustrations des catégories : dessinées pour l'appli (SVG libres).
