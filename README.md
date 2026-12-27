# AR Ruler

A web app for Android Chrome that measures through the camera, draws a ruler along the distance, and takes photos with the ruler in them. No build step and no dependencies.

## Running it

WebXR needs **https** (or `localhost`), Chrome on Android, and Google Play Services for AR.

- `npm start` serves the app on port 8080. With the phone on USB, forward that port in `chrome://inspect` and open `localhost:8080` on the phone.
- Any static https host works, including GitHub Pages from the root of `main`.
- `npm test` runs the unit tests. `npm run test:e2e` runs the app against a simulated AR phone and needs Playwright.

If photos or the zoom circle appear upside down on a device, open the app with `?flip` and report it. The WebXR spec does not state the camera image's orientation.

## Where accuracy comes from (`src/accuracy.js`)

- A tap marks where the crosshair was 70 ms earlier, before the tap shook the phone. That line of sight is intersected with the surface readings of the last quarter second. Outliers are dropped.
- Detected planes are preferred over single feature points.
- Points are attached to anchors, so they follow ARCore's corrections.
- Tapping a measurement and typing its true length corrects that ruler and the session's scale error. Corrections are weighted by length, so long ones count most. It resets with each session because the error does too.
- The "±" figure comes from assumed error sizes (`SIGMA`), not from device measurements. Tune it by comparing with a tape measure.

## Interface rule

A crosshair is always ready: line it up with the left edge and tap anywhere, then the right edge and tap, then take the photo. The finger never has to touch the spot. Rings can be dragged later (slowed down), and guide lines across the ends line up with an object's sides, so rounded corners do not matter. Browsers do not pass volume or power buttons to web pages, so taps are the trigger.

Prefer working something out (such as when a height is being measured, `heightAim`) over adding a control for it.

## Layout

| File | Role |
| --- | --- |
| `src/ar.js` | AR session, aiming, placing points, capturing photos |
| `src/ruler.js` | Ruler geometry, independent of AR and WebGL |
| `src/renderer.js` | WebGL drawing, shared by the live view and photos |
| `src/accuracy.js` | Averaging, calibration, error estimate |
| `src/units.js` | Units, tick and label scales |
| `src/store.js` | Photos in IndexedDB |
| `src/app.js` | Buttons and screens |

Add new files to the list in `sw.js` so they work offline.

## Idea for later: rulers on full-quality photos

AR photos are limited to the AR camera feed's resolution. Each saved photo therefore also stores a clean copy and `meta` (camera matrices plus ruler endpoints), so the ruler could be redrawn over a sharper photo taken just before or after, once the two are aligned.
