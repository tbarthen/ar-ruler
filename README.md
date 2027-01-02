# Room Ideas

A web app for Android Chrome that measures a bedroom with the phone, shows it in realistic 3D, and lets you try looks on it. It also keeps the ruler it started as (`ruler.html`). No build step, no dependencies, no server and no accounts: it is a set of files, and rooms stay on the phone.

## Room Ideas (`index.html`, `src/room/`)

Scan the four ceiling corners → what stays (furniture with its sizes, walls, floor) → swipe looks, or tap anything to change it → move furniture → save, share, shopping list.

| File | Role |
| --- | --- |
| `app.js` | The screens and every button |
| `scan.js`, `measure.js` | Measuring the room or one piece of furniture with WebXR; the geometry is in `measure.js` |
| `plan.js`, `floor.js` | The room as numbers: layouts, walkways, doors; and the view from above |
| `layouts.js` | The different ways a room can be set up, to choose from. Each keeps its own colors, pictures and moved pieces (`useLayout` in `app.js`) |
| `remove.js` | Taking a piece or a small thing out of every layout at once, with a record for undo |
| `moving.js` | Moving furniture: the one set of rules for the view from above and for dragging in the room |
| `walls.js` | The bare wall between doors, windows and corners, the trim round them, and which of these sizes are guesses |
| `style.js`, `swatch.js` | Looks and choices, "Don't repaint the room" (`dress`), ideas from an AI; and their small pictures |
| `harmony.js` | The color rules for a palette or an AI's idea on a room that is there already: what stays comes first, dark stays dark and light stays light, large things stand out from the wall, neighbors share a color, strong colors come back twice |
| `build.js`, `shapes.js`, `textures.js` | Turns a room and its choices into shapes and materials |
| `light.js`, `studio.js` | WebGL 2 renderer with bounced light that settles in over a second or two; looking around and tapping |
| `tips.js` | Advice on one thing, worked out from this room's sizes, furniture and colors. Shown only when *Tips for this …* in its panel is tapped |
| `wallart.js` | What could hang on the wall that was tapped: kind, size, shape, height, place and colors, worked out from what stands there |
| `mine.js`, `own.js`, `cutout.js`, `images.js` | *Use my own image* for a rug, hanging, picture or window covering: how a room refers to it (`mine-color-id-size-flags`), the screens, cutting it out of a plain background and straightening it, and the images on this device. A link carries only the size and main color; backups carry the image |
| `look.js`, `sight.js` | Measuring the room in photos of it (*From photos*): the screens, and the geometry with the search for lines |
| `sizes.js` | The measurements over the room (*Measurements* button): what there is to say, and which of it fits on the screen |
| `inspire.js`, `colors.js` | Inspiration photos, links and palettes; reading colors out of a photo and spreading them over the room |
| `claude.js` | Asking Claude with the person's own key, and reading its answer |
| `drive.js` | Google Drive as an optional second home for the rooms |
| `keep.js`, `shopping.js` | Storage, links, backup, folders; and the shopping list |

