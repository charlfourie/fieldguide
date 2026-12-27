// The map app: loads a map file, shows its places on the map and in the panel, and follows the address (#/place/…).
import { readMap, FONTS, slug } from './mapfile.js';
import { icon } from './icons.js';
import { escape, formatText } from './html.js';
import { openNow, comingDays, hoursLines, isOpenOn } from './hours.js';
import { findPlaces, distance, distanceText, inArea, middleOf, boxAround } from './search.js';
import { createMap } from './streetmap.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isPreview = params.has('preview'); // The setup page shows the unfinished map this way.

let map; // What the map file says.
let streets = null; // The map on screen. Stays null when it can't be drawn; everything else still works.
let store; // What this browser remembers: saved places and the chosen area.
let here = null; // Where the visitor is, once they have asked for it.
let results = [];

const filters = { area: null, categories: [], tags: [], day: '', only: null, query: '', saved: false, guide: null };
let showFilters = false;

// ---------- loading ----------

async function loadMapFile() {
  if (isPreview) return JSON.parse(localStorage.getItem('fieldguide.setup') ?? '{}');
  // ?map=examples/night-bites.json shows another map from this same site.
  const wanted = params.get('map') ?? '';
  const file = /^[\w-]+(\/[\w-]+)*\.json$/.test(wanted) ? wanted : 'map.json';
  const answer = await fetch(file, { cache: 'no-cache' });
  if (!answer.ok) throw new Error(`${file} could not be loaded (${answer.status}).`);
  return answer.json();
}

function memory(name) {
  const key = `fieldguide.${slug(name)}`;
  let data = {};
  try { data = JSON.parse(localStorage.getItem(key)) ?? {}; } catch {}
  return {
    get: (field, fallback) => data[field] ?? fallback,
    set(field, value) {
      data[field] = value;
      try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
    },
  };
}

const readable = (hex) => { // Black or white text, whichever is easier to read on this colour.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18 ? '#111111' : '#ffffff';
};

function applyLook() {
  const root = document.documentElement.style;
  root.setProperty('--brand', map.look.color);
  root.setProperty('--on-brand', readable(map.look.color));
  root.setProperty('--font', FONTS[map.look.font]);
  document.querySelector('meta[name=description]').content = map.tagline || `${map.name}, a map of ${map.words.places}.`;
  if (map.look.logo) document.querySelector('link[rel=icon]').href = map.look.logo;
  $('notice').hidden = !map.notice;
  $('notice').textContent = map.notice;
}

// ---------- small helpers ----------

const count = (n) => `${n} ${n === 1 ? map.words.place : map.words.places}`;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const categoryOf = (place) => map.categories.find((c) => c.id === place.category);
const placeById = (id) => map.places.find((place) => place.id === id);
const savedIds = () => store.get('saved', []);
const colours = (category) => `--c:${category.color};--on-c:${readable(category.color)}`;
const badge = (category) => `<span class="badge" style="${colours(category)}">${icon(category.icon)}</span>`;
const centre = () => (filters.area ? middleOf(filters.area) : middleOf({ box: boxAround(map.places) }));
const button = (action, label, { value = '', pressed, name = '', cls = 'pill', disabled } = {}) => `<button class="${cls}" data-do="${action}" data-value="${escape(value)}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}${name ? ` aria-label="${escape(name)}"` : ''}${disabled ? ' disabled' : ''}>${label}</button>`;

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4000);
}

// ---------- the pages in the panel ----------

const activeFilters = () => filters.tags.length + Boolean(filters.day) + filters.saved + Boolean(filters.guide);
const anyFilter = () => activeFilters() + filters.categories.length + Boolean(filters.query);

function search(changes = {}) {
  const f = { ...filters, ...changes };
  const lists = [f.saved && savedIds(), f.guide && map.guides.find((g) => g.id === f.guide)?.places].filter(Boolean);
  const only = lists.length ? lists.reduce((a, b) => a.filter((id) => b.includes(id))) : null;
  // Saved places and those of a guide are shown wherever they are.
  return findPlaces(map, { ...f, only, area: only ? null : f.area }, here ?? null);
}

function placeRow(place) {
  const category = categoryOf(place);
  const now = map.features.hours && place.hours && openNow(place.hours, map);
  return `<a class="row" href="#/place/${encodeURIComponent(place.id)}">${badge(category)}<span class="grow"><strong>${escape(place.name)}</strong>
    <small>${escape([category.name, place.town].filter(Boolean).join(', '))}</small>
    ${now ? `<small class="${now.open ? 'open' : ''}">${escape(now.text)}</small>` : ''}</span>
    ${here ? `<small>${distanceText(distance(here, place))}</small>` : ''}</a>`;
}

