import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { openNow, comingDays, hoursLines, parseDay, dayText, cleanHours } from '../app/hours.js';
import { readMap } from '../app/mapfile.js';
import { findPlaces, distance, groupPins } from '../app/search.js';
import { parseCsv, placesFromCsv, placesToCsv } from '../app/spreadsheet.js';
import { formatText } from '../app/html.js';

const read = (file) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
const lisbon = { timezone: 'Europe/Lisbon' };
const at = (text) => new Date(text);
const all = (spans) => Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [day, spans]));

test('open now: several spans, past midnight and always open', () => {
  const lunch = all([['10:00', '13:00'], ['14:00', '17:30']]);
  assert.equal(openNow(lunch, lisbon, at('2027-01-13T12:00Z')).text, 'Open now, closes at 13:00');
  assert.equal(openNow(lunch, lisbon, at('2027-01-13T13:30Z')).text, 'Closed now, opens at 14:00');
  assert.equal(openNow(lunch, lisbon, at('2027-01-13T18:00Z')).text, 'Closed now, opens tomorrow at 10:00');
  const night = { ...all([]), fri: [['19:00', '02:00']] };
  assert.equal(openNow(night, lisbon, at('2027-01-16T01:00Z')).text, 'Open now, closes at 02:00'); // Saturday, after midnight.
  assert.equal(openNow(night, lisbon, at('2027-01-16T02:00Z')).open, false);
  assert.equal(openNow(night, lisbon, at('2027-01-16T12:00Z')).text, 'Closed now, opens Friday at 19:00');
  assert.equal(openNow(all([['19:00', '00:00']]), lisbon, at('2027-01-13T20:00Z')).text, 'Open now, closes at midnight');
  assert.deepEqual(openNow(all([['00:00', '24:00']]), lisbon, at('2027-01-13T04:00Z')), { open: true, text: 'Always open' });
});

test('open now: time zones, holidays and unknown days', () => {
  const day = all([['09:00', '17:00']]);
  const when = at('2027-07-14T23:30Z');
  assert.equal(openNow(day, { timezone: 'Asia/Tokyo' }, when).text, 'Closed now, opens at 09:00'); // 08:30 on Thursday there.
  assert.equal(openNow(day, { timezone: 'Australia/Sydney' }, when).open, true);
  assert.equal(openNow(day, { ...lisbon, holidays: ['2027-01-01'] }, at('2027-01-01T12:00Z')).open, null);
  assert.equal(openNow({ mon: [['09:00', '17:00']] }, lisbon, at('2027-01-13T12:00Z')).open, null);
  assert.deepEqual(comingDays('Pacific/Auckland', at('2027-01-13T12:00Z')).slice(0, 2).map((d) => [d.date, d.key]), [['2027-01-14', 'thu'], ['2027-01-15', 'fri']]);
});

test('hours in words, and hours as people type them', () => {
  assert.deepEqual(hoursLines({ ...all([['09:00', '17:00']]), sat: [], sun: [] }), [['Mon to Fri', '09:00 to 17:00'], ['Sat to Sun', 'Closed']]);
  assert.deepEqual(parseDay('9:00-12:30, 14:00 to 17:00'), [['09:00', '12:30'], ['14:00', '17:00']]);
  assert.deepEqual(parseDay('Closed'), []);
  assert.equal(parseDay('from nine'), undefined);
  assert.equal(parseDay('25:00-26:00'), undefined);
  for (const text of ['closed', '24 hours', '18:00-02:00', '09:00-12:30, 14:00-17:00']) assert.equal(dayText(parseDay(text)), text);
  assert.equal(cleanHours({ mon: [['nine', 'five']] }), null);
});

test('the maps in this repository have no problems', () => {
  for (const file of ['map.json', ...readdirSync(new URL('../examples', import.meta.url)).filter((f) => f.endsWith('.json')).map((f) => `examples/${f}`)]) {
    const { map, problems } = readMap(read(file));
    assert.deepEqual(problems, [], file);
    assert.ok(map.places.length, file);
  }
});

