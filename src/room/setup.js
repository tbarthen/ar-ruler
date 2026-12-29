// The one-time setup of Google Drive, for whoever runs this app. Google wants every app that uses Drive to be registered by its owner.
// Each step opens the right page of Google's in a new tab and says what to press there; this one stays where it was.
import { address } from './drive.js';

const G = 'https://console.cloud.google.com/';
export const STEPS = [
  { title: 'Make a project', page: `${G}projectcreate`, copy: ['name', 'Room Ideas'], todo: ['Paste the name, <b>Room Ideas</b>', 'Press <b>Create</b>'] },
  { title: 'Turn on Google Drive', page: `${G}apis/library/drive.googleapis.com`, todo: ['Check that <b>Room Ideas</b> shows at the top. If not, pick it there', 'Press <b>Enable</b>'] },
  { title: 'Name your app', page: `${G}auth/overview`, copy: ['name', 'Room Ideas'], todo: ['Press <b>Get started</b>', 'Paste the name, <b>Room Ideas</b>, and pick your email', 'For Audience, pick <b>External</b>', 'Enter your email again, agree, and press <b>Create</b>'] },
  { title: 'Open it up', page: `${G}auth/audience`, todo: ['Press <b>Publish app</b>, then <b>Confirm</b>'], why: 'Otherwise Google signs you out every week.' },
  { title: 'Get the ID', page: `${G}auth/clients/create`, copy: ['address', address], todo: ['For Application type, pick <b>Web application</b>', 'Under <b>Authorized redirect URIs</b>, press <b>Add URI</b> and paste the address', 'Press <b>Create</b>, then copy the <b>Client ID</b> it shows'], paste: true },
];
const KEY = 'room-ideas-setup';
export const at = () => Math.max(0, Math.min(STEPS.length - 1, +localStorage.getItem(KEY) || 0));
export const goTo = (n) => localStorage.setItem(KEY, n);
export const finished = () => localStorage.removeItem(KEY);
/** The client ID in what was pasted, or null. */
export const findId = (text) => /\d+-[a-z0-9]+\.apps\.googleusercontent\.com/i.exec(text)?.[0].toLowerCase() ?? null;
/** The page of Google's for this step. */
export const page = () => STEPS[at()].page;
export const copyText = () => { const c = STEPS[at()].copy?.[1]; return typeof c === 'function' ? c() : c; };
/** `opened`: they have been to Google's page, so going on is the next thing to press. `typing`: the ID couldn't be read from the clipboard. */
export function stepHtml(esc, { opened, typing } = {}) {
  const n = at(), s = STEPS[n];
  return `<div class="dots" role="img" aria-label="Step ${n + 1} of ${STEPS.length}">${STEPS.map((_, i) => `<i class="${i < n ? 'did' : i === n ? 'at' : ''}"></i>`).join('')}</div><p class="where">Step ${n + 1} of ${STEPS.length}${n ? '' : '. Once only. After that it’s one button'}</p><h2>${s.title}</h2>
    <ol class="todo">${s.todo.map((t) => `<li>${t}</li>`).join('')}<li>Come back to this tab</li></ol>${s.why ? `<p>${s.why}</p>` : ''}
    <button class="${opened ? 'outline' : 'primary'}" data-do="setupOpen">${s.copy ? `Copy the ${s.copy[0]} and open Google` : 'Open Google'}</button>
    ${s.paste ? `${typing ? '<textarea id="driveId" aria-label="Client ID" placeholder="Paste the Client ID here"></textarea>' : ''}<button class="${opened ? 'primary' : 'outline'}" data-do="setupCheck">${typing ? 'Connect' : 'Paste the ID and connect'}</button>${opened ? '<p>If Google says “redirect_uri_mismatch”, wait five minutes, come back and try again.</p>' : ''}` : `<button class="${opened ? 'primary' : 'outline'}" data-do="setupNext">Done, next step</button>`}
    ${n ? '<button class="outline" data-do="setupBack">Back a step</button>' : ''}`;
}
