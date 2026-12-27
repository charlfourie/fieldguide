// Reads a map file (map.json) and fills in whatever was left out, so that the rest of the code can rely on it.
// docs/map-file.md describes every field.
import { CATEGORY_ICONS } from './icons.js';
import { cleanHours } from './hours.js';

export const FONTS = {
  system: 'system-ui, sans-serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", Quicksand, Nunito, system-ui, sans-serif',
  serif: 'Charter, "Bitstream Charter", "Iowan Old Style", Georgia, serif',
  mono: 'ui-monospace, "Cascadia Code", Menlo, Consolas, monospace',
};
export const STREETS = {
  light: 'https://tiles.openfreemap.org/styles/bright',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};
// Where the setup page keeps its draft in the browser. All sites of one GitHub account share that storage, so the folder is part of the name.
export const DRAFT = `fieldguide.setup:${new URL('..', import.meta.url).pathname}`;
export const FEATURES = ['hours', 'tags', 'guides', 'saved', 'suggestions'];

const text = (value, fallback = '') => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : fallback);
const list = (value) => (Array.isArray(value) ? value.filter((item) => item != null) : []);
const colour = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(value) ? value : fallback);
const webAddress = (value) => (/^https?:\/\/[^\s]+$/i.test(text(value)) ? text(value) : '');
// Pictures can be a web address, a file next to the map file, or a small picture inside it.
const picture = (value) => (/^(https:\/\/|data:image\/(png|jpeg|webp|svg\+xml);base64,|(?![a-z][a-z0-9+.-]*:|\/\/)[^\s])/i.test(text(value)) ? text(value) : '');
export const slug = (name) => text(name).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60);

export function isTimezone(name) {
  try { return Boolean(name && new Intl.DateTimeFormat('en', { timeZone: name })); } catch { return false; }
}
export const isPoint = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 85 && Math.abs(lng) <= 180;
const number = (value) => (typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN);

function uniqueId(wanted, used) {
  const base = wanted || 'item';
  let id = base;
  for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
  used.add(id);
  return id;
}

// Returns { map, problems }. Problems are in plain words, for the person who makes the map.
export function readMap(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const problems = [];
  if (input !== raw) problems.push('This is not a Field Guide map file.');

  const timezone = isTimezone(input.timezone) ? input.timezone : 'UTC';
  if (input.timezone && timezone !== input.timezone) problems.push(`The time zone "${input.timezone}" is not known, so UTC is used.`);

  const usedCategories = new Set();
  const categories = list(input.categories).filter((c) => text(c.name)).map((c) => ({
    id: uniqueId(slug(c.id) || slug(c.name), usedCategories),
    name: text(c.name),
    plural: text(c.plural) || text(c.name),
    icon: Object.hasOwn(CATEGORY_ICONS, c.icon) ? c.icon : 'map-pin',
    color: colour(c.color, '#5b35c9'),
  }));
  if (!categories.length) categories.push({ id: 'place', name: 'Place', plural: 'Places', icon: 'map-pin', color: '#5b35c9' });

  const usedAreas = new Set();
  const areas = [];
  for (const area of list(input.areas)) {
    const box = list(area.box).map(number);
    const [west, south, east, north] = box;
    if (box.length !== 4 || !isPoint(south, west) || !isPoint(north, east) || west >= east || south >= north) {
      problems.push(`The area "${text(area.name, 'without a name')}" has no usable edges, so it is left out.`);
      continue;
    }
    areas.push({ id: uniqueId(slug(area.id) || slug(area.name), usedAreas), name: text(area.name, 'Area'), box });
  }

  const usedPlaces = new Set();
  const places = [];
  for (const place of list(input.places)) {
    const name = text(place.name);
    const lat = number(place.lat);
    const lng = number(place.lng);
    if (!name || !isPoint(lat, lng)) {
      problems.push(`${name ? `"${name}"` : 'A place without a name'} is left out, because it needs a name and a position.`);
      continue;
    }
    const category = categories.find((c) => c.id === slug(place.category));
    if (!category) problems.push(`"${name}" has the category "${text(place.category)}", which is not in the list. It is shown as ${categories[0].name}.`);
    places.push({
      id: uniqueId(slug(place.id) || slug(name), usedPlaces),
      name, lat, lng,
      category: (category ?? categories[0]).id,
      address: text(place.address), town: text(place.town), phone: text(place.phone),
      website: webAddress(place.website), about: text(place.about), photo: picture(place.photo),
      tags: [...new Set(list(place.tags).map((tag) => text(tag)).filter(Boolean))],
      hours: cleanHours(place.hours),
    });
  }

  const usedGuides = new Set();
  const guides = list(input.guides).filter((g) => text(g.title)).map((g) => ({
    id: uniqueId(slug(g.id) || slug(g.title), usedGuides),
    title: text(g.title), summary: text(g.summary), text: text(g.text), photo: picture(g.photo),
    places: list(g.places).map((id) => text(id)).filter((id) => {
      if (usedPlaces.has(id)) return true;
      problems.push(`The guide "${text(g.title)}" mentions "${id}", which is not one of the places.`);
      return false;
    }),
  }));

  const map = {
    name: text(input.name) || 'My map',
    tagline: text(input.tagline),
    notice: text(input.notice),
    about: text(input.about),
    contact: /^\S+@\S+\.\S+$/.test(text(input.contact)) ? text(input.contact) : '',
    words: { place: text(input.words?.place) || 'place', places: text(input.words?.places) || 'places' },
    look: { color: colour(input.look?.color, '#1f5c4d'), font: Object.hasOwn(FONTS, input.look?.font) ? input.look.font : 'system', logo: picture(input.look?.logo) },
    timezone,
    holidays: list(input.holidays).map((day) => text(day)).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)),
    streets: { light: webAddress(input.streets?.light) || STREETS.light, dark: webAddress(input.streets?.dark) || webAddress(input.streets?.light) || STREETS.dark },
    suggestions: { github: /^[\w.-]+\/[\w.-]+$/.test(text(input.suggestions?.github)) ? text(input.suggestions.github) : '' },
    features: Object.fromEntries(FEATURES.map((name) => [name, input.features?.[name] !== false])),
    categories, areas, places, guides,
  };
  return { map, problems };
}
