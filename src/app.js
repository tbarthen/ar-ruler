import { ArCamera } from './ar.js';
import { Still } from './still.js';
import { ScaleCalibration, heldAs } from './accuracy.js';
import { formatLength, formatTolerance, formatDistance, INCH } from './units.js';
import { measureInPhoto } from './photo.js';
import { shotOf } from './flat.js';
import { savePhoto, listPhotos, deletePhoto } from './store.js';

const $ = (id) => document.getElementById(id);
const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };

const settings = {
  system: 'imperial', reversed: false, up: [0, 1], turns: false, learned: false, // learned: has measured something, so knows the steps
  ...JSON.parse(localStorage.getItem('settings') ?? '{}'),
  flipCamera: new URLSearchParams(location.search).has('flip'),
};
const persist = () => localStorage.setItem('settings', JSON.stringify({ system: settings.system, reversed: settings.reversed, up: settings.up, turns: settings.turns, learned: settings.learned }));

let ar = null;
let still = null;
let calibration;
let room = null; // { id, count, notice, taken, saving } while photographing a room, else null. `taken`: camera pose of the last wall
let readyAt = 0; // last time there was a surface to measure
const PLAIN = 25; // fewer details than this in a wall are too few to place it
let toastTimer, savedTimer, hintTimer;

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
  $('start').disabled = $('startRoom').disabled = !ok;
  $('support').textContent = ok ? '' : 'Measuring with the camera needs Chrome on an Android phone that supports AR.';
}

$('start').onclick = () => begin(null);
$('inPhoto').onclick = () => measureInPhoto();
$('startRoom').onclick = () => begin({ id: new Date().toISOString(), count: 0 });

async function begin(newRoom) {
  room = newRoom;
  $('overlay').classList.toggle('room', !!room);
  showDone();
  calibration = new ScaleCalibration();
  // The phone already knows how it is held if it turns this page. If it never has, rotation is locked.
  const angle = screen.orientation?.angle ?? 0;
  if (angle && !settings.turns) { settings.turns = true; persist(); }
  ar = new ArCamera({ ...settings, screenAngle: settings.turns ? angle : null, walls: !!room }, { onFrame, onProblem: toast, onEnd });
  $('start').disabled = $('startRoom').disabled = true;
  try {
    await ar.start($('overlay'));
    readyAt = performance.now();
    show('live');
    document.body.classList.add('in-ar');
    if (room) showStep('wall');
    else if (!settings.learned) showStep('thing');
  } catch (e) {
    console.error(e);
    onEnd();
    $('support').textContent = e.name === 'NotSupportedError' || e.name === 'NotAllowedError'
      ? 'The camera couldn’t start. Allow camera access for this site, then try again.' : `Could not start: ${e.message}`;
  }
}

function showDone() {
  $('done').hidden = !room?.count;
  $('exit').hidden = !$('done').hidden; // they do the same, so show one
  setText($('done'), `Done · ${room?.count ?? 0}`);
}
$('done').onclick = () => ar.stop();

function onEnd() {
  ar = null;
  document.body.classList.remove('in-ar');
  $('step').hidden = true;
  $('toast').hidden = true;
  $('start').disabled = $('startRoom').disabled = false;
  showGallery();
}

/** 'live': fit the object in view and tap. 'still': drag the two lines to its edges. */
function show(mode) {
  $('overlay').dataset.mode = mode;
  clearTimeout(hintTimer);
  $('correct').hidden = $('saved').hidden = true;
  if (ar) ar.paused = mode === 'still';
}

function holding(up) {
  $('overlay').dataset.up = up[1] > 0 ? 'top' : up[1] < 0 ? 'bottom' : up[0] > 0 ? 'right' : 'left';
  if (String(up) !== String(settings.up)) { settings.up = up; persist(); } // start the same way next time
}

// ---- one step at a time ----

