# Contributing

Thanks for wanting to help. This is a hobby project made by one person, so replies can be slow and
not every idea will fit. Small, focused changes are the easiest to say yes to.

## Report a problem

In the app, press **?** then **Report a problem** (or use *Report a Problem…* in the app menu). It
opens a new GitHub issue in your browser with the app version and macOS version filled in. Nothing is
sent until you submit it, and you can edit it first. Issues are public: leave out your data folder
path, project names, files and keys. There are templates for bugs, feature ideas and source or pack
requests.

## Licence of contributions

The project is under [PolyForm Noncommercial 1.0.0](LICENSE). By sending a contribution you agree it is
provided under that same licence.

## Run it

Node 20+ and a Mac with the Xcode Command Line Tools:

```sh
npm install
npm run db:reset    # makes a fresh LOCAL database. Deletes any existing one: don't run it on real data
npm run dev         # http://localhost:4317
npm run typecheck
npm run smoke       # and the other smoke:* scripts for what you touched
```

See [docs/developer_guide.md](docs/developer_guide.md) for recipes and the checks to run before a
change is done, and [docs/architecture.md](docs/architecture.md) for the shape of the app.

## Add a places pack

A pack is a small `.json` file of cities or regions with links to job boards, funders, training and
event listings. Read [packs/README.md](packs/README.md), start from `packs/example-pack.json`, and add
yours as `packs/<place>-<country>.json`. It must hold only public web addresses: nothing about you, no
logged-in or tracking links. Check each site's terms first.

## Rules for changes

- **Settings must stay backwards compatible.** A new setting needs a default so an existing install
  (and an existing database or sync folder) works unchanged. Don't rename or remove stored keys;
  add a migration if the schema changes.
- **No personal data in the repository**: no real names, emails, project titles, local paths or
  exports in code, tests, fixtures, screenshots or commit authors. Use made-up examples.
- **Local-first stays:** no accounts, no telemetry, nothing sent without the person pressing a button.
- **No GitHub Actions.** Don't add workflows; releases are built locally on a Mac.
- **Update the in-app help** (`src/components/help-content.ts`) and `docs/changelog.md` when behaviour
  changes.
- Keep pull requests small and rebase on `master` first.

## Security

See [SECURITY.md](SECURITY.md).