const pages = {
  list() {
    const what = filters.guide ? map.guides.find((g) => g.id === filters.guide).title : filters.saved ? 'Saved' : filters.area?.name;
    return `${filterPanel()}
      <div class="between"><h1>${count(results.length)}${what ? ` <span class="dim">${filters.area && what === filters.area.name ? 'in ' : ''}${escape(what)}</span>` : ''}</h1>${anyFilter() ? button('clear', 'Clear filters', { cls: 'link' }) : ''}</div>
      ${results.length ? `<div class="rows">${results.map(placeRow).join('')}</div>` : `<div class="empty"><p>${anyFilter() ? 'Nothing matches. Try fewer filters or another word.' : `There are no ${escape(map.words.places)} here yet.`}</p></div>`}
      ${canSuggest() ? `<p class="center"><a class="link" href="#/suggest">Suggest a ${escape(map.words.place)}</a></p>` : ''}`;
  },

  place(id) {
    const place = placeById(id);
    if (!place) return missing();
    const category = categoryOf(place);
    const now = map.features.hours && place.hours && openNow(place.hours, map);
    const saved = savedIds().includes(place.id);
    const guides = map.features.guides ? map.guides.filter((g) => g.places.includes(place.id)) : [];
    const directions = `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}`;
    return `${back('#/', `All ${map.words.places}`)}
      <article>
        <div class="title">${badge(category)}<div class="grow"><h1>${escape(place.name)}</h1><p class="dim">${escape([category.name, here && `${distanceText(distance(here, place))} away`].filter(Boolean).join(', '))}</p>
        ${now ? `<p class="${now.open ? 'open' : 'dim'}">${escape(now.text)}</p>` : ''}</div></div>
        <div class="actions"><a class="button" href="${directions}" target="_blank" rel="noopener">${icon('navigation')}Directions</a>
        ${map.features.saved ? button('save', `${icon('heart')}${saved ? 'Saved' : 'Save'}`, { value: place.id, pressed: saved, cls: 'button quiet heart' }) : ''}
        ${button('share', icon('share-2'), { name: 'Share', cls: 'button quiet' })}</div>
        ${place.photo ? `<img class="photo" src="${escape(place.photo)}" alt="Photo of ${escape(place.name)}" loading="lazy">` : ''}
        ${formatText(place.about)}
        ${map.features.tags && place.tags.length ? `<div class="pills">${place.tags.map((tag) => button('find-tag', escape(tag), { value: tag })).join('')}</div>` : ''}
        ${map.features.hours && place.hours ? `<h2>Hours</h2><dl>${hoursLines(place.hours).map(([days, times]) => `<dt>${days}</dt><dd>${escape(times)}</dd>`).join('')}</dl>` : ''}
        ${place.address || place.town || place.phone || place.website ? `<h2>Visit</h2>` : ''}
        ${place.address || place.town ? `<p>${escape([place.address, place.town].filter(Boolean).join(', '))}</p>` : ''}
        ${place.phone ? `<p><a href="tel:${escape(place.phone.replace(/[^\d+]/g, ''))}">${escape(place.phone)}</a></p>` : ''}
        ${place.website ? `<p><a href="${escape(place.website)}" target="_blank" rel="noopener">Website</a></p>` : ''}
        ${guides.length ? `<h2>In these guides</h2><ul>${guides.map((g) => `<li><a href="#/guide/${encodeURIComponent(g.id)}">${escape(g.title)}</a></li>`).join('')}</ul>` : ''}
        ${canSuggest() ? `<p><a class="link" href="${escape(suggestionLink(`Correction: ${place.name}`, `What is wrong or missing?\n\n\n${capital(map.words.place)}: ${place.name} (${place.id})`))}" target="_blank" rel="noopener">Something wrong here?</a></p>` : ''}
      </article>`;
  },

  guides() {
    if (!map.features.guides) return missing();
    return `<h1>Guides</h1>${map.guides.length ? `<div class="cards">${map.guides.map((g) => `<a class="card" href="#/guide/${encodeURIComponent(g.id)}">${g.photo ? `<img src="${escape(g.photo)}" alt="" loading="lazy">` : ''}<h2>${escape(g.title)}</h2><p>${escape(g.summary)}</p>${g.places.length ? `<small class="dim">${count(g.places.length)}</small>` : ''}</a>`).join('')}</div>` : '<p class="empty">There are no guides yet.</p>'}`;
  },

  guide(id) {
    const guide = map.features.guides && map.guides.find((g) => g.id === id);
    if (!guide) return missing();
    return `${back('#/guides', 'All guides')}<article>${guide.photo ? `<img class="photo" src="${escape(guide.photo)}" alt="">` : ''}<h1>${escape(guide.title)}</h1>${guide.summary ? `<p class="lead">${escape(guide.summary)}</p>` : ''}${formatText(guide.text)}</article>
      ${guide.places.length ? `<div class="rows">${guide.places.map(placeById).map(placeRow).join('')}</div><p class="center">${button('show-guide', 'Show these on the map', { value: guide.id, cls: 'button' })}</p>` : ''}`;
  },

  about() {
    return `<article><h1>About ${escape(map.name)}</h1>${map.tagline ? `<p class="lead">${escape(map.tagline)}</p>` : ''}${formatText(map.about)}
      ${map.contact ? `<p><a href="mailto:${escape(map.contact)}">${escape(map.contact)}</a></p>` : ''}
      <p class="dim small">Places you save stay in this browser. Your location is only used to sort the list and is never sent to ${escape(map.name)}. The street map is loaded from ${escape(new URL(map.streets.light).hostname)}, and the links for directions open Google Maps.</p>
      <p class="dim small">Made with <a href="https://github.com/charlfourie/fieldguide" target="_blank" rel="noopener">Field Guide</a>.</p></article>`;
  },

  suggest() {
    if (!canSuggest()) return missing();
    return `${back('#/', `All ${map.words.places}`)}<h1>Suggest a ${escape(map.words.place)}</h1>
      <form id="suggest"><label>Name<input name="name" maxlength="120" required></label>
      <label>What kind is it?<select name="category">${map.categories.map((c) => `<option>${escape(c.name)}</option>`).join('')}</select></label>
      <label>Where is it?<input name="where" maxlength="300" placeholder="Street and town" required></label>
      <label>Anything else?<textarea name="more" maxlength="1000" rows="4"></textarea></label>
      <button class="button">Continue</button>
      <p class="dim small">This opens ${map.suggestions.github ? 'a form on GitHub, which needs an account and is public' : 'an email that you can send'}. Every suggestion is looked at before it goes on the map.</p></form>`;
  },
};

