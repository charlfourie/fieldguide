// The setup page: fills in a map file step by step, shows it beside the form, and publishes or downloads it at the end.
// The draft stays in this browser until then.
import { readMap, DRAFT, FEATURES, FONTS, STREETS, slug, isTimezone, isPoint } from './mapfile.js';
import { CATEGORY_ICONS, icon } from './icons.js';
import { DAYS, DAY_NAMES, parseDay, dayText } from './hours.js';
import { escape } from './html.js';
import { placesFromCsv, placesToCsv } from './spreadsheet.js';
import { boxAround } from './search.js';
import { publish, repoName, repoOfSite, tokenPage, fingerprint, PublishError } from './publish.js';

const $ = (id) => document.getElementById(id);
const BASE = `${DRAFT}#base`;
const GITHUB = `${DRAFT}#github`;
const COLORS = ['#1f6f8b', '#a3431f', '#6b3fa0', '#7a5a00', '#1f5c4d', '#a61e6b', '#1668b5', '#b42318'];
const STEPS = { words: 'Name and words', look: 'Look', categories: 'Categories', areas: 'Areas', places: 'Places', guides: 'Guides', options: 'Options', finish: 'Finish' };
const ON_MAP = ['areas', 'places'];

let draft;
let step = 'words';
let editing = null; // Which place or guide is open, by its place in the list.
let notes = []; // What was wrong with a file that was just opened.
let editMap = null;
let base = { sha: null, clean: false, at: 0 }; // The published file that the draft came from, whether the draft still equals it, and when it was published from here.
let github = { repo: '', token: '', keep: true };
let publishing = { state: '' }; // '', busy, waiting, live, slow, same, changed or failed

// ---------- the draft ----------

const EMPTY = { name: 'My map', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, categories: [{ name: 'Place', plural: 'Places' }] };
const past = [];
let previewTimer;
let undoField = null; // Typing in one field counts as one change.

function remember(field = null) { // Call before changing the draft.
  if (field && field === undoField) return;
  undoField = field;
  past.push({ draft: JSON.stringify(draft), base });
  if (past.length > 50) past.shift();
  $('undo').disabled = false;
}
function keepBase() { try { localStorage.setItem(BASE, JSON.stringify(base)); } catch {} }
function changed() {
  base = { ...base, clean: false };
  keepBase();
  if (publishing.state !== 'busy') publishing = { state: '' };
  try {
    localStorage.setItem(DRAFT, JSON.stringify(output()));
    $('saved').textContent = 'Draft kept in this browser';
  } catch { $('saved').textContent = 'The draft is too big to keep in this browser. Publish or download it before you leave.'; }
  clearTimeout(previewTimer);
  previewTimer = setTimeout(showPreview, 500);
  drawOnMap();
}
function showPreview() {
  if ($('preview').hidden) return;
  const frame = $('preview').contentWindow;
  if ($('preview').src) frame.location.reload(); else $('preview').src = './?preview';
}

// The map file as it will be saved, without what is empty or the same as when it is left out.
function output() {
  const file = structuredClone(draft);
  if (file.streets.light === STREETS.light && file.streets.dark === STREETS.dark) delete file.streets;
  const tidy = (object) => Object.fromEntries(Object.entries(object).filter(([, value]) => value !== '' && value != null && !(Array.isArray(value) && !value.length)));
  file.places = file.places.map(tidy);
  file.guides = file.guides.map(tidy);
  return tidy(file);
}
const fileText = () => `${JSON.stringify(output(), null, 2)}\n`;
function open(raw) {
  const { map, problems } = readMap(raw);
  draft = map;
  notes = problems;
  editing = null;
}

function pathOf(path) {
  const keys = path.split('.');
  const last = keys.pop();
  return [keys.reduce((object, key) => object[key], draft), last];
}
const valueAt = (path) => { const [object, key] = pathOf(path); return object[key]; };

// ---------- the form ----------

const field = (label, path, { hint = '', type = 'text', rows, more = '' } = {}) => `<label>${label}${rows
  ? `<textarea data-path="${path}" rows="${rows}" ${more}>${escape(valueAt(path))}</textarea>`
  : `<input data-path="${path}" type="${type}" value="${escape(valueAt(path))}" ${more}>`}${hint ? `<small>${hint}</small>` : ''}</label>`;
