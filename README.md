# fyg. — Find Your Game

A minimal, editorial game discovery and personal gaming library platform inspired by browsing a physical collection of discs.

## Features

- **Editorial Homepage (`/`)** — Featured cover carousel and smooth upright disc shelf with genre filtering.
- **Collections (`/collections`)** — Personal **My Collection** view (Matrix & Rack layouts, status filters, multi-select removal, custom shelves) alongside an **Explore Archive** browser for dynamic genre, platform, and era discovery.
- **Taste Map (`/taste-map`)** — Unified interactive taste network driven by your played/playing games plus curated discovery rails, genre browsing, and randomized archive cuts. Powered by real genres, gameplay tags, 8 experiential dimensions, and TF-IDF cosine similarity.
- **Wishlist & Deals (`/deals`)** — Slide-out **Wishlist** queue with quick-add search and a sticky **On sale watch** column on `/deals`, paired with live regional pricing (`IN · INR` from Steam `cc=in`, `US · USD` from Steam & CheapShark, optional IsThereAnyDeal). Strict currency separation and canonical title matching.
- **Game Details (`/games/:slug`)** — Interactive disc-sleeve showcase, story/completion playtime breakdowns, screenshot gallery, separated critic/community/personal ratings, store comparison, and similar-game explanations.
- **Multi-user Auth & Profiles (`/auth`, `/profile`, `/shelf`)** — Supabase email/password authentication, persistent sessions, unique usernames, avatars, bios, and RLS-isolated personal libraries synced across devices.

## Tech Stack

- React 19, TypeScript, Vite 6, Tailwind CSS v4
- Framer Motion, Lucide React, React Router 7
- Supabase (Auth, PostgreSQL with Row Level Security, Storage)

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your values:
   - `RAWG_API_KEY` — server-side key for game metadata ([rawg.io/apidocs](https://rawg.io/apidocs))
   - `ITAD_API_KEY` — optional server-side key for expanded pricing/history ([isthereanydeal.com](https://isthereanydeal.com/apps/my/))
   - `VITE_SUPABASE_URL` — your Supabase project origin (`https://<project-ref>.supabase.co`, **without** `/rest/v1/`)
   - `VITE_SUPABASE_ANON_KEY` — your public Supabase anon/publishable key (**never** a `service_role` key)

3. **Run Supabase migrations:**
   In your Supabase Dashboard → **SQL Editor**, run these scripts in order:
   1. `supabase/migrations/0001_auth_and_library_foundation.sql`
   2. `supabase/migrations/0002_grant_table_privileges.sql`

   Also ensure your local dev URL (e.g., `http://localhost:5173/**`) is added under **Authentication → URL Configuration → Redirect URLs**.

4. **Start the dev server:**
   ```bash
   npm run dev
   ```

5. **Type-check & build:**
   ```bash
   npm run build
   ```

## Architecture Notes

- `server/rawgPlugin.ts` and `server/pricesPlugin.ts` run inside the Vite dev server to keep `RAWG_API_KEY` and `ITAD_API_KEY` strictly server-side with caching and rate-limit protection.
- Before deploying publicly as a static bundle, port those two proxy endpoints to serverless functions / Edge Functions so keys stay secret in production.
- Never commit `.env` or `.env.local`.

## Attribution

Game metadata provided via [RAWG](https://rawg.io/). Regional USD multi-store links and historical lows via Steam & CheapShark; genuine INR pricing directly from Steam (`cc=in`).
