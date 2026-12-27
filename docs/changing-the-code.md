# Changing the code

Field Guide is plain HTML, CSS and JavaScript. There is no framework and nothing to build: change a file, reload the page and you see the result.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or later. There is nothing to install.

```sh
npm start   # http://localhost:8080
npm test
```

`npm start` runs a small web server, because browsers don't load a map file straight from a folder. Any other web server works too.

## Where things are

| File | What it does |
| --- | --- |
| `map.json` | The map that visitors see. See [the map file](map-file.md) |
| `index.html`, `app/app.js` | The map app: the pages, filters and buttons |
| `app/streetmap.js` | The streets and pins, with MapLibre |
| `app/style.css` | The look |
| `app/mapfile.js` | Reads a map file, fills in what is missing and lists what is wrong |
| `app/hours.js` | Opening hours |
| `app/search.js` | Filters, distance and grouping of pins |
| `app/html.js` | Makes text safe to show, and formats it |
| `app/icons.js` | The icons |
| `setup.html`, `app/setup.js`, `app/setup.css` | The setup page |
| `app/publish.js` | Saves the map file to GitHub from the setup page |
| `app/spreadsheet.js` | Reads and writes CSV |
| `examples/` | A second sample map |
| `app/vendor/` | MapLibre, as published |
| `tests/` | Checks for everything that doesn't need a screen |

## Things people often want to change

### The look

Colours, corners and shadows are at the top of `app/style.css`. The main colour and the font come from the map file.

To use your own font, put its file in the repository, add an `@font-face` rule to `app/style.css`, and add a line for it to `FONTS` in `app/mapfile.js`.

### A new field for places

Say you want to show whether a place has parking.

1. In `app/mapfile.js`, add `parking: place.parking === true` where places are read. A field that isn't listed there never reaches the app.
2. In `app/app.js`, show it in `pages.place`. Put text from the map file through `escape()`.
3. In `app/setup.js`, add it to `placeForm`, and to `blank` in `clickMap`.
4. For spreadsheets, add it to `COLUMNS` in `app/spreadsheet.js`, and to the fields that `placesFromCsv` copies.

### A new icon

Find one on [lucide.dev](https://lucide.dev/icons), and copy the inside of its SVG into `CATEGORY_ICONS` in `app/icons.js`.

### Another language

The words on the buttons are in `app/app.js`, and those about opening hours in `app/hours.js`. Change them there, and set `lang` in `index.html`.

### Other street maps

The streets come from [OpenFreeMap](https://openfreemap.org), which is free and needs no key, but gives no guarantees. Any MapLibre style works: put its address in `streets` in the map file. Leave the credit in the corner of the map, because the licence of the map data asks for it.

## Trying another map

Add `?map=` and the name of a file in the repository to the address, such as `?map=examples/night-bites.json`.
