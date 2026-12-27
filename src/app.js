import { ArMeasure } from './ar.js';
import { formatLength, formatTolerance, INCH } from './units.js';
import { savePhoto, listPhotos, deletePhoto } from './store.js';

const $ = (id) => document.getElementById(id);
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

const saved = JSON.parse(localStorage.getItem('settings') ?? '{}');
const settings = {
  system: saved.system ?? 'imperial',
  loupe: saved.loupe ?? true,
  upright: false,
  style: { flat: false, side: 1, reversed: false },
  flipCamera: new URLSearchParams(location.search).has('flip'),
};
const persist = () => localStorage.setItem('settings', JSON.stringify({ system: settings.system, loupe: settings.loupe }));

let ar = null;
let reference = null; // { length, name } while calibrating
let toastTimer;

function toast(text, ms = 3500) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, ms);
}

// ---- home screen ----

async function checkSupport() {
  let ok = false;
  try { ok = !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { /* unsupported */ }
  $('start').disabled = !ok;
  $('support').textContent = ok ? ''
    : 'This needs Chrome on an Android phone with Google Play Services for AR, opened over https.';
}

$('start').onclick = async () => {
  ar = new ArMeasure(settings, { onFrame, onPlaced, onProblem: toast, onEnd });
  $('start').disabled = true;
  try {
    await ar.start($('overlay'));
    settings.upright = false;
    document.body.classList.add('in-ar');
    refreshButtons();
  } catch (e) {
    console.error(e);
    onEnd();
    $('support').textContent = `Could not start AR: ${e.message}`;
  }
};

function onEnd() {
  ar = null;
  reference = null;
  document.body.classList.remove('in-ar');
  $('calibrate').hidden = $('preview').hidden = true;
  $('start').disabled = false;
  showGallery();
}

// ---- AR screen ----

function onFrame(s) {
  $('crosshair').hidden = !s.tracking;
  if (!s.tracking) {
    setText($('hint'), 'Tracking lost. Move slowly over a well-lit, textured area.');
    setText($('reading'), '');
    return;
  }
  $('crosshair').style.left = `${(s.crosshair[0] + 1) * 50}%`;
  $('crosshair').style.top = `${(1 - s.crosshair[1]) * 50}%`;
  $('crosshair').classList.toggle('ready', !!s.aim);
  $('place').style.setProperty('--progress', s.sampling ?? 0);
  $('photo').disabled = !s.canPhoto;

  const what = reference ? reference.name : 'what you’re measuring';
  setText($('hint'),
    s.sampling !== null ? 'Hold still…'
      : !s.aim ? (settings.upright && ar.pending ? 'Aim along the vertical line' : 'Move the phone slowly to find the surface')
      : ar.pending ? `Aim at the other end of ${what}, tap +`
      : s.current && !reference ? 'Take a photo, or tap + for another ruler'
      : `Aim at one end of ${what}, tap +`);

  const { system } = settings;
  setText($('reading'),
    s.liveLength !== null ? formatLength(s.liveLength, system)
      : s.current && !reference
        ? `${formatLength(s.current.length, system)}  (est. ${formatTolerance(s.current.tolerance, system)})` : '');
  setText($('zero'), s.zero ? `0 at ${s.zero}` : 'Flip 0');
}

function onPlaced(ruler) {
  navigator.vibrate?.(30);
  if (!ruler || !reference) return;
  const { arLength } = ar.measure(ruler);
  const accepted = ar.calibration.addReference(reference.length, arLength);
  const { name } = reference;
  reference = null;
  ar.remove(ruler);
  if (!accepted) return toast(`That didn’t match ${name}, so it wasn’t used. Try again.`, 5000);
  const percent = (ar.calibration.scale - 1) * 100;
  toast(`Calibrated: ${percent >= 0 ? '+' : ''}${percent.toFixed(2)}%. Lasts until you exit AR.`, 5000);
  refreshButtons();
}

function refreshButtons() {
  setText($('units'), settings.system === 'imperial' ? 'ft / in' : 'cm / m');
  setText($('flat'), settings.style.flat ? 'Flat on surface' : 'Facing you');
  setText($('upright'), settings.upright ? 'Height: on' : 'Height: off');
  setText($('loupe'), settings.loupe ? 'Zoom: on' : 'Zoom: off');
  setText($('openCalibrate'), ar?.calibration.count ? 'Calibrated ✓' : 'Calibrate');
}

const bind = (id, action) => { $(id).onclick = () => { action(); persist(); refreshButtons(); }; };
// Style buttons change the newest ruler and the default for the next one.
const restyle = (key, next) => {
  const target = ar.current ?? settings.style;
  const value = next(target[key]);
  settings.style[key] = value;
  if (ar.current) ar.current[key] = value;
};
bind('place', () => ar.place());
bind('undo', () => ar.undo());
bind('clear', () => ar.clear());
bind('units', () => { settings.system = settings.system === 'imperial' ? 'metric' : 'imperial'; });
bind('zero', () => restyle('reversed', (v) => !v));
bind('side', () => restyle('side', (v) => -v));
bind('flat', () => restyle('flat', (v) => !v));
bind('upright', () => { settings.upright = !settings.upright; });
bind('loupe', () => { settings.loupe = !settings.loupe; });
bind('exit', () => ar.stop());
bind('openCalibrate', () => { $('calibrate').hidden = false; });
bind('cancelCalibrate', () => { $('calibrate').hidden = true; });

function beginCalibration(length, name) {
  if (ar.pending) ar.undo();
  settings.upright = false;
  reference = { length, name };
  $('calibrate').hidden = true;
  refreshButtons();
}
for (const button of document.querySelectorAll('[data-mm]')) {
  button.onclick = () => beginCalibration(button.dataset.mm / 1000, button.dataset.name);
}
$('customGo').onclick = () => {
  const length = parseFloat($('customLength').value) * ($('customUnit').value === 'in' ? INCH : 0.01);
  if (!(length >= 0.05 && length <= 10)) return toast('Enter a length between 2 inches and 30 feet.');
  beginCalibration(length, 'your reference');
};

$('photo').onclick = async () => {
  $('photo').disabled = true;
  try {
    const shot = await ar.takePhoto();
    const photo = { id: shot.meta.takenAt, ...shot };
    showPreview(photo);
    await savePhoto(photo);
  } catch (e) {
    console.error(e);
    toast(e.message);
  }
};

// ---- photos ----

const fileName = (photo) => `ruler-${photo.id.slice(0, 19).replace(/[:T]/g, '-')}.jpg`;

function download(photo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(photo.image);
  a.download = fileName(photo);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

async function share(photo) {
  const files = [new File([photo.image], fileName(photo), { type: 'image/jpeg' })];
  if (!navigator.canShare?.({ files })) return download(photo);
  try { await navigator.share({ files }); } catch (e) { if (e.name !== 'AbortError') download(photo); }
}

let previewUrl;
function showPreview(photo) {
  URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(photo.image);
  $('previewImage').src = previewUrl;
  $('preview').hidden = false;
  $('previewSave').onclick = () => download(photo);
  $('previewShare').onclick = () => share(photo);
}
$('previewClose').onclick = () => { $('preview').hidden = true; };

let galleryUrls = [];
async function showGallery() {
  let photos = [];
  try { photos = await listPhotos(); } catch (e) { console.error(e); }
  galleryUrls.forEach((u) => URL.revokeObjectURL(u));
  galleryUrls = [];
  $('gallery').replaceChildren(...photos.map((photo) => {
    const card = $('photoCard').content.cloneNode(true);
    const url = URL.createObjectURL(photo.image);
    galleryUrls.push(url);
    card.querySelector('img').src = url;
    const lengths = photo.meta.rulers.map((r) => formatLength(r.length, photo.meta.system)).join(', ');
    card.querySelector('p').textContent = lengths || 'No ruler';
    card.querySelector('.save').onclick = () => download(photo);
    card.querySelector('.share').onclick = () => share(photo);
    card.querySelector('.delete').onclick = async () => {
      if (!confirm('Delete this photo from the app?')) return;
      await deletePhoto(photo.id);
      showGallery();
    };
    return card;
  }));
}

checkSupport();
showGallery();
refreshButtons();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
