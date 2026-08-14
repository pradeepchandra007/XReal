# Sonthillu

Hyderabad real estate platform. One repo, three front-ends, one Supabase backend.

| Codebase | What it is | Stack |
|---|---|---|
| `/` (root) | iOS & Android app | Expo · React Native · Expo Router · Zustand |
| `web/` | Public website | React · Vite · Tailwind · React Router |
| `admin/` | Internal admin panel | React · Vite · Tailwind |

Backend is Supabase throughout: Postgres + RLS, Auth, Storage, and Edge Functions.

## Features

- Browse listings — apartment, house, villa, land, commercial — for sale or lease
- Brand new vs resale filter, surfaced on cards, detail pages, and listing headers
- Multi-area search: terms become removable tokens, OR'd together ("Kompally or Gandipet")
- **Geo proximity search** — resolves an area to coordinates and finds listings within 5/10/25 km
- **AI Search** — a chat assistant that queries live listings and can capture leads
- Saved properties, inquiries, view/save counters
- Agent assignment per listing; the Call button dials only the assigned agent
- Admin: dashboards, users, inquiries, contact messages, search-lookup analytics

## How search works

Place lookup is deliberately local-first — each tier only runs if the one above it
comes up empty:

1. **`properties` table** — do we already list in this area?
2. **`places` gazetteer** — ~8,700 Telangana localities imported from OpenStreetMap,
   matched with pg_trgm so "Kompally" finds OSM's "Kompalli"
3. **External geocoder** — Photon by default, Stadia optional (see below)
4. **Fuzzy local match** — a near-spelling from our own table beats giving up

Every lookup is logged with its source. **Admin → Search Lookups** charts the split,
lists terms that had to go external, and offers one-click "Add to places" so the
gazetteer fills its own gaps over time.

Repopulate the gazetteer with `node scripts/import-places.mjs` (Overpass API).

## Maps & geocoding

`tile.openstreetmap.org` is donation-funded community infrastructure whose usage
policy warns commercial services that access can be withdrawn without notice. Set a
Stadia Maps key and tiles come from there instead; without one it falls back to OSM
so development still works.

Tiles and geocoding switch **independently** — tiles are hit by every visitor on
every map view, while lookups are rare and Photon's ODbL results may be stored in
our `places` table (Stadia only permits that on its Standard tier and above).

- `lib/tiles.ts` — one module per codebase, exports `TILE_URL` / `TILE_ATTRIBUTION`
- `lib/geocoder.ts` — `externalSearch()`, provider chosen by env

Attribution for OpenStreetMap, Stadia and OpenMapTiles is a licence condition — the
credit line on the map is required, not decorative.

## AI Search

`supabase/functions/ai-assistant` runs Claude server-side so the API key never
reaches a browser or app bundle. The catalogue is **not** dumped into the prompt —
the model calls tools:

- `search_properties` — queries live rows, so nothing is invented or stale.
  `show_cards: false` lets it gather facts without rendering a wall of cards.
- `create_inquiry` — records a lead against a listing once someone has asked for a
  callback and given a mobile number. Everything the model supplies is re-validated
  server-side: the property must be a real active listing, the phone must match
  `^[6-9]\d{9}$`. The assigned agent is implicit via `properties.user_id`.

Guardrails: 20 messages per IP per hour (counted atomically in Postgres, fails
open), max 4 tool rounds per turn, max 6 cards per reply, and only the last 12
conversation turns are sent.

```bash
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
supabase secrets set AI_MODEL=claude-sonnet-5     # optional; defaults to Haiku
supabase functions deploy ai-assistant --no-verify-jwt
```

`--no-verify-jwt` is required — signed-out visitors use it too.

## Quick start

```bash
# Mobile app
npm install
npm start                # then i / a, or scan with Expo Go
npm run android          # native build

# Website
cd web && npm install && npm run dev

# Admin
cd admin && npm install && npm run dev
```

### Database

Run everything in `supabase/migrations/` in the SQL editor, oldest first. They're
plain SQL and idempotent where possible.

A recurring gotcha worth knowing: **RLS policies do not imply base-table GRANTs.**
A missing grant fails with `42501`, which looks like a policy problem but isn't —
`fix_saved_properties_grants.sql` exists because of exactly that.

### Environment

Copy the example files and fill in. All are gitignored.

**Root (`.env.local`)** — the app:

| Variable | Notes |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | |
| `EXPO_PUBLIC_STADIA_API_KEY` | Optional. Empty = OSM tiles |
| `EXPO_PUBLIC_GEOCODER` | `photon` (default) or `stadia` |

**`web/.env.local` and `admin/.env.local`** — same keys with `VITE_` prefixes.
Admin additionally needs `VITE_SUPABASE_SERVICE_ROLE_KEY` to read other users' rows.
Vite inlines these at build time, so a running server needs a rebuild to pick up
changes — not just a restart.

## Deep links

`https://sonthillu.com/property/abc` opens the app when installed, the site when
not. Expo Router already maps the paths; what's needed is domain verification.
See [DEEP_LINKS.md](DEEP_LINKS.md) for the Team ID / SHA-256 placeholders, the
nginx config for serving the extensionless AASA file, and the test commands.

## Deployment

**Web + admin** — built with Vite, served by pm2 on EC2:

```bash
cd web && git pull && npm run build && pm2 restart all
```

A `git pull` alone changes nothing: pm2 serves the built `dist`.

**App** — EAS:

```bash
npx eas build --platform android
npx eas build --platform ios
```

`npx expo prebuild --clean` regenerates `android/` and deletes the untracked
`android/local.properties`, which breaks the next build with "SDK location not
found". Set `ANDROID_HOME` in your shell so it stops mattering.

## Project layout

```
├── app/                  # Expo Router screens (mobile)
│   ├── (tabs)/           # index, listings, assistant, saved, profile
│   └── property/[id].tsx
├── components/           # RN components
├── lib/                  # supabase, api, geo, geocoder, tiles (mobile)
├── store/                # Zustand stores
├── web/src/              # website — pages, components, lib
├── admin/src/            # admin panel
├── supabase/
│   ├── functions/        # Edge Functions (payments, OTP, ai-assistant)
│   └── migrations/       # run these in order
├── scripts/              # import-places.mjs (Overpass gazetteer import)
└── assets/brand/         # logo & icon source SVGs
```

## Licence

MIT