const button = (action, label, value = '', cls = 'pill') => `<button type="button" class="${cls}" data-do="${action}" data-value="${escape(value)}">${label}</button>`;
const fileButton = (id, label, accept) => `<label class="pill file">${label}<input type="file" id="${id}" accept="${accept}"></label>`;
const categoryOf = (place) => draft.categories.find((c) => c.id === place.category) ?? draft.categories[0];
const badge = (c) => `<span class="badge" style="--c:${c.color};--on-c:#fff">${icon(c.icon)}</span>`;

const forms = {
  words: () => `<h1>Name and words</h1>
    ${field('Name of the map', 'name', { more: 'maxlength="60"' })}
    ${field('One line about it', 'tagline', { more: 'maxlength="140"' })}
    <div class="pair">${field('One of them is a…', 'words.place', { hint: 'For example: bookshop' })}${field('Several are…', 'words.places', { hint: 'For example: bookshops' })}</div>
    ${field('About page', 'about', { rows: 7, hint: 'A blank line starts a new paragraph. ## makes a heading, - makes a list, **makes bold**.' })}
    ${field('Email address for visitors', 'contact', { type: 'email', hint: 'Anyone can see it. Suggestions are sent here. Leave it empty for none.' })}
    ${field('Notice at the top', 'notice', { hint: 'For example: “New map, so tell us what is missing.” Leave it empty for none.' })}
    <div class="tip">Working on a map you made before? ${fileButton('openfile', 'Open a map file', '.json,application/json')} ${button('empty', 'Start with an empty map')}</div>`,

  look: () => `<h1>Look</h1>
    ${field('Main colour', 'look.color', { type: 'color' })}
    <label>Letters<select data-path="look.font">${Object.keys(FONTS).map((f) => `<option value="${f}"${draft.look.font === f ? ' selected' : ''} style="font-family:${escape(FONTS[f])}">${{ system: 'Plain', rounded: 'Rounded', serif: 'Bookish', mono: 'Typewriter' }[f]}</option>`).join('')}</select><small>Uses letters that are already on the visitor’s device, so the exact look can differ.</small></label>
    <div><strong>Logo</strong><div class="line" style="margin-top:8px">${draft.look.logo ? `<img src="${escape(draft.look.logo)}" alt="Your logo" height="44">` : ''}${fileButton('logo', draft.look.logo ? 'Choose another picture' : 'Choose a picture', 'image/*')}${draft.look.logo ? button('nologo', 'Remove') : ''}</div></div>`,

  categories: () => `<h1>Categories</h1><p class="dim">Every ${escape(draft.words.place)} has one category. It decides the colour and picture of the pin.</p>
    ${draft.categories.map((c, i) => `<div class="box" style="--c:${c.color};--on-c:#fff"><div class="pair">${field('One', `categories.${i}.name`)}${field('Several', `categories.${i}.plural`)}</div>
      <div class="line"><input type="color" data-path="categories.${i}.color" value="${c.color}" aria-label="Colour"><details class="grow"><summary>Picture</summary><div class="icons">${Object.keys(CATEGORY_ICONS).map((name) => `<button type="button" data-do="icon" data-value="${i}:${name}" aria-label="${name}" aria-pressed="${c.icon === name}">${icon(name)}</button>`).join('')}</div></details>
      ${draft.categories.length > 1 ? button('dropcategory', 'Remove', i) : ''}</div></div>`).join('')}
    ${button('addcategory', 'Add a category', '', 'button')}`,

  areas: () => `<h1>Areas</h1><p class="dim">Areas let visitors look at one part of the map. You can leave them out for a small map.</p>
    <div class="tip">Move the map until it shows the area you want, then add it.</div>
    ${button('addarea', 'Add what the map shows', '', 'button')}
    ${draft.areas.map((a, i) => `<div class="line"><input data-path="areas.${i}.name" value="${escape(a.name)}" aria-label="Name of the area">${button('seearea', 'Show', i)}${button('movearea', 'Set to map', i)}${button('droparea', 'Remove', i)}</div>`).join('')}`,

  places: () => (draft.places[editing] ? placeForm(editing) : `<h1>Places</h1>
    <p class="dim">${draft.places.length} on the map. Click on the map to add one, or bring in a spreadsheet.</p>
    <div class="pills">${fileButton('csv', 'Bring in a spreadsheet', '.csv,text/csv')}${button('savecsv', 'Save as spreadsheet')}${draft.places.length ? button('noplaces', 'Remove all') : ''}</div>
    <details class="tip"><summary>What the spreadsheet needs</summary><p>Save it as CSV. The first row has the names of the columns. <b>name</b>, <b>latitude</b> and <b>longitude</b> are needed. You can also use category, address, town, phone, website, about, tags, photo and the days of the week.</p><p>Write hours as 09:00-17:00, or 09:00-12:30, 14:00-17:00, or closed. Put ; between tags.</p></details>
    ${draft.places.length ? `<div class="items">${draft.places.map((p, i) => `<button type="button" data-do="editplace" data-value="${i}">${badge(categoryOf(p))}<span><strong>${escape(p.name)}</strong><br><small class="dim">${escape([categoryOf(p).name, p.address].filter(Boolean).join(', '))}</small></span></button>`).join('')}</div>` : ''}`),

  guides: () => (draft.guides[editing] ? guideForm(editing) : `<h1>Guides</h1><p class="dim">Short articles with a list of places, such as a walk or a top five.</p>
    ${button('addguide', 'Write a guide', '', 'button')}
    ${draft.guides.length ? `<div class="items">${draft.guides.map((g, i) => `<button type="button" data-do="editguide" data-value="${i}"><span><strong>${escape(g.title)}</strong><br><small class="dim">${g.places.length} on its list</small></span></button>`).join('')}</div>` : ''}`),

  options: () => `<h1>Options</h1>
    ${FEATURES.map((name) => `<label class="check"><input type="checkbox" data-path="features.${name}"${draft.features[name] ? ' checked' : ''}><span>${{
      hours: 'Opening hours<small>Shows what is open now, and lets people pick a day</small>', tags: 'Tags<small>Things to filter by, such as “outside tables”</small>',
      guides: 'Guides<small>The page with your articles</small>', saved: 'Saved places<small>Visitors can keep favourites in their own browser</small>',
      suggestions: 'Suggestions<small>Visitors can suggest a place or a correction, by email or on GitHub</small>' }[name]}</span></label>`).join('')}
    ${field('Send suggestions to a GitHub repository', 'suggestions.github', { hint: 'For example: yourname/yourmap. Suggestions are then public, and people need a GitHub account. Leave it empty to use your email address.' })}
    <label>Time zone<select data-path="timezone">${[...new Set([draft.timezone, 'UTC', ...(Intl.supportedValuesOf?.('timeZone') ?? [])])].map((z) => `<option${z === draft.timezone ? ' selected' : ''}>${z}</option>`).join('')}</select><small>Decides what is open now.</small></label>
    <label>Public holidays<textarea rows="4" id="holidays" placeholder="2027-01-01">${escape(draft.holidays.join('\n'))}</textarea><small>One date on each line, as year-month-day. The map then says that hours may differ.</small></label>`,

  finish: () => {
    const { problems } = readMap(output());
    const hints = [!draft.places.length && 'There are no places on the map yet.', draft.features.suggestions && !draft.contact && !draft.suggestions.github && 'Suggestions are on, but there is no email address or repository to send them to, so visitors won’t see them.'].filter(Boolean);
    return `<h1>Finish</h1>${problems.length || hints.length ? warning([...problems, ...hints]) : '<div class="tip">Everything looks right.</div>'}
      <h2>Put it online</h2>
      ${publishForm()}
      <details class="tip"><summary>Do it by hand instead</summary>
        <p>${button('download', 'Download map file')}</p>
        <ol><li>Open your copy of Field Guide on GitHub.</li><li>Choose <b>Add file</b>, then <b>Upload files</b>.</li><li>Drop in <b>map.json</b>. It has to have exactly that name.</li><li>Choose <b>Commit changes</b>. Your map changes about a minute later.</li></ol></details>
      <p class="dim">First time? The <a href="https://github.com/charlfourie/fieldguide#set-up-your-own-map" target="_blank" rel="noopener">readme</a> shows how to make your copy and turn on its web page.</p>`;
  },
};
const warning = (list) => `<div class="warn"><ul>${list.slice(0, 12).map((text) => `<li>${escape(text)}</li>`).join('')}</ul>${list.length > 12 ? `<p>And ${list.length - 12} more.</p>` : ''}</div>`;

