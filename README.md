# DupeFragrance

Find fragrance clones, compare listings and explore how their published notes overlap in a blend. Members sign in with Google through Supabase.

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/`, `public/` | React and Vite frontend, note photography and bottle thumbnails |
| `api/`, `vercel.json` | Vercel same-origin proxies, browser routing and security headers |
| `server/`, `render.yaml` | Render Node API, member verification, catalog queries and analytics intake |
| `supabase/` | Database migrations, catalog publication and profile permissions |
| `scripts/` | Offline import, photo preparation and catalog validation |
| `tests/`, `e2e/` | Unit, integration and browser tests |
| `docs/` | Deployment instructions, data sources and design history |

Both hosts build from the repository root. The browser reads the catalog through Vercel. Render verifies the session and queries the existing Supabase database. The database connection and proxy secret belong in server environments.

## Local development

Use Node 24.x and run the following from the repository root.

```sh
npm ci
npm test
npm run check:catalog
npm run build
```

Run `npm run dev` for Vite. Set the public Supabase settings in `.env.local` for sign-in. The Notes and Layer Clones pages need the catalog API. For a full-stack local preview, use the environment and start command in the [deployment guide](docs/deployment.md).

## Catalog features

- Find dupes by original, browse brands or search for clones by up to three notes.
- Compare up to three alternatives to the same original, including bottle sizes and retailer information.
- Open **Layer Clones** to choose one to three clones across originals and view their combined opening, heart, dry-down and unspecified notes. The graph counts distinct bottles listing each note at each stage.
- Keep reviews, bottle sizes, saved fragrances and collections private to your account. The shared-score SQLite experiment is available in local preview.

The featured collection has 15 originals and 61 alternatives across 11 brands. The published Supabase catalog serves the larger verified collection. Retailer prices and reviews are dated snapshots. See [source records](docs/original-sources.md), [catalog setup](supabase/README.md) and [deployment instructions](docs/deployment.md).