const STEPS = {
  thing: ['Slide the phone sideways', 'Point at the thing you want to measure. Then slide the phone slowly to one side, about a hand’s width.\n\nThis is how the app sees how far away it is. A green bar shows when it’s enough.'],
  wall: ['1. Take the wall', 'Fit the whole wall in view, corners too. Turn the phone sideways if that fits better.\n\nThen tap.'],
  side: ['2. Take one step sideways', 'Got the picture! Now keep pointing at the same wall and take one step to the left or right.\n\nThis is how the app measures the wall. A green bar shows when it’s enough.'],
  turn: ['3. Turn to the next wall', 'That wall is saved. Do the same for each wall: tap, then step sideways.\n\nTap Done when you’ve been all the way round.'],
};
function showStep(name) {
  const [title, words] = STEPS[name];
  $('step').querySelector('b').textContent = title;
  $('step').querySelector('p').textContent = words;
  $('step').hidden = false;
}
$('step').querySelector('button').onclick = () => { $('step').hidden = true; readyAt = performance.now(); };

// ---- live: one tap ----

/** Whether the phone faces another wall: turned at least 25 degrees around, however it is tilted. */
function facesAway(a, b) {
  const l = Math.hypot(a[8], a[10]) * Math.hypot(b[8], b[10]);
  return l > 0.01 && (a[8] * b[8] + a[10] * b[10]) / l < 0.9;
}

function onFrame(s) {
  if ($('overlay').dataset.mode !== 'live') return;
  holding(s.up);
  const now = performance.now();
  if (s.ready) readyAt = now;
  const stuck = now - readyAt;
  $('shoot').disabled = !s.ready || s.busy || !!room?.saving;
  // Fills up as the phone slides.
  const moving = s.tracking && (room ? s.sliding : !s.ready);
  $('hint').style.setProperty('--done', `${moving ? Math.round(s.progress * 100) : 0}%`);
  setText($('hint'), s.busy ? 'Hold still'
    : now < room?.notice?.until ? room.notice.text
    : !s.tracking ? 'Move slowly'
    : room ? roomHint(s)
    : stuck > 300 ? (s.wrongWay ? 'Slide sideways, not closer or farther' : 'Slide the phone side to side')
    : 'Fit the whole object in view, then tap');
  setText($('status'), stuck > 10000 ? s.status ?? 'not tracking' : '');
}

async function shoot() {
  if ($('shoot').disabled) return;
  $('shoot').disabled = true;
  $('toast').hidden = true;
  try {
    const shot = await ar.freeze();
    still ??= new Still($('photo'));
    still.open(shot, settings, calibration, !!room);
    navigator.vibrate?.(30);
    holding(shot.up);
    setText($('status'), '');
    if (room) {
      if (!room.count) showStep('side'); // the first time round; after that the short hints will do
      return await keepWall(shot);
    }
    setText($('hint'), 'Measuring…');
    show('still');
    refresh();
    if (!await still.ready()) return;
    setText($('hint'), still.found ? still.found.mixed ? MIXED : 'Lay the ruler on the object, then drag its ends to the edges' : 'Tap Retake, and slide the phone side to side over it');
    if (still.found && !still.found.mixed) hintTimer = setTimeout(() => setText($('hint'), ''), 3500); // it is in the way of the picture
    if (still.found && !settings.learned) { settings.learned = true; persist(); }
    refresh();
  } catch (e) {
    console.warn(e);
    toast(e.message);
  }
}
$('shoot').onclick = shoot;

function roomHint({ sliding, wrongWay, world }) {
  if (sliding) return facesAway(sliding.world, world) ? 'Turn back to that wall'
    : wrongWay ? 'Step sideways, not closer or farther' : 'Got it! Now step sideways';
  if (room.saving) return 'Saving…';
  return room.taken && !facesAway(room.taken, world) ? 'Turn to the next wall' : 'Fit the wall in view, then tap';
}

/** Room: the camera stays on. Once the phone has slid, saves the picture by itself. */
async function keepWall(shot) {
  const mine = room;
  const say = (text, ms) => { mine.notice = { text, until: performance.now() + ms }; };
  mine.saving = true;
  try {
    if (!await still.ready()) return;
    navigator.vibrate?.(30);
    const made = await still.export();
    made.meta.room = { id: mine.id, wall: mine.count + 1 };
    await savePhoto({ id: made.meta.takenAt, ...made });
    mine.count++;
    $('photos').open = true;
    const plain = shot.sight.length < PLAIN;
    mine.taken = plain ? null : shot.world; // a plain wall is to be taken again, so do not say to turn
    if (plain) say('Too plain to measure. Tape up printed paper and take it again', 6000);
    else say(`Photo ${mine.count} saved`, 1500);
    if (!ar) showGallery(); // closed while saving
    else if (room === mine) {
      showDone();
      if (mine.count === 1 && !plain) showStep('turn');
      else $('step').hidden = true;
    }
  } catch (e) {
    console.warn(e);
    if (ar && room === mine) $('step').hidden = true;
    say(e.message, 3000);
  } finally {
    mine.saving = false;
  }
}