function publishForm() {
  const repo = repoName(github.repo);
  const busy = publishing.state === 'busy';
  const publishButton = `<button type="button" class="button" data-do="publish"${busy ? ' disabled' : ''}>${busy ? 'Publishing…' : 'Publish'}</button>`;
  const link = (path, label) => `<a href="https://github.com/${escape(repo)}${path}" target="_blank" rel="noopener">${label}</a>`;
  const news = {
    waiting: () => '<div class="tip">Published. Your map changes in about a minute. This page tells you when it does.</div>',
    elsewhere: () => `<div class="tip">Published to ${link('', escape(repo))}. The map there changes in about a minute.</div>`,
    live: () => '<div class="tip">Your new map is online. <a href="./" target="_blank">Open it</a></div>',
    slow: () => `<div class="warn">Published, but the web page has not changed yet. ${link('/actions', 'See what GitHub is doing')}, and check that Pages is turned on in the settings of the repository.</div>`,
    same: () => '<div class="tip">This map is already on GitHub, so there is nothing to publish.</div>',
    failed: () => `<div class="warn">${escape(publishing.message)}</div>`,
    changed: () => `<div class="warn"><p>The map on GitHub is not the one this draft started from. Someone may have changed it, or you did on another device. Nothing is published yet.</p>
      <div class="pills">${button('takepublished', 'Open the one on GitHub')}${button('replacepublished', 'Replace it with this draft')}</div>
      <p class="dim small">GitHub keeps earlier versions, so you can go back.</p></div>`,
  }[publishing.state]?.() ?? '';
  if (github.connected) return `<p>Publishes to ${link('', escape(repo))}.</p><div class="pills">${publishButton}${button('disconnect', 'Disconnect')}</div><div role="status">${news}</div>`;
  return `<p class="dim">Connect to your copy on GitHub once. After that, publishing is one click.</p>
    <label>Your copy on GitHub<input id="repo" value="${escape(github.repo)}" placeholder="yourname/my-map" autocapitalize="off" spellcheck="false"></label>
    <div><strong>Access token</strong><p class="dim small">A token lets this page save the map for you. On GitHub:</p>
      <ol class="small"><li><a id="tokenpage" href="${escape(tokenPage(repo))}" target="_blank" rel="noopener">Open the page for a new token</a>. Most of it is filled in.</li><li>Under <b>Repository access</b>, choose <b>Only select repositories</b> and pick your copy.</li><li>Choose <b>Generate token</b>, copy it and paste it here.</li></ol></div>
    <label>Paste the token<input id="token" type="password" value="${escape(github.token)}" autocomplete="off" placeholder="github_pat_…"><small>It is sent only to GitHub. Only paste it on your own copy of Field Guide, never on someone else’s.</small></label>
    <label class="check"><input type="checkbox" id="keeptoken"${github.keep ? ' checked' : ''}><span>Stay connected in this browser<small>Untick this on a shared computer</small></span></label>
    ${publishButton}<div role="status">${news}</div>`;
}

