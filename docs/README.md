# Documentation

Read in this order: **architecture** (shape) → **components** (ownership and contracts) →
**developer_guide** (recipes and rails) → **changelog** (what happened).

| File | Contents | Status |
| --- | --- | --- |
| `architecture.md` | Topology, processes, storage, data model, pipelines, scheduling, the AI path, non-goals | current |
| `components.md` | Every route, server module and React component; state model; action wire contracts; data types | current |
| `developer_guide.md` | Setup, verification ladder, extension recipes, invariants, known traps, definition of done | current |
| `changelog.md` | Every behaviour change with reason and how it was verified (older: `changelog-archive.md`) | current |
| `PLAN-ui-pass-1.md` | Tab-by-tab interface pass: binned deadlines, council funding sources, project overview and writing stages, Berlin/arts job filters, notification deep links, AI provider choice, crew categories | done |
| `PLAN-ui-pass-2.md` | Jobs default to category matches, Dublin/Berlin place chips, provider keys editable in Settings | done |

## Plans

Every interface change starts as a plan here, before any code is written. The plan records what was
asked, what was assumed and what was verified, so suggestions are never lost between passes.

## Convention

1. Create `docs/PLAN-<topic>.md` and write the ask down verbatim, plus how it maps onto the existing
   tabs — the app has no "Home" route, so requests that say "home page" mean Research.
2. Note every assumption and every piece of data you could not verify. The interface is built to say
   "unverified" rather than invent a deadline.
3. Tick the verification checklist only against something you actually ran.
4. Add the plan to the table above when it is done.
5. Update `changelog.md` in the same commit, and `components.md` / `architecture.md` if a contract,
   table, route or pipeline moved.

