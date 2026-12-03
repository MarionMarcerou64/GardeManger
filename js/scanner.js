/* =====================================================================
   Scanner de codes-barres (EAN-13, EAN-8, UPC-A, UPC-E)
   1. API native BarcodeDetector (Chrome Android, rapide)
   2. Repli : bibliothèque ZXing (iPhone / Safari, Firefox…)

   Mise au point : beaucoup de téléphones ont plusieurs objectifs arrière.
   Le navigateur choisit parfois l'ultra grand-angle (mise au point fixe,
   image floue de près). On choisit donc l'objectif principal, on active
   l'autofocus continu, et l'utilisateur peut changer d'objectif ou
   toucher l'image pour refaire la mise au point.
   ===================================================================== */

const $ = (id) => document.getElementById(id);
const ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/+esm';
const NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
const CAMERA_KEY = 'gm-camera'; // objectif choisi, mémorisé

let stream = null;
let stopLoop = null;
let finish = null;
let backCameras = [];
let onCodeFn = null;

/** Vérifie la clé de contrôle d'un EAN/UPC (évite les lectures erronées). */
export function isValidBarcode(code) {
  if (!/^\d+$/.test(code) || ![8, 12, 13].includes(code.length)) return false;
  if (checksumOK(code)) return true;
  // UPC-E (8 chiffres commençant par 0 ou 1) a une clé calculée autrement : accepté tel quel
  return code.length === 8 && /^[01]/.test(code);
}

function checksumOK(code) {
  const digits = code.split('').map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

const HINT = 'Visez le code-barres à 15–20 cm. Image floue ? Touchez l\'écran ou changez d\'objectif.';

/**
 * Ouvre la caméra et attend un code-barres.
 * @returns {Promise<{code:string}|{manual:true}|{noCode:true}|null>}
 *   null = fermé par l'utilisateur
 */
export function scanBarcode() {
  return new Promise(async (resolve) => {
    finish = (result) => { close(); resolve(result); };
    $('scanner').hidden = false;
    $('scanHint').textContent = 'Ouverture de la caméra…';
    $('scanTorch').hidden = true;
    $('scanSwitch').hidden = true;
    $('scanClose').onclick = () => finish(null);
    $('scanManual').onclick = () => finish({ manual: true });
    $('scanNoCode').onclick = () => finish({ noCode: true });
    $('scanSwitch').onclick = switchCamera;
    $('scanVideo').onclick = refocus;

    onCodeFn = (code) => {
      if (!isValidBarcode(code)) return;
      navigator.vibrate?.(80);
      finish({ code });
    };

    try {
      // 1er essai : l'objectif mémorisé, sinon « arrière » au choix du navigateur
      await openCamera(localStorage.getItem(CAMERA_KEY));
      // Les noms des objectifs ne sont lisibles qu'après l'autorisation : on choisit le meilleur
      backCameras = await listBackCameras();
      $('scanSwitch').hidden = backCameras.length < 2;
      const current = stream.getVideoTracks()[0].getSettings().deviceId;
      if (!localStorage.getItem(CAMERA_KEY) && backCameras.length > 1) {
        const best = backCameras[0].deviceId;
        if (best && best !== current) await openCamera(best);
      }
    } catch (e) {
      console.warn('[scan]', e);
      $('scanHint').textContent = "Caméra inaccessible. Autorisez la caméra dans les réglages du navigateur, ou saisissez le code à la main.";
      return;
    }
    if ($('scanner').hidden) return; // fermé pendant l'ouverture
    $('scanHint').textContent = HINT;
    startDecoder();
  });
}

/** Ouvre (ou rouvre) la caméra, sur un objectif précis si deviceId est donné. */
async function openCamera(deviceId) {
  stopLoop?.(); stopLoop = null;
  stream?.getTracks().forEach((t) => t.stop());
  const video = { width: { ideal: 1920 }, height: { ideal: 1080 }, advanced: [{ focusMode: 'continuous' }] };
  if (deviceId) video.deviceId = { exact: deviceId };
  else video.facingMode = { ideal: 'environment' };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
  } catch (e) {
    if (!deviceId) throw e;
    localStorage.removeItem(CAMERA_KEY); // objectif disparu : on repart du choix par défaut
    return openCamera(null);
  }
  const v = $('scanVideo');
  v.srcObject = stream;
  await v.play().catch(() => {});
  await tuneTrack();
  setupTorch();
}

/**
 * Objectifs arrière, du plus adapté au moins adapté :
 * multi-objectifs (iPhone, bascule seul en mode macro) > principal > autres.
 * Ultra grand-angle, téléobjectif, profondeur… en dernier.
 */
async function listBackCameras() {
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  const front = /front|avant|user|selfie|facetime/i;
  const bad = /ultra|tele|télé|macro|depth|profondeur|infra|ir camera/i;
  const score = (d) => {
    const l = d.label;
    if (bad.test(l)) return 50;
    if (/triple/i.test(l)) return 0;
    if (/dual|double/i.test(l)) return 1;
    const n = l.match(/(\d+)/);                // Android : « camera2 0, facing back »
    return 10 + (n ? Math.min(+n[1], 30) : 0);
  };
  return devices.filter((d) => !front.test(d.label)).sort((a, b) => score(a) - score(b));
}