function placeForm(i) {
  const p = draft.places[i];
  return `${button('close', `${icon('chevron-left')}All places`, '', 'link back')}<h1>${escape(p.name)}</h1>
    <div class="tip">Click on the map to move the pin.</div>
    ${field('Name', `places.${i}.name`, { more: 'maxlength="120"' })}
    <label>Category<select data-path="places.${i}.category">${draft.categories.map((c) => `<option value="${c.id}"${c.id === p.category ? ' selected' : ''}>${escape(c.name)}</option>`).join('')}</select></label>
    <div class="pair">${field('Latitude', `places.${i}.lat`, { more: 'inputmode="decimal"' })}${field('Longitude', `places.${i}.lng`, { more: 'inputmode="decimal"' })}</div>
    <div class="pair">${field('Address', `places.${i}.address`)}${field('Town or suburb', `places.${i}.town`)}</div>
    <div class="pair">${field('Phone', `places.${i}.phone`)}${field('Website', `places.${i}.website`, { type: 'url', more: 'placeholder="https://"' })}</div>
    ${field('About', `places.${i}.about`, { rows: 3 })}
    <label>Tags<input id="tags" value="${escape(p.tags.join(', '))}"><small>Put a comma between them.</small></label>
    ${field('Photo', `places.${i}.photo`, { hint: 'A web address, or the name of a file in your copy, such as photos/shop.jpg' })}
    <div><strong>Hours</strong><p class="dim small">Write 09:00-17:00, or 09:00-12:30, 14:00-17:00, or 24 hours, or closed. Leave a day empty if you don’t know.</p><div class="hoursgrid">${DAYS.map((d, n) => `<span>${DAY_NAMES[n]}</span><input data-day="${d}" value="${escape(dayText(p.hours?.[d]))}" aria-label="${DAY_NAMES[n]}">`).join('')}</div></div>
    ${button('dropplace', `${icon('trash-2')}Remove this ${escape(draft.words.place)}`, i)}`;
}
function guideForm(i) {
  const g = draft.guides[i];
  return `${button('close', `${icon('chevron-left')}All guides`, '', 'link back')}<h1>${escape(g.title)}</h1>
    ${field('Title', `guides.${i}.title`)}${field('In one line', `guides.${i}.summary`)}
    ${field('Text', `guides.${i}.text`, { rows: 10, hint: 'A blank line starts a new paragraph. ## makes a heading, - makes a list, **makes bold**.' })}
    ${field('Picture', `guides.${i}.photo`, { hint: 'A web address, or the name of a file in your copy, such as photos/walk.jpg' })}
    <div><strong>Places in this guide</strong><p class="dim small">They are listed in the order you tick them.</p><div class="box">${draft.places.map((p) => `<label class="check"><input type="checkbox" data-inguide="${escape(p.id)}"${g.places.includes(p.id) ? ' checked' : ''}><span>${escape(p.name)}</span></label>`).join('') || 'Add some places first.'}</div></div>
    ${button('dropguide', `${icon('trash-2')}Remove this guide`, i)}`;
}