const back = (href, label) => `<a class="link back" href="${href}">${icon('chevron-left')}${escape(label)}</a>`;
const missing = () => `${back('#/', 'Back to the map')}<p class="empty">That page is not here. It may have been removed.</p>`;

function filterPanel() {
  if (!showFilters) return '';
  const without = search({ tags: [], day: '' });
  const tags = [...new Set(map.places.flatMap((p) => p.tags))].sort((a, b) => a.localeCompare(b));
  const hoursKnown = map.features.hours && map.places.some((p) => p.hours);
  return `<div class="filters">
    ${hoursKnown ? `<h2>Open on</h2><div class="pills">${comingDays(map.timezone).map((day) => button('day', day.label, { value: day.key, pressed: filters.day === day.key, disabled: filters.day !== day.key && !without.some((p) => isOpenOn(p.hours, day.key)) })).join('')}</div>` : ''}
    ${map.features.tags && tags.length ? `<h2>Has</h2><div class="pills">${tags.map((tag) => button('tag', escape(tag), { value: tag, pressed: filters.tags.includes(tag), disabled: !filters.tags.includes(tag) && !results.some((p) => p.tags.includes(tag)) })).join('')}</div>` : ''}
    ${map.features.saved ? `<div class="pills">${button('only-saved', `${icon('heart')}Saved only`, { pressed: filters.saved })}</div>` : ''}
    ${button('filters', `Show ${count(results.length)}`, { cls: 'button' })}</div>`;
}

// ---------- suggestions ----------
// The basic version has no server, so a suggestion becomes an email or a GitHub issue for the owner of the map.

const canSuggest = () => map.features.suggestions && Boolean(map.suggestions.github || map.contact);
function suggestionLink(title, body) {
  const q = (fields) => Object.entries(fields).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return map.suggestions.github ? `https://github.com/${map.suggestions.github}/issues/new?${q({ title, body })}` : `mailto:${map.contact}?${q({ subject: title, body })}`;
}

// ---------- drawing ----------

function route() {
  const [, page = '', id = ''] = location.hash.split('/');
  let name = id;
  try { name = decodeURIComponent(id); } catch {}
  return page && Object.hasOwn(pages, page) ? { page, id: name } : { page: 'list', id: '' };
}

