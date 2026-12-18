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