- Every way of placing, moving or resizing furniture follows the same rules (`src/room/plan.js`): nothing in walls, curtains, each other, or the way of a door or closet, room for every drawer to slide out and for someone to stand there, and a way to walk to everything. What breaks a rule shows in red and in words. `tests/layout.test.js` checks this in hundreds of made-up rooms, down to the drawn shapes.
- Phones, tablets and computers: the panel sits under the room on tall screens and beside it on wide ones. Zoom with two fingers, the wheel, + and −, or the buttons. All the way out, you see the whole room from outside, with the nearest walls left out. Measuring needs an Android phone.
- **Layouts come in plans** (`layouts.js`): one for each place of the main piece (`mainOf`: bed, else sofa, else dining table), at most four, with up to three ways to set up the rest in each. Every plan's card stays in the panel whichever is picked; the ways of the picked one are in a row below the cards. A room without any of these gets one short list. What a piece needs around it belongs to the piece (`NEEDS`), not to a kind of room. Comfort rules may fall short by a few inches (`BEND`), only where nothing comfortable is possible, and the card says so. What cannot be, such as a blocked door, never bends.
- **Keep it in place** (`room.pins`): a piece stays exactly where it is, or at one wall, and every layout goes around it. If nothing works, the app says why and changes nothing. A room still opens with its starting design, so a pin that design breaks is dropped then.
- **Doors nobody uses** (kind `blocked`) block nothing. When no window is large enough to climb out of, the app says that the door may be the second way out (`atExit`).
- **A covering of its own** for one window, or one door nobody uses (`OWN` in `style.js`, `coverSpan` in `plan.js`). It is kept in `room.set` as `on_` and the opening's id, such as `edge-d6c3a4-2c3b59`, so undo, versions, links and backups hold it. A wall is either covered from end to end or opening by opening. Window coverings are the everyday case; a door's is offered only once the door is marked as never used.
- **Ask Claude** (`claude.js`) answers inside the app once the person has pasted their own Claude API key. The key is kept in `localStorage` of that browser and goes to `api.anthropic.com` only; it is never part of a room, so links, backups and Google Drive don't hold it. The answer has a fixed form (`SCHEMA`) and `readAnswer` drops whatever the app can't show. Ideas pick from the app's own choices and from the layouts it has already checked, so they follow the same rules as everything else.
- **Claude finds things to buy** in the same answer (`finds` in `SCHEMA`), with Anthropic's web search tool, which runs at their end and is billed to the same key. `fitFacts` in `shopping.js` sends the sizes of the furniture and the free floor round it. `readFinds` lets through only links that are in the search results of that answer, so a made-up address never shows. A find is saved as a shopping note; the finds themselves stay in `room.asked`, on this device. If an account has web search turned off, the question is asked again without it.
- **Save this changes the layout on show** (`saveIdea`, `keepAs` in `app.js`) and never makes another one. *Save as new layout* asks for a name and leaves the first as it was; the new one is a card of its own among the layouts, never grouped. All of them are in `room.saved`: one with `layout` takes the place of that layout of the app's (`start` is the one the room opens with), any other is a layout of its own. `room.on` is the one on show. Once `start` was saved, the first one has a card of its own, *Starting design* (`FIRST`). Every layout has its card in the one Layouts view, where the one on show can be renamed, deleted, or put back to how it was saved; only a guest's picks, and a room without furniture, have a list of their own (`ideas`). Picking a layout never looks for layouts again, whatever furniture that one has (`seen`, `basis`), so no card goes away. A guest's picks are each one more.
- **Every save goes to where the room is kept.** Each room knows its own places (`keptAt` in `app.js`): Google accounts (`drive.has`), the Room Ideas folder (`inFolder`), and the main place, if there is one. *Save this*, a new name, shopping notes and Save on the first screen write there and say so (`saveOut`, `saveAll`); other changes follow after a few seconds (`syncNow`). A room that is only in the browser is offered another place, once per room. A copy that another device changed is never written over without asking, and a place that needs a tap (a Google sign-in that ran out, a folder permission) is named, not called saved. A file that was sent or downloaded can't be updated, so it doesn't count as a place.
- **Send to Claude** is what the button is called without a key: it sends a picture and a question through Android's share menu to the AI app the user already has, so no key or bill is involved. The question explains how to answer with a link like `#ideas=Name:cream.vineblue.linen…`, which opens the ideas in the room. Any AI that can write a link works.
- **A change belongs to the layout it was made in.** Colors, coverings, pictures, whether a window is always covered (`shut_` in `set`) and what is locked as it is (`nowHere`) never pass from one layout to another; one nobody changed yet has the room's starting colors. Only facts about the room are shared: its size, its openings and the real sizes of furniture. Leaving the page of one thing with changes on it asks whether to save them to this layout (`leavePage`); if not, all goes back to how it was when that page opened.
- **Remove** is on the page of whatever was tapped (`removable` in `app.js`). Furniture and the small things on the nightstands (`SMALL` in `style.js`, kept as `no_vase` and `no_books` in `room.set`) go from every layout, the starting design and the saved ones too, or only from the one on show; there furniture is in `room.aside` and `room.dropped`, so the other layouts keep it. A rug, lamps, a picture or a covering belongs to one layout anyway. *Delete* in the strip under Rearrange is for good too.
- **Rearrange.** `moving.js` works out every move without changing the room: `carry` places a piece, `judge` says what that does. What cannot be springs back; what is only tight is allowed and said; pictures that shrink or come down glow red first. Pieces in the strip are in `room.aside`, not in `room.items`, so layouts, tips, shopping and drawing never see them. In the room itself a drag only looks around, until *Move furniture* is lit (`arranging` in `studio.js`): then every movable piece has an outline and can be dragged, and holding one at the edge of the picture turns the view (`turnAtEdge`). It is moved by the painter (`shift`), and the light is worked out again once it is let go.
- **Real sizes.** Tapping furniture offers to measure the real piece with the camera, or to type its size. `giveSize` in `plan.js` then fits the room around it: it stays, slides along its wall or changes walls; the bed never changes walls. A link made for another device replaces the room there if it is newer (`edited`).
- **Furniture one can buy** (`MODELS` in `plan.js`, drawn in `build.js`) has its true size, shape and color, which nobody can change. A piece that is one has `style`, and in `was` what it was before; like a color, that belongs to the layout it was picked in. Each nightstand is picked for itself and keeps to its side of the bed. The model's `door` is how much floor its door needs.
- **The wood of one piece** is in `room.set` as `wood_` and the piece's id; all the others have `wood`. Picking a color for all furniture clears those.
- **Wall gaps and trim** (`walls.js`). The bare wall between two openings, or an opening and a corner, runs from trim to trim. Until someone gives its real size it is a guess, and the panel of a piece beside a door says so. `setBare` moves the openings to match: measured stretches (`before` and `after` on an opening; `taped` is its own width, once set by hand) and door widths stay, guesses give way. The trim's width is `room.casing`, one for the whole room.
- **Measuring from photos** (*From photos*, beside *Measurements*; `look.js`, `sight.js`) works with any photo that shows a whole door, closet or window. The person taps it; `findDoor` tries many places the photo could have been taken from, compares the room's lines with the edges in the picture, and `fromOpening` solves for the camera. The opening's width sets the scale of everything else. After that, whatever is tapped gets a yellow tape: `findPiece` fits a box to furniture, `edgeNear` looks for the edges of openings and bare walls. The person accepts it or drags the ends; what they skip keeps its estimate, and sides somebody entered by hand are neither asked about nor changed. All results are estimates and keep their tilde. Nothing is downloaded or sent for this. Only *Let Claude find the furniture* (needs the person's own key) sends the photo, and gets back what stands where; the sizes still come from the app. The photos stay on the device (`getLooks` in `keep.js`) and are never part of links, backups or Drive. It assumes furniture stands square to the walls, and has been checked against a tape in one real photo.
- **Inspiration** is for the whole room or one thing in it, by color, by look and feel, or both. Colors are read and used on the phone. Look and feel needs an AI: *Send to Claude* puts the photos under the picture of the room, since not every app takes several. Once installed, the app is in Android's Share menu (`share_target` in the manifest); `sw.js` keeps what was shared until the app has opened.
- **Shopping notes** (`room.notes`: `{ id, text }`) are links and words about things to buy. They are saved with the room, in backups and in Google Drive, and stand at the end of the shopping list. Links to a room leave them out, so nobody it is shared with sees them. A link shared from another app can be saved as a note instead of as inspiration.
- **Measurements** have a tilde when the app worked them out and none when a person entered them. Who entered what: `room.taped` (sides of the room), `opening.taped` (width), `bareWalls().sure`, and for furniture `real` with `hand` (the sides a person entered, once the camera had a part in it). Free floor is always an estimate. Lines hidden behind furniture and numbers that would cover each other are left out; turning or zooming brings them up. A door or window behind a covering gets a dashed outline of its real edges, without the trim, and its heights always say what they measure.
- **The box with the ideas** (`lower`, `raise` in `app.js`), at the bottom of a phone and on the right of a wide screen, moves out of the way and back by its handle. Up, a tap on the room opens what was tapped. Down, a tap anywhere on the room hides or shows everything over it (`setClear`), but for the handle and the measurements, and edits nothing; while *Move furniture* is on it does neither. Looking around never moves the box. On a phone, what lay over the room is in one corner menu, *Tools*; whatever is turned on stays lit beside it.
- **Open drawers** (tap a piece that has them) slides them out to see the floor they take. `openDrawers` in `plan.js` gives how far they come and what is left; the panel, *Measurements* and the notes about tight spots all use it, so their numbers agree. The open pieces are in `Studio.open`, never in the room, so nothing is saved.
- A shared room is packed into the part of the link after `#`, which browsers do not send to the server.
- Walls that are "not repainted" keep their color; a look's wall color then goes on the wall behind the bed only.
- `assets/duvet.bin` is a cloth simulation of a duvet on a queen bed.
- **Saving and loading** is one dialog (`placeSheet` in `app.js`): Google Drive, by account, or this device. One place can be the main one; it is picked beforehand and kept up to date by itself (`syncNow`). Loading never replaces a room that changed here without asking. In both places each room has a folder in *Room Ideas*: one file with all of it, and beside it its pictures and shopping list for people to look at (`beside` in `keep.js`).
- **Google Drive** (`drive.js`) needs no server. Signing in goes over to Google and straight back (`response_type=token`, scope `drive.file`, so only files the app made can be seen) and then goes on with what was asked. Files are known by their `appProperties`, so they can be renamed or moved; renaming a room's folder renames the room, and the other way round. `check` uploads what changed here (`stamp`: tries do not count, since a room opens with its starting design), adds rooms this device has not seen, and tells what is newer there. The sign-in ID goes in `ID`; it is not a secret. Whoever runs the app makes it once in Google Cloud (a web client, with the app's address as its redirect URI); while it is empty, Google Drive isn't offered, so nobody who uses the app meets any of that.
- **Opening quickly.** `sw.js` asks once per visit whether its `CACHE` name is still the newest and then serves everything from the device, so give `CACHE` a new name with every change. `index.html` names all of `app.js`'s imports as `modulepreload` (a test checks the list). `warm.js` draws the patterns and unpacks the scans in workers while the list of rooms is on show.
- Add new files to the list in `sw.js`.