function drawTop() {
  const { page } = route();
  const tab = (href, name, label, on) => `<a href="${href}"${on ? ' aria-current="page"' : ''}>${icon(name)}${label}</a>`;
  $('top').innerHTML = `<div class="brand">${map.look.logo ? `<img src="${escape(map.look.logo)}" alt="">` : ''}<a href="#/">${escape(map.name)}</a>
    <nav aria-label="Pages">${tab('#/', 'map', 'Map', ['list', 'place', 'suggest'].includes(page))}${map.features.guides && map.guides.length ? tab('#/guides', 'book-open', 'Guides', page.startsWith('guide')) : ''}${tab('#/about', 'info', 'About', page === 'about')}</nav></div>
    ${page === 'list' ? `<div class="search">${icon('search')}<input id="query" type="search" value="${escape(filters.query)}" placeholder="Search ${escape(map.words.places)}" aria-label="Search ${escape(map.words.places)}" autocomplete="off">
    ${button('filters', `${icon('sliders-horizontal')}${activeFilters() ? `<b>${activeFilters()}</b>` : ''}`, { cls: 'plain', name: 'Filters', pressed: showFilters })}</div>
    <div class="chips">${map.areas.length > 1 ? `<select id="area" aria-label="Area"><option value="">Everywhere</option>${map.areas.map((a) => `<option value="${escape(a.id)}"${filters.area === a ? ' selected' : ''}>${escape(a.name)}</option>`).join('')}</select>` : ''}
    ${map.categories.length > 1 ? map.categories.map((c) => `<button class="chip" data-do="category" data-value="${escape(c.id)}" aria-pressed="${filters.categories.includes(c.id)}" style="${colours(c)}">${icon(c.icon)}${escape(c.plural)}</button>`).join('') : ''}</div>` : ''}`;
}

let drawn = '';
function draw() {
  results = search();
  const { page, id } = route();
  const chips = document.querySelector('.chips')?.scrollLeft ?? 0;
  const active = document.activeElement;
  const keep = active?.dataset?.do ? [active.dataset.do, active.dataset.value] : active?.id === 'area' ? ['area'] : null;
  const typing = active?.id === 'query' && page === 'list';
  if (!typing) drawTop();
  if (document.querySelector('.chips')) document.querySelector('.chips').scrollLeft = chips;
  $('content').innerHTML = pages[page](id);
  if (keep) (keep[0] === 'area' ? $('area') : [...document.querySelectorAll('[data-do]')].find((el) => el.dataset.do === keep[0] && el.dataset.value === keep[1]))?.focus({ preventScroll: true });

  const place = page === 'place' ? placeById(id) : null;
  const guide = page === 'guide' ? map.guides.find((g) => g.id === id) : null;
  document.title = [place?.name ?? guide?.title ?? { guides: 'Guides', about: 'About', suggest: `Suggest a ${map.words.place}` }[page], map.name].filter(Boolean).join(' | ');
  if (drawn !== location.hash) $('content').scrollTop = 0;
  drawn = location.hash;
  const shown = guide ? guide.places.map(placeById) : place && !results.some((p) => p.id === place.id) ? [...results, place] : results;
  streets?.show(shown, place?.id ?? null);
}

function goToPage() {
  const { page, id } = route();
  const arrived = drawn !== location.hash; // A click on a link moves the keyboard to the new page.
  if (page !== 'list') showFilters = false;
  draw();
  if (page === 'place' && placeById(id)) {
    if ($('panel').dataset.size === 'low') size('half');
    streets?.goTo(placeById(id));
  } else if (page === 'guide' && map.guides.find((g) => g.id === id)?.places.length) streets?.fit(boxAround(map.guides.find((g) => g.id === id).places.map(placeById)));
  if (arrived) $('content').focus({ preventScroll: true });
}

function goToArea() {
  streets?.fit(filters.area?.box ?? boxAround(map.places));
}

// After a filter changes, make sure that something that matches can be seen.
function reveal() {
  if (results.length && anyFilter() && !results.some((place) => streets?.sees(place))) streets?.fit(boxAround(results));
}

// ---------- what the buttons do ----------

