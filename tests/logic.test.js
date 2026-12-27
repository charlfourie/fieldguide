import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { openNow, comingDays, hoursLines, parseDay, dayText, cleanHours } from '../app/hours.js';
import { readMap } from '../app/mapfile.js';
import { findPlaces, distance, groupPins } from '../app/search.js';
import { parseCsv, placesFromCsv, placesToCsv } from '../app/spreadsheet.js';
import { formatText } from '../app/html.js';
import { publish, repoName, repoOfSite, tokenPage, fingerprint } from '../app/publish.js';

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

test('publishing: names of repositories and the token page', () => {
  for (const text of ['ann/my-map', ' https://github.com/ann/my-map.git ', 'github.com/ann/my-map/tree/main']) assert.equal(repoName(text), 'ann/my-map');
  for (const text of ['', 'my-map', 'ann/', 'ann/..', 'https://example.com/ann/my-map', 'ann/my map']) assert.equal(repoName(text), null);
  assert.equal(repoOfSite('https://ann.github.io/my-map/setup.html'), 'ann/my-map');
  assert.equal(repoOfSite('https://ann.github.io/setup.html'), 'ann/ann.github.io');
  assert.equal(repoOfSite('https://maps.example.com/setup.html'), null);
  const page = new URL(tokenPage('ann/my-map'));
  assert.equal(page.searchParams.get('target_name'), 'ann');
  assert.equal(page.searchParams.get('contents'), 'write');
  assert.equal(new URL(tokenPage(null)).searchParams.has('target_name'), false);
});

test('publishing: saves the map, but not over a map it does not know', async (t) => {
  const bytes = (text) => new TextEncoder().encode(text);
  assert.equal(await fingerprint(bytes('hello\n')), 'ce013625030ba8dba906f756967f9e9ca394464a'); // As git hash-object gives it.
  const site = { text: 'old', refuse: 0, saves: [] };
  t.mock.method(globalThis, 'fetch', async (address, { method = 'GET', headers, body }) => {
    assert.ok(address.startsWith('https://api.github.com/repos/ann/my-map'));
    assert.equal(headers.authorization, 'Bearer github_pat_1');
    if (method === 'PUT') {
      if (site.refuse) return new Response('{}', { status: site.refuse });
      const save = JSON.parse(body);
      site.saves.push(save);
      site.text = Buffer.from(save.content, 'base64').toString();
      return new Response('{}');
    }
    if (address.includes('/contents/')) return site.text === null ? new Response('{}', { status: 404 }) : new Response(site.text);
    return Response.json({ full_name: 'ann/my-map', default_branch: 'main' });
  });
  const send = (text, base) => publish({ repo: 'ann/my-map', token: 'github_pat_1', text, base });
  const old = await fingerprint(bytes('old'));

  assert.deepEqual(await send('new', null), { result: 'changed', sha: old, text: 'old' });
  assert.equal(site.saves.length, 0);
  const saved = await send('Café 🍰', old);
  assert.equal(saved.result, 'published');
  assert.equal(site.text, 'Café 🍰');
  assert.equal(site.saves[0].sha, old);
  assert.equal(site.saves[0].branch, 'main');
  assert.equal((await send('Café 🍰', null)).result, 'same');
  site.text = null; // No map file yet.
  assert.equal((await send('first', null)).result, 'published');
  site.refuse = 403;
  await assert.rejects(send('next', await fingerprint(bytes('first'))), /may not change the repository/);
  await assert.rejects(publish({ repo: 'ann/my-map', token: 'two words', text: '', base: null }), /does not look like/);
});