/** Autofocus continu + léger zoom quand c'est possible (permet de tenir le téléphone plus loin). */
async function tuneTrack() {
  const track = stream?.getVideoTracks()[0];
  const caps = track?.getCapabilities?.() || {};
  const adv = {};
  if (caps.focusMode?.includes('continuous')) adv.focusMode = 'continuous';
  if (caps.zoom && caps.zoom.max >= 2) adv.zoom = Math.min(2, Math.max(caps.zoom.min, 1.5));
  if (Object.keys(adv).length) await track.applyConstraints({ advanced: [adv] }).catch(() => {});
}

/** Toucher l'image : relance la mise au point (sur le point touché si possible). */
async function refocus(e) {
  const track = stream?.getVideoTracks()[0];
  const caps = track?.getCapabilities?.() || {};
  const r = e.currentTarget.getBoundingClientRect();
  const poi = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  showFocusRing(e.clientX, e.clientY);
  try {
    if (caps.focusMode?.includes('single-shot')) {
      await track.applyConstraints({ advanced: [{ focusMode: 'single-shot', pointsOfInterest: [poi] }] });
      setTimeout(() => track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {}), 1500);
    } else if (caps.focusMode?.includes('continuous')) {
      await track.applyConstraints({ advanced: [{ focusMode: 'manual' }] }).catch(() => {});
      await track.applyConstraints({ advanced: [{ focusMode: 'continuous', pointsOfInterest: [poi] }] });
    }
  } catch { /* non pris en charge par ce téléphone */ }
}

function showFocusRing(x, y) {
  const ring = document.createElement('div');
  ring.className = 'focus-ring';
  ring.style.left = x + 'px';
  ring.style.top = y + 'px';
  $('scanner').appendChild(ring);
  setTimeout(() => ring.remove(), 700);
}

/** Passe à l'objectif arrière suivant (mémorisé pour les prochains scans). */
async function switchCamera() {
  if (backCameras.length < 2) return;
  const current = stream?.getVideoTracks()[0].getSettings().deviceId;
  const i = backCameras.findIndex((d) => d.deviceId === current);
  const next = backCameras[(i + 1) % backCameras.length];
  $('scanHint').textContent = 'Changement d\'objectif…';
  try {
    await openCamera(next.deviceId);
    localStorage.setItem(CAMERA_KEY, next.deviceId);
    const name = next.label ? ` (${next.label.replace(/camera2 /i, 'n° ').replace(/, facing back/i, '')})` : '';
    $('scanHint').textContent = `Objectif ${(i + 1) % backCameras.length + 1}/${backCameras.length}${name}. ${HINT}`;
    startDecoder();
  } catch (e) {
    $('scanHint').textContent = 'Impossible de changer d\'objectif.';
  }
}

async function startDecoder() {
  const video = $('scanVideo');
  if (await nativeSupported()) startNative(video, onCodeFn);
  else startZxing(video, onCodeFn);
}

async function nativeSupported() {
  if (!('BarcodeDetector' in window)) return false;
  try {
    const formats = await BarcodeDetector.getSupportedFormats();
    return NATIVE_FORMATS.some((f) => formats.includes(f));
  } catch { return false; }
}

function startNative(video, onCode) {
  const detector = new BarcodeDetector({ formats: NATIVE_FORMATS });
  let active = true;
  stopLoop = () => { active = false; };
  const tick = async () => {
    if (!active) return;
    try {
      if (video.readyState >= 2) {
        const codes = await detector.detect(video);
        if (codes.length) onCode(codes[0].rawValue);
      }
    } catch { /* image pas prête : on réessaie */ }
    if (active) setTimeout(tick, 120);
  };
  tick();
}

async function startZxing(video, onCode) {
  try {
    const ZX = await import(ZXING_URL);
    const hints = new Map();
    hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E]);
    hints.set(ZX.DecodeHintType.TRY_HARDER, true);
    const reader = new ZX.BrowserMultiFormatReader(hints, 150);
    let active = true;
    stopLoop = () => { active = false; try { reader.stopContinuousDecode?.(); } catch {} };
    reader.decodeFromStream(stream, video, (result) => {
      if (active && result) onCode(result.getText());
    });
  } catch (e) {
    console.warn('[scan] ZXing', e);
    $('scanHint').textContent = 'Lecteur indisponible hors ligne. Saisissez le code à la main.';
  }
}

function setupTorch() {
  const track = stream?.getVideoTracks()[0];
  const caps = track?.getCapabilities?.() || {};
  $('scanTorch').hidden = !caps.torch;
  if (!caps.torch) return;
  let on = false;
  $('scanTorch').onclick = () => {
    on = !on;
    track.applyConstraints({ advanced: [{ torch: on }] }).catch(() => {});
  };
}

function close() {
  stopLoop?.();
  stopLoop = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $('scanVideo').srcObject = null;
  $('scanner').hidden = true;
}
