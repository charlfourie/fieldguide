# The map file

Everything that makes a map yours is in one file, `map.json`. The setup page writes it for you. This page is for people who want to edit it by hand or make it with a script.

Every field can be left out. The setup page tells you what is wrong with a file when you open it there, and the browser's console lists the same problems on the map itself.

```json
{
  "name": "Paper Trail",
  "tagline": "Bookshops worth a detour in Bath",
  "words": { "place": "bookshop", "places": "bookshops" },
  "look": { "color": "#1f5c4d", "font": "serif" },
  "timezone": "Europe/London",
  "categories": [
    { "id": "used", "name": "Secondhand", "plural": "Secondhand", "icon": "library", "color": "#a3431f" }
  ],
  "areas": [
    { "id": "centre", "name": "City centre", "box": [-2.368, 51.3775, -2.3545, 51.3865] }
  ],
  "places": [
    {
      "id": "second-chapter",
      "name": "Second Chapter",
      "category": "used",
      "lat": 51.3819,
      "lng": -2.3572,
      "address": "Pulteney Bridge",
      "tags": ["Fiction", "Travel"],
      "hours": { "mon": [["09:30", "17:30"]], "sun": [] },
      "about": "Secondhand paperbacks, sorted by mood instead of by author."
    }
  ]
}
```

## The map

| Field | What it is | When left out |
| --- | --- | --- |
| `name` | The name of the map | My map |
| `tagline` | One line about it, for the About page and search engines | Nothing |
| `notice` | A short message above the list | Nothing |
| `about` | The text of the About page | Nothing |
| `contact` | An email address. Everyone can see it, and suggestions go to it | Nothing |
| `words` | `place` and `places`: what one of them and several of them are called | place, places |
| `look` | `color` as `#rrggbb`, `font` as `system`, `rounded`, `serif` or `mono`, and `logo` as a picture | Green, `system`, no logo |
| `timezone` | Decides what is open now, such as `Africa/Johannesburg` | UTC |
| `holidays` | Dates as `2027-12-25`. The map then says that hours may differ | None |
| `streets` | `light` and `dark`: the addresses of two [map styles](changing-the-code.md#other-street-maps) | OpenFreeMap |
| `suggestions` | `github`: a repository such as `yourname/yourmap`, to receive suggestions as issues | They go to `contact` |
| `features` | `hours`, `tags`, `guides`, `saved` and `suggestions`. Set one to `false` to turn it off | All on |

## Categories

Each has an `id`, a `name`, a `plural`, a `color` and an `icon`. The names of the icons are in [`app/icons.js`](../app/icons.js).

## Areas

Each has an `id`, a `name` and a `box` with its west, south, east and north edge, in that order. With two or more areas, visitors get a list to choose from.

## Places

| Field | What it is |
| --- | --- |
| `name`, `lat`, `lng` | Needed. A place without them is left out |
| `id` | Used in links, so keep it the same once the map is online. Made from the name when left out |
| `category` | The `id` of a category |
| `address`, `town`, `phone` | Text |
| `website` | Starts with `https://` or `http://` |
| `about` | Text, with the marks described below |
| `photo` | A web address that starts with `https://`, or a file in the repository such as `photos/shop.jpg` |
| `tags` | A list of words to filter by |
| `hours` | See below |

## Opening hours

Hours are a list of spans for each day: `mon`, `tue`, `wed`, `thu`, `fri`, `sat` and `sun`.

| Written as | Means |
| --- | --- |
| `"mon": [["09:00", "17:00"]]` | Open from nine to five |
| `"mon": [["09:00", "12:30"], ["14:00", "17:00"]]` | Closed for lunch |
| `"fri": [["19:00", "02:00"]]` | Open until two on Saturday morning |
| `"mon": [["00:00", "24:00"]]` | Open all day |
| `"sun": []` | Closed |
| The day is left out | Nobody knows |

## Guides

Each has a `title`, a `summary`, a `text`, a `photo` and `places`, a list of the `id`s of places in order. The `id` is used in links.

## Text

The About page, guides and descriptions of places understand a few marks:

| Mark | Gives |
| --- | --- |
| A blank line | A new paragraph |
| `## Words` | A heading |
| `- Words` | An item in a list |
| `**words**` | Bold |
| `[words](https://example.com)` | A link |

HTML is shown as plain text.

## The spreadsheet

The setup page reads and writes places as CSV. The first row names the columns: `name`, `category`, `latitude`, `longitude`, `address`, `town`, `phone`, `website`, `about`, `tags`, `photo` and `monday` to `sunday`. Only the name, latitude and longitude are needed.

- Put `;` between tags.
- Write hours as `09:00-17:00`, `09:00-12:30, 14:00-17:00`, `24 hours` or `closed`.
- A category that isn't on the map yet is added.
- Bringing in a spreadsheet adds its places to those already there. To replace them, choose **Remove all** first.