test('a map file with mistakes still gives a map, and says what is wrong', () => {
  const { map, problems } = readMap({
    timezone: 'Nowhere', categories: [{ name: 'Café' }], look: { color: 'red;}', logo: 'javascript:alert(1)' },
    places: [{ name: 'Good', lat: '1.5', lng: 2, category: 'Café', website: 'javascript:alert(1)' }, { name: 'Good', lat: 1, lng: 2, category: 'bar' }, { name: 'Lost' }, { lat: 1, lng: 1 }],
    guides: [{ title: 'Walk', places: ['good', 'gone'] }], areas: [{ name: 'Backwards', box: [5, 5, 1, 1] }],
  });
  assert.deepEqual(map.places.map((p) => [p.id, p.category, p.website]), [['good', 'cafe', ''], ['good-2', 'cafe', '']]);
  assert.deepEqual(map.guides[0].places, ['good']);
  assert.equal(map.look.logo, '');
  assert.equal(map.look.color, '#1f5c4d');
  assert.equal(problems.length, 6);
  for (const nonsense of [null, [], 'text', 5, {}]) assert.equal(readMap(nonsense).map.places.length, 0);
  assert.equal(readMap(map).problems.length, 0); // What it gives can be read again.
});

test('finding places', () => {
  const { map } = readMap(read('examples/night-bites.json'));
  const find = (filters, from) => findPlaces(map, { categories: [], tags: [], day: '', query: '', only: null, area: null, ...filters }, from).map((p) => p.id);
  assert.equal(find({}).length, map.places.length);
  assert.deepEqual(find({ query: 'acucar' }), ['acucar-as-onze']); // Without the accents.
  assert.deepEqual(find({ query: 'fish joao' }), []);
  assert.ok(find({ tags: ['Vegetarian', 'Under €10'] }).every((id) => map.places.find((p) => p.id === id).tags.includes('Vegetarian')));
  assert.ok(!find({ day: 'mon' }).includes('brasa-tardia'));
  assert.equal(find({}, map.places[3])[0], map.places[3].id);
  assert.ok(find({ area: map.areas[2] }).length < map.places.length);
  assert.ok(Math.abs(distance({ lat: 51.5, lng: -0.12 }, { lat: 48.85, lng: 2.35 }) - 343) < 3);
});

test('pins that overlap are grouped, and none are lost', () => {
  const places = Array.from({ length: 3000 }, (_, i) => ({ id: String(i), lat: 38.7 + (i % 60) / 1000, lng: -9.2 + Math.floor(i / 60) / 1000 }));
  for (const zoom of [3, 11, 14, 17]) assert.equal(groupPins(places, zoom).flatMap((g) => g.places).length, 3000);
  assert.equal(groupPins(places, 3).length, 1);
  assert.equal(groupPins(places, 17).length, 3000);
});

test('spreadsheets: separators, quotes, new categories and rows that can’t be used', () => {
  assert.deepEqual(parseCsv('a;b\r\n"x;1";"say ""hi""\nthere"\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"\nthere']]);
  const { places, categories, problems } = placesFromCsv('\uFEFFName,Type,Lat,Lon,Tags,Monday,Website\nOne,Bakery,1.5,2.5,Bread; Cake,07:00-13:00,one.example\nTwo,bakery,,,,,\nThree,Mill,3,4,,sometimes,', [{ id: 'mill', name: 'Mill', plural: 'Mills' }]);
  assert.deepEqual(places[0], { name: 'One', category: 'bakery', lat: 1.5, lng: 2.5, website: 'https://one.example', tags: ['Bread', 'Cake'], hours: { mon: [['07:00', '13:00']] } });
  assert.deepEqual(places.map((p) => p.name), ['One', 'Three']);
  assert.deepEqual(categories.map((c) => c.id), ['bakery']);
  assert.equal(problems.length, 2);
  assert.equal(placesFromCsv('title\nOne', []).places.length, 0);
});

test('places survive a trip through a spreadsheet', () => {
  for (const file of ['map.json', 'examples/night-bites.json']) {
    const { map } = readMap(read(file));
    const back = placesFromCsv(placesToCsv(map.places, map.categories), map.categories);
    assert.deepEqual(back.problems, []);
    assert.deepEqual(readMap({ ...map, places: back.places }).map.places, map.places);
  }
});

test('text from a map file can’t add HTML', () => {
  assert.equal(formatText('<img src=x onerror=alert(1)>\n\n[x](javascript:alert)'), '<p>&#60;img src=x onerror=alert(1)&#62;</p><p>[x](javascript:alert)</p>');
  assert.equal(formatText('## Hi\n- a\n- **b**'), '<h2>Hi</h2><ul><li>a</li><li><strong>b</strong></li></ul>');
  assert.ok(!formatText('[a](https://x.example/"onclick="alert(1))').includes('"onclick'));
});
