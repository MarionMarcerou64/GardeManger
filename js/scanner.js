/* =====================================================================
   Scanner de codes-barres (EAN-13, EAN-8, UPC-A, UPC-E)
   1. API native BarcodeDetector (Chrome Android, rapide)
   2. Repli : bibliothèque ZXing (iPhone / Safari, Firefox…)
   ===================================================================== */

const $ = (id) => document.getElementById(id);
const ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/+esm';
const NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

let stream = null;
let stopLoop = null;
let finish = null;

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

/**
 * Ouvre la caméra et attend un code-barres.
 * @returns {Promise<{code:string}|{manual:true}|{noCode:true}|null>}
 *   null = fermé par l'utilisateur
 */
export function scanBarcode() {
  return new Promise(async (resolve) => {
    finish = (result) => { close(); resolve(result); };
    $('scanner').hidden = false;
    $('scanHint').textContent = 'Visez le code-barres du produit';
    $('scanTorch').hidden = true;
    $('scanClose').onclick = () => finish(null);
    $('scanManual').onclick = () => finish({ manual: true });
    $('scanNoCode').onclick = () => finish({ noCode: true });

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
    } catch (e) {
      $('scanHint').textContent = "Caméra inaccessible. Autorisez la caméra dans les réglages du navigateur, ou saisissez le code à la main.";
      return;
    }
    const video = $('scanVideo');
    video.srcObject = stream;
    await video.play().catch(() => {});
    setupTorch();

    const onCode = (code) => {
      if (!isValidBarcode(code)) return;
      navigator.vibrate?.(80);
      finish({ code });
    };

    if (await nativeSupported()) startNative(video, onCode);
    else startZxing(video, onCode);
  });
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
    if (active) setTimeout(tick, 150);
  };
  tick();
}

async function startZxing(video, onCode) {
  $('scanHint').textContent = 'Chargement du lecteur…';
  try {
    const ZX = await import(ZXING_URL);
    const hints = new Map();
    hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E]);
    hints.set(ZX.DecodeHintType.TRY_HARDER, true);
    const reader = new ZX.BrowserMultiFormatReader(hints, 200);
    let active = true;
    stopLoop = () => { active = false; try { reader.stopContinuousDecode?.(); } catch {} };
    $('scanHint').textContent = 'Visez le code-barres du produit';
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
  if (!caps.torch) return;
  let on = false;
  $('scanTorch').hidden = false;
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
