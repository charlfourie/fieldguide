// Finding places: distance, filters and the grouping of pins that are close together. Nothing here touches the screen.
import { isOpenOn } from './hours.js';

const plain = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase();

export function distance(a, b) { // In kilometres, along the globe.
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export const distanceText = (km) => (km < 0.95 ? `${Math.max(50, Math.round(km * 20) * 50)} m` : km < 20 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);

export const inArea = (area, { lat, lng }) => !area || (lng >= area.box[0] && lng <= area.box[2] && lat >= area.box[1] && lat <= area.box[3]);
export const middleOf = ({ box: [west, south, east, north] }) => ({ lat: (south + north) / 2, lng: (west + east) / 2 });

// The box around everything, for a map without areas.
export function boxAround(places) {
  if (!places.length) return [-20, -35, 50, 60];
  const lats = places.map((p) => p.lat);
  const lngs = places.map((p) => p.lng);
  return [Math.min(...lngs) - 0.005, Math.min(...lats) - 0.005, Math.max(...lngs) + 0.005, Math.max(...lats) + 0.005];
}

// Every word has to be somewhere in the place's name, category, tags or address.
function matches(place, query, categories) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const about = plain([place.name, categories.find((c) => c.id === place.category)?.name, place.address, place.town, ...place.tags].join(' '));
  return words.every((word) => about.includes(word));
}

export function findPlaces(map, filters, from) {
  return map.places.filter((place) => inArea(filters.area, place)
    && (!filters.categories.length || filters.categories.includes(place.category))
    && filters.tags.every((tag) => place.tags.includes(tag))
    && (!filters.day || isOpenOn(place.hours, filters.day))
    && (!filters.only || filters.only.includes(place.id))
    && (!filters.query || matches(place, filters.query, map.categories)))
    .map((place) => ({ ...place, km: from ? distance(from, place) : null }))
    .sort((a, b) => (from ? a.km - b.km : 0) || a.name.localeCompare(b.name));
}

// Groups pins that would overlap at this zoom level. Each group has a middle and the places in it.
export function groupPins(places, zoom, size = 48) {
  const scale = 512 * 2 ** zoom;
  const spot = ({ lat, lng }) => ({ x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)) * scale });
  const grid = new Map(); // Groups by square, so that each place only looks at the groups around it.
  const groups = [];
  for (const place of places) {
    const at = spot(place);
    const column = Math.floor(at.x / size);
    const row = Math.floor(at.y / size);
    let near;
    for (let c = column - 1; c <= column + 1 && !near; c++) {
      for (let r = row - 1; r <= row + 1 && !near; r++) near = grid.get(`${c},${r}`)?.find((g) => Math.hypot(g.at.x - at.x, g.at.y - at.y) < size);
    }
    if (near) { near.places.push(place); continue; }
    const group = { at, places: [place] };
    groups.push(group);
    const key = `${column},${row}`;
    if (grid.has(key)) grid.get(key).push(group); else grid.set(key, [group]);
  }
  return groups.map(({ places: members }) => ({
    places: members,
    lat: members.reduce((sum, p) => sum + p.lat, 0) / members.length,
    lng: members.reduce((sum, p) => sum + p.lng, 0) / members.length,
  }));
}