// ---- still: two lines to drag ----

const MIXED = 'The ruler lies over two things. Slide it onto the one you’re measuring';

function refresh() {
  const m = still.measure();
  const wait = still.shot.sighting;
  setText($('length'), wait ? '…' : m ? formatLength(m.length, settings.system) : 'Can’t tell');
  setText($('tolerance'), wait ? '' : !m ? 'Tap Retake'
    : `${m.tolerance ? `${formatTolerance(m.tolerance, settings.system)} · ` : ''}${formatDistance(still.found.distance, settings.system)} away`);
  setText($('units'), settings.system === 'imperial' ? 'cm' : 'ft');
  $('save').disabled = !m;
  // Each line has a knob below it, so the finger stays off the edge being marked.
  const [ux, uy] = still.shot.up;
  const reach = innerWidth > innerHeight ? 75 : 120;
  still.marks.forEach(([x, y], i) => {
    const knob = $(`knob${i}`);
    knob.style.left = `${(x + 1) / 2 * innerWidth - ux * reach}px`;
    knob.style.top = `${(1 - y) / 2 * innerHeight + uy * reach}px`;
  });
  // Halfway, one that moves the whole ruler, if there is room for it.
  const [p, q] = [centre('knob0'), centre('knob1')];
  $('knobAll').hidden = Math.hypot(p[0] - q[0], p[1] - q[1]) < 140;
  $('knobAll').style.left = `${(p[0] + q[0]) / 2 - ux * 32}px`;
  $('knobAll').style.top = `${(p[1] + q[1]) / 2 + uy * 32}px`;
}

const centre = (id) => [parseFloat($(id).style.left), parseFloat($(id).style.top)];

let drag = null;
$('picture').onpointerdown = (e) => {
  if (!e.isPrimary) return;
  if ($('overlay').dataset.mode === 'live') return shoot();
  if (room) return;
  $('picture').setPointerCapture(e.pointerId);
  $('correct').hidden = $('saved').hidden = true;
  // Anywhere will do: the nearer line follows the finger's movement. Only the middle knob itself moves both.
  const distance = (id) => { const [x, y] = centre(id); return Math.hypot(x - e.clientX, y - e.clientY); };
  const all = !$('knobAll').hidden && distance('knobAll') < 38;
  drag = { all, index: distance('knob0') <= distance('knob1') ? 0 : 1, x: e.clientX, y: e.clientY, from: [...still.marks] };
  $('overlay').classList.add('dragging'); // clears everything off the picture; the ruler itself shows the length
  if (still.found) setText($('hint'), '');
};
$('picture').onpointermove = (e) => {
  if (!drag || !e.isPrimary) return;
  const by = [(e.clientX - drag.x) / innerWidth * 2, -(e.clientY - drag.y) / innerHeight * 2];
  if (drag.all) still.shift(drag.from, by);
  else still.move(drag.index, drag.from[drag.index].map((v, k) => v + by[k]));
  refresh();
};
$('picture').onpointerup = $('picture').onpointercancel = () => {
  if (drag && still.found) setText($('hint'), still.found.mixed ? MIXED : '');
  drag = null;
  $('overlay').classList.remove('dragging');
};

