// The one-time setup of Google Drive, for whoever runs this app. Google wants every app that uses Drive to be registered by its owner.
// Each step opens the right page of Google's in a new tab and says what to press there; this one stays where it was.
import { address } from './drive.js';

// `projectselector2` asks for the project first: on a phone Google doesn't show which one is in use. It stays picked for the pages after.
const G = 'https://console.cloud.google.com/';
export const STEPS = [
  { title: 'Make a project', page: `${G}projectcreate`, copy: ['name', 'Room Ideas'], todo: ['In the <b>Project name</b> box, replace what’s there with <b>“Room Ideas”</b>. (We copy it for you, so you can just paste.)', 'Press <b>Create</b>'] },
  { title: 'Turn on Google Drive', page: `${G}projectselector2/apis/library/drive.googleapis.com`, todo: ['In the list of projects, pick <b>Room Ideas</b>', 'Press <b>Enable</b>'] },
  { title: 'Name your app', page: `${G}auth/overview`, copy: ['name', 'Room Ideas'], todo: ['Press <b>Get started</b>', 'In the <b>App name</b> box, paste <b>“Room Ideas”</b> again. Then pick your email below it', 'For Audience, pick <b>External</b>', 'Enter your email again, agree, and press <b>Create</b>'] },
  { title: 'Open it up', page: `${G}auth/audience`, todo: ['Press <b>Publish app</b>, then <b>Confirm</b>'], why: 'Otherwise Google signs you out every week.' },
  { title: 'Get the ID', page: `${G}auth/clients/create`, copy: ['address', address], todo: ['For Application type, pick <b>Web application</b>', `Under <b>Authorized redirect URIs</b>, press <b>Add URI</b> and paste this app’s address: <b style="overflow-wrap:anywhere">${address()}</b> (We copy it for you.)`, 'Press <b>Create</b>, then copy the <b>Client ID</b> it shows'], paste: true },
];
/** With a project they already have, as Google allows only so many: no new one to make or name. */
const REUSE = [
  { title: 'Pick a project you have', page: `${G}projectselector2/apis/library/drive.googleapis.com`, todo: ['In the list of projects, pick one. One that already uses Google Drive is best', 'Press <b>Enable</b>. If it says <b>Manage</b> instead, it’s already on'], why: 'Google will show that project’s app name when you sign in. Your rooms still get their own folder.' },
  { title: 'Check that it’s open', page: `${G}auth/audience`, todo: ['If it says <b>In production</b>, there’s nothing to do', 'If it says <b>Testing</b>, press <b>Publish app</b>, then <b>Confirm</b>', 'If it says <b>Get started</b>, press that, pick <b>External</b>, and fill in the rest'], why: 'Otherwise Google signs you out every week.' },
  STEPS.at(-1),
];
const KEY = 'room-ideas-setup', PATH = 'room-ideas-setup-reuse', list = () => (localStorage.getItem(PATH) ? REUSE : STEPS);
/** Switches to a project they already have, or back to making one. */
export const reuse = (on) => { if (on) localStorage.setItem(PATH, '1'); else localStorage.removeItem(PATH); goTo(0); };
/** Coming to it anew: on from where they were, but the shorter way only counts once a step of it is done. */
export const begin = () => { if (!at()) reuse(false); };
export const back = () => { if (at()) goTo(at() - 1); else reuse(false); };
/** To the step that turns on Google Drive. */
export const toDrive = () => goTo(list().findIndex((s) => /drive\.googleapis/.test(s.page)));
export const at = () => Math.max(0, Math.min(list().length - 1, +localStorage.getItem(KEY) || 0));
export const goTo = (n) => localStorage.setItem(KEY, n);
export const finished = () => { localStorage.removeItem(KEY); localStorage.removeItem(PATH); };
/** The client ID in what was pasted, or null. */
export const findId = (text) => /\d+-[a-z0-9]+\.apps\.googleusercontent\.com/i.exec(text)?.[0].toLowerCase() ?? null;
/** The page of Google's for this step. */
export const page = () => list()[at()].page;
export const copyText = () => { const c = list()[at()].copy?.[1]; return typeof c === 'function' ? c() : c; };
/** `opened`: they have been to Google's page, so going on is the next thing to press. `typing`: the ID couldn't be read from the clipboard. */
export function stepHtml(esc, { opened, typing } = {}) {
  const all = list(), n = at(), s = all[n], own = all === REUSE;
  return `<div class="steps" role="img" aria-label="Step ${n + 1} of ${all.length}">${all.map((_, i) => `<i class="${i < n ? 'did' : i === n ? 'at' : ''}"></i>`).join('')}</div><p class="where">Step ${n + 1} of ${all.length}${n ? '' : '. Once only. After that it’s one button'}</p><h2>${s.title}</h2>
    <h3>${opened ? 'On Google’s page:' : 'You’ll do this on Google’s page:'}</h3><ol class="todo">${s.todo.map((t) => `<li>${t}</li>`).join('')}<li>Come back to this Room Ideas tab</li></ol>${s.why ? `<p>${s.why}</p>` : ''}
    ${opened ? '' : '<label class="read"><input type="checkbox" id="setupRead">I’ve read these steps</label>'}<button class="${opened ? 'outline' : 'primary'}" data-do="setupOpen"${opened ? '' : ' aria-disabled="true"'}>${opened ? 'Open Google’s page again' : 'Open Google’s page'}</button>
    ${s.paste ? `${typing ? '<textarea id="driveId" aria-label="Client ID" placeholder="Paste the Client ID here"></textarea>' : ''}<button class="${opened ? 'primary' : 'plain wide'}" data-do="setupCheck">${typing ? 'Connect' : opened ? 'Paste the ID and connect' : 'I already copied the ID'}</button>${opened ? '<p>If Google says “redirect_uri_mismatch”, wait five minutes, come back and try again.</p>' : ''}` : `<button class="${opened ? 'primary' : 'plain wide'}" data-do="setupNext">${opened ? 'Done, next step' : 'I already did this step'}</button>`}
    ${!n && !own && opened ? '<button class="outline stuck" data-do="setupReuse">Google says I hit a project limit<svg><use href="#i-next"/></svg></button>' : ''}${n || own ? '<button class="plain wide" data-do="setupBack">Back a step</button>' : ''}`;
}
