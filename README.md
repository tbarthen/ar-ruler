# AR Ruler

A web app for Android Chrome that measures through the camera, draws a ruler along the distance, and takes photos with the ruler in them. No build step and no dependencies.

## Running it

WebXR needs **https** (or `localhost`), Chrome on Android, and Google Play Services for AR.

- `npm start` serves the app on port 8080. With the phone on USB, forward that port in `chrome://inspect` and open `localhost:8080` on the phone.
- Any static https host works, including GitHub Pages from the root of `main`.
- `npm test` runs the unit tests. `npm run test:e2e` runs the app against a simulated AR phone and needs Playwright.

If photos appear upside down on a device, open the app with `?flip` and report it. The WebXR spec does not state the camera image's orientation.

## Where accuracy comes from (`src/accuracy.js`)

- Lengths are measured on a still picture, so nothing moves while the edges are marked. The picture is taken once the phone is still.
- Both ends are placed on one surface, chosen from what lies *between* the marks (`src/surface.js`). Readings at an object's edges often belong to the floor behind it.
- Distance is worked out by sight (`src/stereo.js`): the app keeps small pictures as the phone slides, finds the same details in them, and triangulates. That is why the phone must move about 10 cm sideways first; moving closer or farther shows no depth. Level surfaces take their tilt from gravity. 
- Tracking is still settling in the first seconds, and old positions can be centimetres off, so the path is first corrected by following details from picture to picture (`src/path.js`). On a real photo this took a 14.26″ laptop from 17″ to 14.3″.
- If too little detail is found, detected planes and feature points are used. ARCore reports the floor right through a table. A plane only counts if feature points (gathered while the phone moves) or the depth map agree with it. The depth map alone read 60% too far on a dark laptop, so it is never used by itself; the app gives no number instead.
- If most details lie on a flat surface the phone has detected, that surface sets the overall scale (`scaleFromPlanes`). On real photos this took a 37″ table from 34.1″ to about 36.5″ and moved a laptop by 1%.
- Saved photos carry the measurement data as JSON in a JPEG comment, to explain a wrong reading, and up to 17 small grey pictures from the slide in further comments (`tests/unpack.py` takes them out).
- Tapping a measurement and typing its true length corrects that photo and, if plausible, the session's scale error. It resets with each session because the error does too.
- The "±" figure comes from assumed error sizes (`SIGMA`), not from device measurements. Tune it by comparing with a tape measure.

## Interface rule

Fit the whole object in view and tap, then drag two lines to its edges on the still picture, then save. Prefer working something out (such as how the phone is held, `howHeld`) over adding a control for it.

**Room** has no ruler: face a wall, tap, step sideways (which measures it), turn to the next. Each photo saves itself, and all share one tracking session (`meta.room.id`), so their camera positions are in one coordinate system. The app does not work out the floor plan yet.

## Layout

| File | Role |
| --- | --- |
| `src/ar.js` | AR session: live view, and freezing it into a shot |
| `src/still.js` | A frozen shot with two marks: length, drawing, export |
| `src/surface.js` | Which surface the marked object is on |
| `src/stereo.js` | Distances from pictures taken in different places (run by `stereo-worker.js`) |
| `src/path.js` | Corrects where each picture was taken |
| `src/ruler.js` | Ruler geometry, independent of AR and WebGL |
| `src/renderer.js` | WebGL drawing |
| `src/accuracy.js` | Calibration, error estimate, how the phone is held |
| `src/units.js` | Units, tick and label scales |
| `src/store.js` | Photos in IndexedDB |
| `src/app.js` | Buttons and screens |

Add new files to the list in `sw.js` so they work offline.

## Idea for later: rulers on full-quality photos

AR photos are limited to the AR camera feed's resolution. Each saved photo therefore also stores a clean copy and `meta` (camera matrices plus ruler endpoints), so the ruler could be redrawn over a sharper photo taken just before or after, once the two are aligned.
