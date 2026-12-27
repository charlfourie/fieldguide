// The map on the screen: the streets, and a pin for each place. Uses MapLibre.
import { Map as StreetMap, Marker, NavigationControl, AttributionControl, setWorkerUrl } from './vendor/maplibre-gl.mjs';
import { icon } from './icons.js';
import { groupPins } from './search.js';

setWorkerUrl(new URL('./vendor/maplibre-gl-worker.mjs', import.meta.url).href);

const darkMode = matchMedia('(prefers-color-scheme: dark)');
const stillness = matchMedia('(prefers-reduced-motion: reduce)');
const wide = matchMedia('(min-width: 800px)');
const bounds = ([west, south, east, north]) => [[west, south], [east, north]];

export async function createMap(container, map, { box, colours, onOpen, onProblem }) {
  const style = () => (darkMode.matches ? map.streets.dark : map.streets.light);
  const view = new StreetMap({
    container, style: style(), bounds: bounds(box), fitBoundsOptions: { padding: padding() },
    attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false,
  });
  view.touchZoomRotate.disableRotation();
  view.addControl(new AttributionControl({ compact: false }), 'bottom-right');
  view.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
  darkMode.addEventListener('change', () => view.setStyle(style()));

  let told = false;
  view.on('error', ({ error }) => {
    console.error(error);
    if (!told) onProblem('Some of the street map could not load. The places are still here.');
    told = true;
  });

  // Leaves room for the panel, which is on the left on a laptop and at the bottom on a phone.
  function padding() {
    const edge = 50;
    if (wide.matches) return { top: edge, right: edge, bottom: edge, left: edge + 420 };
    return { top: edge, right: edge, left: edge, bottom: Math.min(document.getElementById('panel').offsetHeight + edge, container.clientHeight - 2 * edge) };
  }
  const motion = () => ({ duration: stillness.matches ? 0 : 600 });

  let places = [];
  let chosen = null;
  let markers = new Map();
  let visitor = null;

  function pin(place) {
    const category = map.categories.find((c) => c.id === place.category);
    const el = document.createElement('button');
    el.className = `pin${place.id === chosen ? ' chosen' : ''}`;
    el.style.cssText = colours(category);
    el.innerHTML = `<span>${icon(category.icon)}</span>`; // The map moves the button, so the drop shape is turned inside it.
    el.setAttribute('aria-label', `${place.name}, ${category.name}`);
    el.title = place.name;
    el.addEventListener('click', (event) => { event.stopPropagation(); onOpen(place.id); });
    return new Marker({ element: el, anchor: 'bottom' });
  }
  function group(members) {
    const el = document.createElement('button');
    el.className = 'group';
    el.textContent = members.length;
    el.setAttribute('aria-label', `${members.length} ${map.words.places}. Zoom in`);
    el.addEventListener('click', (event) => {
      event.stopPropagation();
      const lats = members.map((p) => p.lat);
      const lngs = members.map((p) => p.lng);
      view.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: padding(), maxZoom: 18, ...motion() });
    });
    return new Marker({ element: el });
  }

  // Draws only the pins in view, and leaves those that didn't change alone.
  function place() {
    const zoom = Math.floor(view.getZoom() * 2) / 2;
    const seen = view.getBounds();
    const [w, s, e, n] = [seen.getWest(), seen.getSouth(), seen.getEast(), seen.getNorth()];
    const [x, y] = [(e - w) * 0.2, (n - s) * 0.2];
    const single = places.find((p) => p.id === chosen);
    const others = places.filter((p) => p !== single);
    const groups = zoom >= 17 ? others.map((p) => ({ places: [p], lat: p.lat, lng: p.lng })) : groupPins(others, zoom);
    if (single) groups.push({ places: [single], lat: single.lat, lng: single.lng });
    const next = new Map();
    for (const g of groups) {
      if (g.lng < w - x || g.lng > e + x || g.lat < s - y || g.lat > n + y) continue;
      const key = g.places.map((p) => p.id).join('|') + (g.places[0].id === chosen ? '*' : '');
      const marker = markers.get(key) ?? (g.places.length > 1 ? group(g.places) : pin(g.places[0])).setLngLat([g.lng, g.lat]).addTo(view);
      markers.delete(key);
      next.set(key, marker);
    }
    for (const old of markers.values()) old.remove();
    markers = next;
  }
  view.on('moveend', place);

  return {
    show(list, chosenId) { places = list; chosen = chosenId; place(); },
    goTo({ lat, lng }, zoom = 15) { view.easeTo({ center: [lng, lat], zoom: Math.max(view.getZoom(), zoom), padding: padding(), ...motion() }); },
    fit(area) { view.fitBounds(bounds(area), { padding: padding(), maxZoom: 16, ...motion() }); },
    sees({ lat, lng }) {
      const at = view.project([lng, lat]);
      const p = padding();
      return at.x > p.left - 40 && at.y > 0 && at.x < container.clientWidth && at.y < container.clientHeight - p.bottom + 40;
    },
    showVisitor({ lat, lng }) {
      if (!visitor) {
        const el = document.createElement('div');
        el.className = 'visitor';
        el.setAttribute('role', 'img');
        el.setAttribute('aria-label', 'You are here');
        visitor = new Marker({ element: el });
      }
      visitor.setLngLat([lng, lat]).addTo(view);
    },
  };
}
