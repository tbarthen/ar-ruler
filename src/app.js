import { ArMeasure } from './ar.js';
import { formatLength, formatTolerance, INCH } from './units.js';
import { savePhoto, listPhotos, deletePhoto } from './store.js';

const $ = (id) => document.getElementById(id);
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

const settings = {
  system: 'imperial', reversed: false, up: [0, 1],
  ...JSON.parse(localStorage.getItem('settings') ?? '{}'),
  flipCamera: new URLSearchParams(location.search).has('flip'),
};
const persist = () => localStorage.setItem('settings', JSON.stringify({ system: settings.system, reversed: settings.reversed, up: settings.up }));

let ar = null;
let busy = false;
let readyAt = 0; // last time there was something to aim at
let toastTimer, savedTimer;

function toast(text) {
  $('saved').hidden = true;
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000);
}

// ---- home screen ----

async function checkSupport() {
  let ok = false;
  try { ok = !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { /* unsupported */ }
  $('start').disabled = !ok;
  $('support').textContent = ok ? '' : 'This needs Chrome on an Android phone that supports AR.';
}

$('start').onclick = async () => {
  ar = new ArMeasure(settings, { onFrame, onPlaced: () => navigator.vibrate?.(30), onProblem: toast, onEnd });
  $('start').disabled = true;
  try {
    await ar.start($('overlay'));
    readyAt = performance.now();
    document.body.classList.add('in-ar');
  } catch (e) {
    console.error(e);
    onEnd();
    $('support').textContent = `Could not start: ${e.message}`;
  }
};

function onEnd() {
  ar = null;
  document.body.classList.remove('in-ar');
  $('correct').hidden = $('saved').hidden = $('toast').hidden = true;
  $('start').disabled = false;
  showGallery();
}

// ---- AR screen: line up and tap twice, then take the photo ----

function onFrame(s) {
  const now = performance.now();
  if (s.ready || s.placed === 2) readyAt = now;
  const stuck = now - readyAt;
  const done = s.placed === 2;
  $('overlay').dataset.placed = s.placed ?? 0;
  $('overlay').classList.toggle('touching', !!s.touching);
  $('photo').disabled = !s.canPhoto || busy;
  setText($('hint'),
    !s.tracking ? 'Move slowly'
      : done ? (s.touching ? 'Line it up with the edge' : s.canPhoto ? 'Drag a ring to adjust' : 'Chrome isn’t sharing the camera, so photos are off')
      : !s.ready && stuck > 1000 ? (stuck < 6000 ? 'Move the phone side to side' : 'Get closer, with more light')
      : s.placed ? 'Now line up the right edge, and tap'
      : 'Line up the + with the left edge, then tap anywhere');
  const { crosshair, up = settings.up } = s;
  if (String(up) !== String(settings.up)) { settings.up = up; persist(); } // start the same way next time
  $('crosshair').hidden = !crosshair;
  if (crosshair) {
    $('crosshair').style.left = `${(crosshair[0] + 1) * 50}%`;
    $('crosshair').style.top = `${(1 - crosshair[1]) * 50}%`;
  }
  $('crosshair').classList.toggle('ready', !!s.ready);
  $('overlay').dataset.up = up[1] ? 'top' : up[0] > 0 ? 'right' : 'left';
  setText($('status'), stuck > 10000 ? s.status ?? 'not tracking' : '');
  if (!done) return;
  const { length, tolerance } = s.measured;
  setText($('length'), formatLength(length, settings.system));
  setText($('tolerance'), tolerance ? formatTolerance(tolerance, settings.system) : '');
  setText($('units'), settings.system === 'imperial' ? 'cm' : 'ft');
}

// A tap anywhere marks what the crosshair is on. Once both ends are marked, they can be dragged.
const spot = (e) => [(e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2];
$('picture').onpointerdown = (e) => {
  if (!e.isPrimary) return;
  $('picture').setPointerCapture(e.pointerId);
  $('toast').hidden = true;
  ar?.touchStart(spot(e));
};
$('picture').onpointermove = (e) => { if (e.isPrimary) ar?.touchMove(spot(e)); };
$('picture').onpointerup = (e) => { if (e.isPrimary) ar?.touchEnd(); };
$('picture').onpointercancel = () => ar?.touchCancel();

$('photo').onclick = () => photograph();
$('redo').onclick = () => { ar.clear(); $('saved').hidden = $('correct').hidden = true; };
$('exit').onclick = () => ar.stop();
$('flip').onclick = () => {
  settings.reversed = ar.ruler.reversed = !ar.ruler.reversed;
  persist();
};
$('units').onclick = () => {
  settings.system = settings.system === 'imperial' ? 'metric' : 'imperial';
  persist();
};

async function photograph() {
  busy = true;
  try {
    const shot = await ar.takePhoto();
    const photo = { id: shot.meta.takenAt, ...shot };
    await savePhoto(photo);
    download(photo);
    $('toast').hidden = true;
    $('savedShare').onclick = () => share(photo);
    $('saved').hidden = false;
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { $('saved').hidden = true; }, 8000);
  } catch (e) {
    console.error(e);
    toast(e.message);
  }
  busy = false;
}

// Tapping the measurement lets someone who knows the true length type it in.
$('reading').onclick = () => {
  const metric = settings.system === 'metric';
  $('correct').dataset.system = settings.system;
  for (const id of ['feet', 'inches', 'cm']) $(id).value = '';
  $('correct').hidden = false;
  $(metric ? 'cm' : 'feet').focus();
};
$('correctCancel').onclick = () => { $('correct').hidden = true; };
$('correct').onsubmit = (e) => {
  e.preventDefault();
  const value = (id) => Number($(id).value) || 0;
  const length = settings.system === 'metric' ? value('cm') / 100 : (value('feet') * 12 + value('inches')) * INCH;
  $('correct').hidden = true;
  if (!length || !ar?.ruler) return;
  toast(ar.correct(length) ? 'Got it. The next ones will be more accurate too.'
    : 'That’s too far from what I measured. Tap Redo and try again.');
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
  try {
    await navigator.share({ files });
  } catch (e) {
    if (e.name === 'AbortError') return;
    if (ar) toast('Close the camera, then share it from the first screen.');
    else download(photo);
  }
}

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
    card.querySelector('.share').onclick = () => share(photo);
    card.querySelector('.delete').onclick = async () => {
      if (!confirm('Delete this photo?')) return;
      await deletePhoto(photo.id);
      showGallery();
    };
    return card;
  }));
}

checkSupport();
showGallery();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