function draw({ keepScroll = false } = {}) {
  const top = keepScroll ? $('form').scrollTop : 0;
  undoField = null;
  $('steps').innerHTML = Object.entries(STEPS).map(([id, name]) => `<button data-do="step" data-value="${id}"${id === step ? ' aria-current="step"' : ''}>${name}</button>`).join('');
  $('form').innerHTML = (notes.length ? warning(notes) : '') + forms[step]();
  $('form').scrollTop = top;
  $('editmap').hidden = !ON_MAP.includes(step);
  if ($('preview').hidden !== ON_MAP.includes(step)) {
    $('preview').hidden = ON_MAP.includes(step);
    showPreview();
  }
  if (ON_MAP.includes(step)) startEditMap();
}
const redraw = () => { changed(); draw({ keepScroll: true }); };

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 5000);
}

// ---------- the map for areas and places ----------

async function startEditMap() {
  if (editMap) { editMap.view?.resize(); drawOnMap(); return; }
  editMap = { markers: [] };
  try {
    const { Map: StreetMap, Marker, NavigationControl, setWorkerUrl } = await import('./vendor/maplibre-gl.mjs');
    setWorkerUrl(new URL('./vendor/maplibre-gl-worker.mjs', import.meta.url).href);
    const [w, s, e, n] = draft.areas.length ? boxAround(draft.areas.flatMap(({ box }) => [{ lng: box[0], lat: box[1] }, { lng: box[2], lat: box[3] }])) : boxAround(draft.places);
    const view = new StreetMap({ container: $('editmap'), style: draft.streets.light, bounds: [[w, s], [e, n]], fitBoundsOptions: { padding: 50 }, dragRotate: false });
    view.addControl(new NavigationControl({ showCompass: false }));
    view.on('click', ({ lngLat }) => clickMap(lngLat.wrap()));
    view.on('move', placeBoxes);
    editMap = { view, Marker, markers: [] };
    drawOnMap();
  } catch (error) {
    console.error(error);
    $('editmap').innerHTML = '<p class="empty" style="padding:30px">The street map can’t be shown on this device. You can still type a latitude and longitude, or bring in a spreadsheet.</p>';
  }
}
function drawOnMap() {
  if (!editMap?.view || $('editmap').hidden) return;
  for (const marker of editMap.markers) marker.remove();
  editMap.markers = [];
  $('editmap').querySelectorAll('.areabox').forEach((el) => el.remove());
  if (step === 'areas') {
    for (const area of draft.areas) {
      const el = Object.assign(document.createElement('div'), { className: 'areabox' });
      el.style.cssText = 'position:absolute;pointer-events:none;z-index:1';
      el.area = area;
      editMap.view.getCanvasContainer().append(el);
    }
    placeBoxes();
    return;
  }
  draft.places.forEach((place, i) => {
    const [lat, lng] = [Number(place.lat), Number(place.lng)];
    if (!isPoint(lat, lng)) return;
    const category = categoryOf(place);
    const el = Object.assign(document.createElement('button'), { className: `pin${i === editing ? ' chosen' : ''}`, title: place.name, innerHTML: `<span>${icon(category.icon)}</span>` });
    el.style.cssText = `--c:${category.color};--on-c:#fff`;
    el.setAttribute('aria-label', place.name);
    el.addEventListener('click', (event) => { event.stopPropagation(); editing = i; draw(); });
    editMap.markers.push(new editMap.Marker({ element: el, anchor: 'bottom' }).setLngLat([lng, lat]).addTo(editMap.view));
  });
}
function placeBoxes() {
  for (const el of $('editmap').querySelectorAll('.areabox')) {
    const [w, s, e, n] = el.area.box;
    const a = editMap.view.project([w, n]);
    const b = editMap.view.project([e, s]);
    Object.assign(el.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${b.x - a.x}px`, height: `${b.y - a.y}px` });
  }
}
const round = (n) => Math.round(n * 1e6) / 1e6;
function newId(name, list) {
  const base = slug(name) || 'item';
  let id = base;
  for (let n = 2; list.some((item) => item.id === id); n++) id = `${base}-${n}`;
  return id;
}
function clickMap({ lat, lng }) {
  if (step !== 'places') return;
  remember();
  const at = { lat: round(lat), lng: round(lng) };
  if (draft.places[editing]) Object.assign(draft.places[editing], at);
  else {
    const name = `New ${draft.words.place}`;
    const blank = { address: '', town: '', phone: '', website: '', about: '', photo: '', tags: [], hours: null };
    draft.places.push({ id: newId(name, draft.places), name, category: draft.categories[0].id, ...at, ...blank });
    editing = draft.places.length - 1;
  }
  redraw();
}
const shownBox = () => { const b = editMap.view.getBounds(); return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(round); };

// ---------- what the buttons do ----------

function download(name, content, type) {
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([content], { type })), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

// ---------- publishing ----------

function keepGithub() {
  const { repo, token, keep, connected } = github;
  try {
    localStorage.removeItem(GITHUB);
    sessionStorage.removeItem(GITHUB);
    if (connected) (keep ? localStorage : sessionStorage).setItem(GITHUB, JSON.stringify({ repo, token, keep, connected }));
  } catch {}
}
function showPublishing(state, more = {}) {
  publishing = { state, ...more };
  if (step === 'finish') draw({ keepScroll: true });
}
async function publishDraft(over = base.sha) {
  if (publishing.state === 'busy') return;
  const repo = repoName(github.repo);
  if (!repo) { showPublishing('failed', { message: 'Fill in your copy on GitHub first, such as yourname/my-map.' }); return; }
  if (!github.token) { showPublishing('failed', { message: 'Paste an access token first.' }); return; }
  showPublishing('busy');
  const text = fileText();
  try {
    const answer = await publish({ repo, token: github.token, text, base: over });
    if (answer.result === 'changed') { showPublishing('changed', answer); return; }
    base = { sha: answer.sha, clean: fileText() === text, at: Date.now() };
    for (const entry of past) entry.base = { ...base, clean: false };
    keepBase();
    github = { ...github, repo, connected: true };
    keepGithub();
    if (answer.result === 'same') { showPublishing('same'); return; }
    const here = repoOfSite(location.href);
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    if (local || (here && here.toLowerCase() !== repo.toLowerCase())) { showPublishing('elsewhere'); return; }
    showPublishing('waiting');
    waitUntilLive(publishing, answer.sha);
  } catch (error) {
    if (!(error instanceof PublishError)) console.error(error);
    showPublishing('failed', { message: error instanceof PublishError ? error.message : 'Something went wrong, so the map is not published. You can still do it by hand.' });
  }
}
// Looks at the web page every 10 seconds, for 5 minutes, or until something else happens on this page.
async function waitUntilLive(round, sha) {
  for (let i = 0; i < 30; i++) {
    await new Promise((done) => { setTimeout(done, 10_000); });
    if (publishing !== round) return;
    const live = await publishedFile().catch(() => null);
    if (publishing !== round) return;
    if (live?.sha === sha) { showPublishing('live'); return; }
  }
  showPublishing('slow');
}
async function publishedFile() {
  const answer = await fetch('map.json', { cache: 'no-cache' });
  if (!answer.ok) throw new Error(`map.json could not be loaded (${answer.status}).`);
  const bytes = await answer.arrayBuffer();
  return { raw: JSON.parse(new TextDecoder().decode(bytes)), sha: await fingerprint(bytes).catch(() => null) };
}

const drop = (list) => (i) => { remember(); draft[list].splice(Number(i), 1); editing = null; redraw(); };

const actions = {
  step(id) { step = id; editing = null; notes = []; draw(); $('form').focus({ preventScroll: true }); },
  undo() { if (!past.length) return; const last = past.pop(); draft = JSON.parse(last.draft); base = last.base; $('undo').disabled = !past.length; editing = null; redraw(); },
  close() { editing = null; draw(); drawOnMap(); },
  empty() { remember(); open(EMPTY); redraw(); toast('This is an empty map. Undo brings the last one back.'); },
  nologo() { remember(); draft.look.logo = ''; redraw(); },
  addcategory() { remember(); const name = 'New category'; draft.categories.push({ id: newId(name, draft.categories), name, plural: name, icon: 'map-pin', color: COLORS[draft.categories.length % COLORS.length] }); redraw(); },
  dropcategory(i) {
    remember();
    const [gone] = draft.categories.splice(Number(i), 1);
    const moved = draft.places.filter((p) => p.category === gone.id);
    for (const place of moved) place.category = draft.categories[0].id;
    redraw();
    if (moved.length) toast(`${moved.length} moved to ${draft.categories[0].name}. Undo brings the category back.`);
  },
  icon(value) { remember(); const [i, name] = value.split(':'); draft.categories[i].icon = name; redraw(); $('form').querySelectorAll('details')[i].open = true; },
  addarea() {
    if (!editMap?.view) return toast('The map has to load first.');
    remember(); const name = `Area ${draft.areas.length + 1}`;
    draft.areas.push({ id: newId(name, draft.areas), name, box: shownBox() }); redraw();
    return undefined;
  },
  movearea(i) { if (!editMap?.view) return; remember(); draft.areas[i].box = shownBox(); redraw(); },
  seearea(i) { const [w, s, e, n] = draft.areas[i].box; editMap?.view?.fitBounds([[w, s], [e, n]], { padding: 40 }); },
  droparea: drop('areas'),
  editplace(i) { editing = Number(i); draw(); const p = draft.places[editing]; if (isPoint(Number(p.lat), Number(p.lng))) editMap?.view?.easeTo({ center: [p.lng, p.lat] }); },
  dropplace(i) { const { id } = draft.places[i]; drop('places')(i); for (const g of draft.guides) g.places = g.places.filter((p) => p !== id); changed(); },
  noplaces() { remember(); draft.places = []; for (const g of draft.guides) g.places = []; redraw(); toast('All places removed. Undo brings them back.'); },
  savecsv() { download('places.csv', `\uFEFF${placesToCsv(draft.places, draft.categories)}`, 'text/csv'); },
  addguide() { remember(); draft.guides.push({ id: newId('new-guide', draft.guides), title: 'New guide', summary: '', text: '', photo: '', places: [] }); editing = draft.guides.length - 1; redraw(); },
  editguide(i) { editing = Number(i); draw(); },
  dropguide: drop('guides'),
  download() { download('map.json', fileText(), 'application/json'); toast('map.json is in your downloads.'); },
  publish() { publishDraft(); },
  replacepublished() { publishDraft(publishing.sha); },
  takepublished() {
    let raw;
    const { sha, text } = publishing;
    try { raw = JSON.parse(text); } catch { toast('The file on GitHub has a mistake in it, so it can’t be opened.'); return; }
    remember(); open(raw);
    base = { sha, clean: false, at: 0 };
    redraw(); toast('This is the map from GitHub. Undo brings your draft back.');
  },
  disconnect() { github = { ...github, token: '', connected: false }; keepGithub(); showPublishing(''); toast('This browser has forgotten the token. You can delete it on GitHub too.'); },
};

const files = {
  async openfile(file) {
    const bytes = await file.arrayBuffer();
    const raw = JSON.parse(new TextDecoder().decode(bytes));
    const sha = await fingerprint(bytes).catch(() => null);
    remember(); open(raw); base = { sha, clean: false, at: 0 }; redraw(); toast(`${draft.name} is open.`);
  },
  async csv(file) {
    const found = placesFromCsv(await file.text(), draft.categories);
    notes = found.problems;
    if (!found.places.length) { draw(); return; }
    remember();
    found.categories.forEach((c) => draft.categories.push({ ...c, icon: 'map-pin', color: COLORS[draft.categories.length % COLORS.length] }));
    const before = draft.places.length;
    const { map } = readMap({ categories: draft.categories, places: [...draft.places, ...found.places] }); // Fills in the ids.
    draft.places = map.places;
    editMap?.view?.fitBounds((([w, s, e, n]) => [[w, s], [e, n]])(boxAround(draft.places)), { padding: 50 });
    redraw(); toast(`${draft.places.length - before} added.`);
  },
  async logo(file) {
    const url = URL.createObjectURL(file);
    try {
      const image = Object.assign(new Image(), { src: url });
      await image.decode();
      const scale = Math.min(1, 192 / Math.max(image.naturalWidth || 192, image.naturalHeight || 192));
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round((image.naturalWidth || 192) * scale)), height: Math.max(1, Math.round((image.naturalHeight || 192) * scale)) });
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      remember(); draft.look.logo = canvas.toDataURL('image/png'); redraw();
    } finally { URL.revokeObjectURL(url); }
  },
};

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-do]');
  if (el) actions[el.dataset.do]?.(el.dataset.value);
});
document.addEventListener('input', ({ target }) => {
  const { path, day, inguide } = target.dataset;
  if (path) {
    remember(path);
    const [object, key] = pathOf(path);
    const position = key === 'lat' || key === 'lng';
    object[key] = target.type === 'checkbox' ? target.checked : position && target.value.trim() && Number.isFinite(Number(target.value)) ? Number(target.value) : target.value;
  } else if (day) {
    const spans = parseDay(target.value);
    const wrong = target.value.trim() && !spans;
    target.setCustomValidity(wrong ? 'Write 09:00-17:00 or closed' : '');
    target.setAttribute('aria-invalid', String(Boolean(wrong)));
    if (wrong) return;
    remember(`hours.${editing}.${day}`);
    const place = draft.places[editing];
    const hours = { ...place.hours };
    if (spans) hours[day] = spans; else delete hours[day];
    place.hours = Object.keys(hours).length ? hours : null;
  } else if (inguide) {
    remember();
    const guide = draft.guides[editing];
    guide.places = target.checked ? [...guide.places, inguide] : guide.places.filter((id) => id !== inguide);
  } else if (target.id === 'tags') { remember('tags'); draft.places[editing].tags = [...new Set(target.value.split(',').map((t) => t.trim()).filter(Boolean))]; }
  else if (target.id === 'holidays') { remember('holidays'); draft.holidays = target.value.split(/\s+/).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)); }
  else if (target.id === 'repo') {
    github.repo = target.value;
    $('tokenpage').href = tokenPage(repoName(target.value));
    return;
  } else if (target.id === 'token') { github.token = target.value.trim(); return; }
  else if (target.id === 'keeptoken') { github.keep = target.checked; return; }
  else return;
  changed();
});
document.addEventListener('change', async ({ target }) => {
  if (target.dataset.day) { target.reportValidity(); return; }
  if (target.type !== 'file' || !target.files[0]) return;
  try { await files[target.id](target.files[0]); } catch (error) { console.error(error); toast('That file could not be read.'); }
  target.value = '';
});

const stored = (key, place = localStorage) => { try { return JSON.parse(place.getItem(key)); } catch { return null; } };

async function start() {
  // Before each copy had a draft of its own, there was one for all of them. The first copy that is opened takes it.
  const old = stored('fieldguide.setup');
  if (old && !stored(DRAFT)) try { localStorage.setItem(DRAFT, JSON.stringify(old)); } catch {}
  localStorage.removeItem('fieldguide.setup');

  github = { ...github, repo: repoOfSite(location.href) ?? '', ...(stored(GITHUB) ?? stored(GITHUB, sessionStorage)) };
  let raw = stored(DRAFT);
  base = stored(BASE) ?? base;
  // A draft without changes gives way to a newer map. Just after publishing the web page is still behind, so then the draft stays.
  const replaceable = !raw || (base.clean && Date.now() - base.at > 15 * 60_000);
  const published = replaceable ? await publishedFile().catch(() => null) : null;
  const fresh = !raw || (published && published.sha !== base.sha);
  if (fresh) {
    raw = published?.raw ?? EMPTY;
    base = { sha: published?.sha ?? null, clean: true, at: 0 };
  } else $('saved').textContent = 'Went on with the draft in this browser';
  if (!isTimezone(raw.timezone)) raw.timezone = EMPTY.timezone;
  open(raw);
  try { localStorage.setItem(DRAFT, JSON.stringify(output())); } catch {}
  keepBase();
  draw();
  showPreview();
}
start();
