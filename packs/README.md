# Places packs

A **pack** is a small file that lists cities or regions with links to job boards, funders, training
and event listings. Anyone can import one in the app (Settings → **My places** → **Import a pack**) to
get sources for somewhere the app doesn't cover out of the box, and anyone can share theirs.

The app ships with sources for Ireland, the UK, Germany and Georgia. Everywhere else is added this way,
so a pack from someone in Chicago, Lisbon or Montreal makes the app useful in Chicago, Lisbon or
Montreal.

## What is in this folder

| File | What it is |
| --- | --- |
| `example-pack.json` | A **template, not real listings**. Its addresses use `example.org` on purpose. Copy it and replace them. |
| `us-national.json` | **Starter pack:** US federal funding and jobs, plus a few well-known arts, film and documentary funders. |
| `europe-nordics.json` | **Starter pack:** film institutes and arts funders in Denmark, Sweden, Norway and Finland, plus EU-wide programmes. |
| `europe-benelux-france.json` | **Starter pack:** funders and film bodies in the Netherlands, Flanders, Luxembourg and France, plus EU-wide programmes. |

The three starter packs also ship inside the app: Settings → **My places** → **Add a starter pack**, and
an optional tick-box at the end of first-run setup. Adding one never changes places you already have, and
you can delete any place or link afterwards. If you add a pack file here, also list it in
`src/server/places/starter-packs.ts` to offer it in the app.

### What was checked in the starter packs (18 Dec 2026)

Each address was opened in a real browser and returned a page with the expected title; each feed returned
RSS. `robots.txt` was read for the sites that carry a feed (the app itself also checks it before every
read). What that does **not** tell you:

- **Terms of use were not read in full.** Feeds are all public, advertised RSS. If a site's owner objects,
  remove its `feedUrl` and it stays a plain link.
- **Feeds are news feeds, not call lists.** The NEA, NEH, Creative Capital and On the Move feeds are the
  sites' general news/blog feeds. The `searchWords` on those places keep items that mention grants, calls
  and similar words. They carry no deadlines, so open each item to check.
- **Grants.gov has no feed here.** Its old RSS addresses now return "page not found", so it is a plain
  link (its bulk XML extract is not something this app should pull daily).
- **USAJOBS has no feed.** Its official job search needs a registered API key, so it is a plain link
  to a search; change the search words in the address to suit.
- **Most European sites are plain links.** Their home pages exist; the specific funding pages move often, so
  the pack links the home page rather than guess. Taike (Finland) sat behind a bot check and is left out.
- Not checked: whether feeds still work in the app. Use **Check** on each feed after adding.

Real packs from contributors go here as `<place>-<country>.json`, for example `lisbon-pt.json`.

## Making a pack

1. In the app, add your city under Settings → **My places**, with links that work for you.
2. Press **Pack** on the place (or **Export all places**). You get a `.json` file.
3. Open it in a text editor and check it before you share it. It should hold only names, countries,
   web addresses and optional search words. **It must not contain anything about you**: no names or
   emails, no logged-in or tracking addresses (for example links that contain `token=`, `session=`
   or `?uid=`), and nothing from your own data.

## The format

```json
{
  "format": "total-submission-places",
  "version": 1,
  "title": "Lisbon starter pack",
  "places": [
    {
      "name": "Lisbon",
      "country": "PT",
      "timeZone": "Europe/Lisbon",
      "searchWords": "film, art, artist",
      "links": [
        { "kind": "jobs", "label": "Arts jobs", "url": "https://…", "feedUrl": "https://…/feed.xml" },
        { "kind": "funding", "label": "City arts grants", "url": "https://…" },
        { "kind": "events", "label": "Venue calendar", "url": "https://…", "feedUrl": "https://…/events.ics" }
      ]
    }
  ]
}
```

- `country` is a two-letter ISO code (`PT`, `US`, `CA`…).
- `kind` is `jobs`, `funding`, `training` or `events`.
- `url` is the page a person opens. `feedUrl` is optional: an RSS or Atom feed, or an iCalendar
  (`.ics`) feed for events. Only links with a feed are read by the app; the others show as plain links.
- `timeZone` (optional) is an IANA name such as `Europe/Lisbon`, used for event times.
- `searchWords` (optional) keeps only feed items that mention one of the words.
- Only `http://` and `https://` addresses are accepted. Addresses on the importer's own computer or
  local network (`localhost`, `192.168…`) are refused.

## Contributing a pack to this repository

Open a pull request that adds one file here. Please:

- Prefer **feeds** (RSS, Atom, `.ics`) over scraping-style pages. A link with no feed is fine; it will
  show as a link to open.
- Only list sites whose terms allow readers like this, and whose `robots.txt` doesn't block the feed.
  The app checks `robots.txt` itself and refuses what it forbids, but don't list sites that obviously
  prohibit it. If a site's terms forbid automated reading, list it **without** a `feedUrl` so it stays a
  plain link.
- Keep it small: a handful of good sources beats fifty stale ones. Test each feed with the **Check**
  button before you submit.
- Use your own words for labels; don't copy a site's text.
- No personal data, no affiliate or tracking parameters, no credentials.
- Don't mark a pack `"example": true`; that is for the template only.

A pack is data: importing one never runs code, and a bad entry is skipped rather than breaking the
import. Importing the same pack twice changes nothing.
