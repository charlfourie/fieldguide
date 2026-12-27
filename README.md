# Field Guide

**Make your own map of the places you care about.** Bookshops, late-night kitchens, playgrounds, repair cafés: choose the subject, the words and the look, add your places, and put it online for free.

You don't need to write code. If you like to, all of it is here to change.

![Paper Trail, a sample map of bookshops, on a laptop](docs/images/laptop.png)

**[See the demo](https://charlfourie.github.io/fieldguide/)** · **[See the second sample](https://charlfourie.github.io/fieldguide/?map=examples/night-bites.json)** · **[Try the setup page](https://charlfourie.github.io/fieldguide/setup.html)**

## Contents

- [What you get](#what-you-get)
- [See it in action](#see-it-in-action)
- [Set up your own map](#set-up-your-own-map)
- [Keep it up to date](#keep-it-up-to-date)
- [Change the code](#change-the-code)
- [Good to know](#good-to-know)
- [Questions](#questions)
- [What comes next](#what-comes-next)
- [Licence](#licence)
- [Credits](#credits)

## What you get

**For your visitors**

- A street map with a pin for each place, for phones and laptops, in light and dark
- Search, categories, tags and areas
- "Open now", with lunch breaks, closing times after midnight, time zones and public holidays
- The nearest places first, once they share their location
- Guides: short articles with a list of places, shown on the map
- Saved places, directions, and links to share
- A way to suggest a place or report a mistake

**For you**

- A setup page with a live preview, so that you can see what you are making
- Your own name, colours, logo, categories and words
- Places from a spreadsheet, or added with a click on the map
- Publishing from the setup page, with one click once you are connected
- One file that holds your whole map, so you can move it, copy it or keep a backup
- No server or database to look after

## See it in action

The two sample maps run on exactly the same code. Only the map file differs. All the places on them are made up.

| Paper Trail | Night Bites |
| --- | --- |
| Bookshops in Bath, with lunch breaks and quiet Sundays | Kitchens in Lisbon that stay open past midnight |
| ![Paper Trail on a phone](docs/images/phone-books.png) | ![Night Bites on a phone, in dark mode](docs/images/phone-bites.png) |
| [Open](https://charlfourie.github.io/fieldguide/) | [Open](https://charlfourie.github.io/fieldguide/?map=examples/night-bites.json) |

### The full thing: TupTup

[TupTup](https://tuptup.online) is a map of secondhand shops around Cape Town, and the app that Field Guide grew out of. Look there to see how far the idea can go: reviews, photos, tags from visitors, and suggestions that wait for approval in an admin page.

TupTup has its own code and a server. What you find in this repository is the basic form, which works without one.

## Set up your own map

You need a free [GitHub](https://github.com/signup) account.

### 1. Make your copy

At the top of this page, choose **Fork**, then **Create fork**. You can give it another name, such as `my-map`. The name becomes part of the address.

### 2. Turn on the web page

In your copy, go to **Settings**, then **Pages**. Under **Branch**, choose `main` and `/ (root)`, then **Save**.

After a minute or two your map is at `https://YOUR-NAME.github.io/my-map/`. It still shows the sample.

### 3. Make it yours

Open the setup page of your copy, at `https://YOUR-NAME.github.io/my-map/setup.html`.

![The setup page, with the form on the left and the map on the right](docs/images/setup.png)

Go through the steps on the left. To begin with nothing, choose **Start with an empty map** in the first step.

| Step | What you do there |
| --- | --- |
| Name and words | Name the map, and say what your places are called |
| Look | Choose a colour, letters and a logo |
| Categories | Choose the kinds of places, with a colour and picture for each |
| Areas | Move the map to an area and add it. You can skip this for a small map |
| Places | Click on the map, or bring in a spreadsheet |
| Guides | Write articles with a list of places. You can skip this too |
| Options | Turn parts on or off, and set the time zone and holidays |
| Finish | Check the map and publish it |

Your draft stays in your browser until you publish it.

### 4. Put it online

Choose **Publish** at the top of the setup page. The first time, you connect the page to your copy with an access token, which is a kind of password that works for this one repository only:

1. Check that **Your copy on GitHub** has the right name.
2. Choose **Open the page for a new token**. GitHub opens with most of the form filled in.
3. Under **Repository access**, choose **Only select repositories** and pick your copy. The permission **Contents** should say **Read and write**.
4. Choose **Generate token**, copy it, and paste it in the setup page.
5. Choose **Publish**.

Your map changes about a minute later, and the setup page tells you when. From then on, **Publish** is all you need.

The token goes only to GitHub. If you stay connected, it is kept in your browser, where your other `YOUR-NAME.github.io` pages could read it too. Never paste it on someone else's copy of Field Guide. It works for a year, and you can delete it earlier in your [GitHub settings](https://github.com/settings/personal-access-tokens).

**Without a token:** under **Do it by hand instead**, choose **Download map file**. In your copy on GitHub, choose **Add file**, then **Upload files**, drop in `map.json`, and choose **Commit changes**.

### Bringing in a spreadsheet

Save your spreadsheet as CSV. The first row names the columns:

```csv
name,category,latitude,longitude,address,tags,monday,saturday
Second Chapter,Secondhand,51.3819,-2.3572,Pulteney Bridge,Fiction; Travel,09:30-17:30,closed
```

Only the name, latitude and longitude are needed. In most online maps, a right-click on a spot shows both numbers. [The full list of columns](docs/map-file.md#the-spreadsheet) has the rest.

## Keep it up to date

Open the setup page of your copy, make your changes, and choose **Publish**. GitHub keeps every earlier version.

You can do this from more than one device, or with someone else. If the map on GitHub was changed in the meantime, the setup page asks which one to keep before it publishes anything.

When someone suggests a place, you get an email or a GitHub issue. Nothing goes on the map until you add it.

To get improvements to Field Guide itself, choose **Sync fork** at the top of your copy. If GitHub reports a conflict in `map.json`, keep your own version.

## Change the code

It is plain HTML, CSS and JavaScript, with no framework and nothing to build. With [Node.js](https://nodejs.org) 22 or later:

```sh
git clone https://github.com/YOUR-NAME/my-map.git
cd my-map
npm start
```

Open http://localhost:8080, change a file, and reload.

```
map.json        Your map: names, look, categories, areas, places and guides
index.html      The map app
setup.html      The setup page
app/            The code and styles behind both
examples/       The second sample map
docs/           The guides below
tests/          Checks, run with npm test
```

- [Changing the code](docs/changing-the-code.md): what each file does, and how to add a field, an icon, a font or a language
- [The map file](docs/map-file.md): every field, for editing by hand or from a script

## Good to know

- **Where it can run.** Any host that serves files works. GitHub Pages is free, but [doesn't allow commercial sites](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) such as online shops. Use another host for those.
- **Street maps.** They come from [OpenFreeMap](https://openfreemap.org), which is free and needs no key, but gives no guarantees. You can [use another source](docs/changing-the-code.md#other-street-maps).
- **Your list of places.** Collect it yourself, or use a source that allows it. Google's terms don't allow its place data on another map.
- **Privacy.** Field Guide sets no cookies and counts no visits. Saved places stay in the visitor's browser. The street map comes from OpenFreeMap, which therefore sees requests from your visitors, and so does the host of your site.
- **Your files are public.** Anyone can read a public repository, including your map file and the email address in it.
- **Size.** Everything is loaded at once. That is fine for hundreds of places, and should be for a few thousand.
- **Old devices.** Where the street map can't be drawn, the list, search and guides still work.

## Questions

**My map shows "The map could not load".**
There is probably a mistake in `map.json`, or it has another name. Open the file on the setup page to check it.

**I published my map, but I still see the old map.**
Wait a minute or two and reload. The **Actions** tab of your copy shows whether GitHub is still working on it.

**The setup page says that my token isn't accepted, or may not change the repository.**
The token has expired, or it was made for another repository. Choose **Disconnect** if you see it, then make a new token with the steps under [Put it online](#4-put-it-online).

**A place is missing.**
It needs a name, a latitude and a longitude. Check that the two numbers aren't swapped.

**Can visitors write reviews?**
Not in the basic form, because reviews need a server to keep them. See below.

**Can I use my own web address?**
Yes. GitHub explains how under [custom domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site).

## What comes next

A full version is planned for people who run their own server. It adds reviews, photos, suggestions that wait for approval, and an admin page. It will use the same map file, so a basic map can grow into it.

## Licence

Field Guide is under the [MIT licence](LICENSE). You may use it, change it, share it and sell what you make with it, as long as the licence text stays with the code.

## Credits

- Streets: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://www.openmaptiles.org/), data from [OpenStreetMap](https://www.openstreetmap.org/copyright)
- Map library: [MapLibre GL JS](https://maplibre.org), under its [BSD licence](app/vendor/maplibre-LICENSE.txt)
- Icons: [Lucide](https://lucide.dev), under its [ISC licence](app/vendor/lucide-LICENSE.txt)
- Grew out of [TupTup](https://tuptup.online)
