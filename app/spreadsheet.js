// Turns a spreadsheet, saved as CSV, into places and back.
import { DAYS, parseDay, dayText } from './hours.js';
import { isPoint, slug } from './mapfile.js';

// The names people use for each column. The first is the one in the file you can download.
const COLUMNS = {
  name: ['name', 'title', 'place'],
  category: ['category', 'type', 'kind'],
  lat: ['latitude', 'lat', 'y'],
  lng: ['longitude', 'lng', 'lon', 'long', 'x'],
  position: ['position', 'coordinates', 'latlng', 'lat lng', 'location'],
  address: ['address', 'street address', 'street'],
  town: ['town', 'suburb', 'city', 'area'],
  phone: ['phone', 'telephone', 'tel', 'phone number'],
  website: ['website', 'url', 'web', 'link'],
  about: ['about', 'description', 'notes'],
  tags: ['tags', 'labels'],
  photo: ['photo', 'image', 'picture'],
  ...Object.fromEntries(DAYS.map((day, i) => [day, [['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'][i], day]])),
};

export function parseCsv(text) {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0];
  const separator = [',', ';', '\t'].map((s) => [s, firstLine.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && source[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((cells) => cells.some((value) => value.trim()));
}

const decimal = (value) => (value.trim() ? Number(value.trim().replace(/^(-?\d+),(\d+)$/, '$1.$2')) : NaN);

// Returns { places, categories, problems }. categories are the names in the file that the map doesn't have yet.
export function placesFromCsv(text, categories) {
  const [header = [], ...rows] = parseCsv(text);
  const names = header.map((cell) => cell.trim().toLowerCase().replace(/[_-]+/g, ' '));
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([field, options]) => [field, names.findIndex((name) => options.includes(name))]));
  const problems = [];
  if (at.name < 0) problems.push('The first row needs a column called "name".');
  if (at.position < 0 && (at.lat < 0 || at.lng < 0)) problems.push('The first row needs columns called "latitude" and "longitude".');
  if (problems.length) return { places: [], categories: [], problems };

  const places = [];
  const fresh = [];
  rows.forEach((cells, index) => {
    const get = (field) => (at[field] < 0 ? '' : (cells[at[field]] ?? '').trim());
    const line = `Row ${index + 2}`;
    const name = get('name');
    let [lat, lng] = [decimal(get('lat')), decimal(get('lng'))];
    if (at.lat < 0 || at.lng < 0) [lat, lng] = get('position').split(/[,;\s]+/).map(Number);
    if (!name) return problems.push(`${line} has no name, so it was skipped.`);
    if (!isPoint(lat, lng)) return problems.push(`${line} (${name}) has no usable latitude and longitude, so it was skipped.`);

    const wanted = get('category');
    const known = [...categories, ...fresh].find((c) => c.id === slug(wanted) || [c.name, c.plural].some((n) => slug(n) === slug(wanted)));
    if (wanted && slug(wanted) && !known) fresh.push({ id: slug(wanted), name: wanted, plural: wanted });

    const hours = {};
    for (const day of DAYS) {
      const spans = parseDay(get(day));
      if (spans) hours[day] = spans;
      else if (get(day)) problems.push(`${line} (${name}): "${get(day)}" could not be read as opening hours. Write 09:00-17:00 or closed.`);
    }
    const place = { name, category: known?.id ?? slug(wanted), lat, lng };
    for (const field of ['address', 'town', 'phone', 'about', 'photo']) if (get(field)) place[field] = get(field);
    if (get('website')) place.website = /^https?:\/\//i.test(get('website')) ? get('website') : `https://${get('website')}`;
    const tags = get('tags').split(/[;,|]/).map((tag) => tag.trim()).filter(Boolean);
    if (tags.length) place.tags = tags;
    if (Object.keys(hours).length) place.hours = hours;
    places.push(place);
    return undefined;
  });
  return { places, categories: fresh, problems };
}

export function placesToCsv(places, categories) {
  const fields = Object.keys(COLUMNS).filter((field) => field !== 'position');
  const value = (place, field) => (DAYS.includes(field) ? dayText(place.hours?.[field]) : field === 'tags' ? (place.tags ?? []).join('; ')
    : field === 'category' ? categories.find((c) => c.id === place.category)?.name ?? place.category : place[field] ?? '');
  // A cell that starts like a formula gets a quote in front, so that a spreadsheet shows it as text. Numbers stay numbers.
  const cell = (v) => {
    const safe = typeof v === 'string' && /^[=+@-]/.test(v) && !/^[+-]?[\d\s()]+$/.test(v) ? `'${v}` : String(v);
    return /[",;\n\r\t]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [fields.map((field) => COLUMNS[field][0]), ...places.map((place) => fields.map((field) => value(place, field)))].map((r) => r.map(cell).join(',')).join('\r\n');
}