# The ruler

Measures through the camera, draws a ruler along the distance, and takes photos with the ruler in them.

## Running it

WebXR needs **https** (or `localhost`), Chrome on Android, and Google Play Services for AR.

- `npm start` serves the app on port 8080. With the phone on USB, forward that port in `chrome://inspect` and open `localhost:8080` on the phone.
- Any static https host works, including GitHub Pages from the root of `main`.
- `npm test` runs the unit tests. `npm run test:e2e` runs both apps against a simulated AR phone and needs Playwright.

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

## Photos already taken (`src/photo.js`, `src/flat.js`)

*Measure in a photo* opens from the ruler, from a saved photo, and from the sheet with a room's bare wall and trim. Two ends are dragged onto the edges; a slow finger moves them a third as far.

- A photo saved by this app has its camera data (in the app's own storage, and in the JPEG as long as no other app has taken it out). The surface is fitted to the details around the marks, since a small gap has too few of its own, and is made upright or level if it nearly is.
- Any other photo needs the four corners of something of known size on the same wall. That gives the wall's perspective, and nothing about the camera has to be known.
- The "±" comes from moving every mark by as much as it may be off at the zoom it was placed at. It has been checked on made-up photos only.

## Interface rule

Fit the whole object in view and tap, then drag two lines to its edges on the still picture, then save. The ruler must lie on the object itself: the middle knob moves it whole, and it says so when it lies over two things at different distances. Prefer working something out (such as how the phone is held, `howHeld`) over adding a control for it.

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
| `src/photo.js`, `src/flat.js` | Measuring in a photo already taken: the screens, and the geometry |
| `src/pane.js` | A photo that zooms and slides, with grips to mark things; shared with Room Ideas |
| `src/app.js` | Buttons and screens |

Add new files to the list in `sw.js` so they work offline.

## Idea for later: rulers on full-quality photos

AR photos are limited to the AR camera feed's resolution. Each saved photo therefore also stores a clean copy and `meta` (camera matrices plus ruler endpoints), so the ruler could be redrawn over a sharper photo taken just before or after, once the two are aligned.