$('exit').onclick = () => ar.stop();
$('turn').onclick = () => {
  still.turn();
  const { up, world } = still.shot;
  holding(up);
  if (ar) ar.held = heldAs(world, up);
  refresh();
};
$('retake').onclick = () => { readyAt = performance.now(); show('live'); };
$('flip').onclick = () => { settings.reversed = !settings.reversed; persist(); still.draw(); };
$('units').onclick = () => {
  settings.system = settings.system === 'imperial' ? 'metric' : 'imperial';
  persist();
  still.draw();
  refresh();
};
$('save').onclick = async () => {
  $('save').disabled = true;
  try {
    const made = await still.export();
    const photo = { id: made.meta.takenAt, ...made };
    await savePhoto(photo);
    $('photos').open = true; // shown on leaving the camera; closed again the next time the app opens
    download(photo);
    $('toast').hidden = true;
    $('savedShare').onclick = () => share(photo);
    $('saved').hidden = false;
    setText($('hint'), '');
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { $('saved').hidden = true; }, 8000);
  } catch (e) {
    console.error(e);
    toast(e.message);
  }
  $('save').disabled = false;
};

// Tapping the measurement lets someone who knows the true length type it in.
$('reading').onclick = () => {
  if (!still.measure()) return;
  $('correct').dataset.system = settings.system;
  for (const id of ['feet', 'inches', 'cm']) $(id).value = '';
  $('correct').hidden = false;
  $(settings.system === 'metric' ? 'cm' : 'feet').focus();
};
$('correctCancel').onclick = () => { $('correct').hidden = true; };
$('correct').onsubmit = (e) => {
  e.preventDefault();
  const value = (id) => Number($(id).value) || 0;
  const length = settings.system === 'metric' ? value('cm') / 100 : (value('feet') * 12 + value('inches')) * INCH;
  $('correct').hidden = true;
  if (!length) return;
  if (still.correct(length)) refresh();
  else toast('That’s too far from what I measured. Check the red lines, or tap Retake.');
};

// ---- photos ----

const fileName = (photo) => `${photo.meta.room ? `room-wall-${photo.meta.room.wall}` : 'ruler'}-${photo.id.slice(0, 19).replace(/[:T]/g, '-')}.jpg`;

function download(photo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(photo.image);
  a.download = fileName(photo);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

async function share(...photos) {
  const files = photos.map((photo) => new File([photo.image], fileName(photo), { type: 'image/jpeg' }));
  if (!navigator.canShare?.({ files })) return photos.forEach(download);
  try {
    await navigator.share({ files });
  } catch (e) {
    if (e.name === 'AbortError') return;
    toast('It’s saved. Share it from the first screen.');
  }
}

let galleryUrls = [];
async function showGallery() {
  let photos = [];
  try { photos = await listPhotos(); } catch (e) { console.error(e); }
  galleryUrls.forEach((u) => URL.revokeObjectURL(u));
  galleryUrls = [];
  const rooms = new Map();
  const single = photos.filter((photo) => {
    const id = photo.meta.room?.id;
    if (id) rooms.set(id, [photo, ...(rooms.get(id) ?? [])]); // newest come first, so this puts wall 1 first
    return !id;
  });
  const roomCards = [...rooms.values()].map((walls) => {
    const card = $('roomCard').content.cloneNode(true);
    card.querySelector('b').textContent = `Room · ${walls.length} photo${walls.length > 1 ? 's' : ''}`;
    card.querySelector('section').append(...walls.map((photo) => {
      const image = document.createElement('img');
      image.src = URL.createObjectURL(photo.image);
      image.alt = `Wall ${photo.meta.room.wall}`;
      galleryUrls.push(image.src);
      return image;
    }));
    card.querySelector('.share').onclick = () => share(...walls);
    card.querySelector('.download').onclick = () => walls.forEach(download);
    card.querySelector('.delete').onclick = async () => {
      if (!confirm('Delete this room’s photos?')) return;
      for (const photo of walls) await deletePhoto(photo.id);
      showGallery();
    };
    return card;
  });
  $('photos').hidden = !photos.length;
  $('photos').querySelector('summary').textContent = `Saved photos (${photos.length})`;
  $('gallery').replaceChildren(...roomCards, ...single.map((photo) => {
    const card = $('photoCard').content.cloneNode(true);
    const url = URL.createObjectURL(photo.image);
    galleryUrls.push(url);
    card.querySelector('img').src = url;
    card.querySelector('.measure').hidden = !photo.clean || !shotOf(photo.meta);
    card.querySelector('.measure').onclick = () => measureInPhoto({ photo });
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