const toggle = (list, value) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
const actions = {
  filters() { showFilters = !showFilters; if (showFilters) size('full'); else size('half'); draw(); $('content').scrollTop = 0; },
  clear() { Object.assign(filters, { categories: [], tags: [], day: '', query: '', saved: false, guide: null }); if ($('query')) $('query').value = ''; draw(); },
  category(id) { filters.categories = toggle(filters.categories, id); draw(); reveal(); },
  tag(tag) { filters.tags = toggle(filters.tags, tag); draw(); },
  day(day) { filters.day = filters.day === day ? '' : day; draw(); },
  'only-saved'() { filters.saved = !filters.saved; draw(); },
  'find-tag'(tag) { actions.clear(); filters.tags = [tag]; location.hash = '#/'; draw(); reveal(); },
  'show-guide'(id) { actions.clear(); filters.guide = id; location.hash = '#/'; size('half'); draw(); reveal(); },
  save(id) { store.set('saved', toggle(savedIds(), id)); draw(); },
  async share() {
    const link = { title: document.title, url: location.href };
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share(link);
      await navigator.clipboard.writeText(link.url);
      toast('Link copied');
    } catch (error) { if (error.name !== 'AbortError') toast(link.url); }
    return undefined;
  },
};

function size(name) { // Only matters on a phone, where the panel covers part of the map.
  $('panel').dataset.size = name;
  $('grip').setAttribute('aria-label', { low: 'Show the list', half: 'Show more of the list', full: 'Show the map' }[name]);
}

function locate() {
  if (!navigator.geolocation) return toast('This browser can’t tell where you are.');
  toast('Finding you…');
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    here = { lat: coords.latitude, lng: coords.longitude };
    toast('');
    const area = map.areas.find((a) => inArea(a, here));
    if (filters.area && area) filters.area = area;
    streets?.showVisitor(here);
    draw();
    const nearest = [...map.places].sort((a, b) => distance(here, a) - distance(here, b))[0];
    if (nearest && distance(here, nearest) > 50) toast(`The nearest ${map.words.place} is ${distanceText(distance(here, nearest))} away.`);
    else streets?.goTo(here, 14);
  }, (error) => toast(error.code === 1 ? 'Location is turned off for this page. You can allow it in your browser’s settings.' : 'Your location could not be found.'), { timeout: 15000, maximumAge: 60000 });
  return undefined;
}

function listen() {
  document.addEventListener('click', (event) => {
    const el = event.target.closest('[data-do]');
    if (el) actions[el.dataset.do]?.(el.dataset.value);
  });
  document.addEventListener('input', (event) => {
    if (event.target.id === 'query') { filters.query = event.target.value; draw(); }
  });
  document.addEventListener('change', (event) => {
    if (event.target.id === 'query') reveal();
    if (event.target.id !== 'area') return;
    filters.area = map.areas.find((a) => a.id === event.target.value) ?? null;
    store.set('area', filters.area?.id ?? '');
    draw();
    goToArea();
  });
  document.addEventListener('submit', (event) => {
    event.preventDefault();
    if (event.target.id !== 'suggest') return;
    const { name, category, where, more } = Object.fromEntries(new FormData(event.target));
    window.open(suggestionLink(`New ${map.words.place}: ${name}`, `Name: ${name}\nKind: ${category}\nWhere: ${where}\n\n${more}`), '_blank', 'noopener');
  });
  $('grip').addEventListener('click', () => size({ low: 'half', half: 'full', full: 'low' }[$('panel').dataset.size]));
  $('locate').addEventListener('click', locate);
  addEventListener('hashchange', goToPage);
  setInterval(() => { if (!document.hidden && map.features.hours && !document.activeElement?.closest('form, .filters')) draw(); }, 60_000); // Keeps "Open now" right.
}

async function start() {
  try {
    const { map: loaded, problems } = readMap(await loadMapFile());
    map = loaded;
    if (problems.length) console.warn(`Field Guide found problems in the map file:\n- ${problems.join('\n- ')}`);
  } catch (error) {
    console.error(error);
    $('content').innerHTML = `<div class="empty"><h1>The map could not load</h1><p>${escape(error instanceof SyntaxError ? 'The map file has a mistake in it. Open it on the setup page to check it.' : error.message)}</p><p><a href="setup.html">Go to the setup page</a></p></div>`;
    return;
  }
  store = memory(isPreview ? 'preview' : map.name);
  filters.area = map.areas.find((a) => a.id === store.get('area', '')) ?? (map.areas.length === 1 ? map.areas[0] : null);
  applyLook();
  $('locate').innerHTML = icon('locate-fixed');
  listen();
  size('half');
  draw();
  try {
    streets = await createMap($('map'), map, { box: filters.area?.box ?? boxAround(map.places), colours, onOpen: (id) => { location.hash = `#/place/${encodeURIComponent(id)}`; }, onProblem: toast });
  } catch (error) {
    console.error(error);
    document.body.classList.add('no-map');
    toast('The street map can’t be shown on this device. The list still works.');
  }
  drawn = null;
  goToPage();
}

start();
