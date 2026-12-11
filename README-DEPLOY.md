# GiftWALA Local Business Software — Cloudflare FREE tier deploy guide

Same software, same UI, same modules as the online version — now as a
Cloudflare Worker + D1 database. **Monthly cost: Rs. 0** on the free tier
(Workers 100,000 requests/day, D1 5 GB storage / 5M rows read/day /
100,000 rows written/day — a shop this size uses a tiny fraction).

## What is in this folder

| Path | What it is |
|---|---|
| `src/worker.ts` | Cloudflare Worker: serves the app + `POST /actions` (same RPC as desktop) |
| `src/server/actions.ts` | All ~75 actions (Sales, Purchases, Inventory, Orders, Courier/PostEx, Reports…) — unchanged logic from the desktop build, only `Buffer` → `atob` |
| `src/server/schema.ts` | Drizzle schema (SQLite/D1) |
| `public/` | The exact React client bundle (same UI) |
| `migrations/0001–0005.sql` | D1 tables |
| `seed.sql` | 581 rows: 240 products, 308 variants, 5 customers, 11 website orders, 1 PostEx profile — **no secrets** (PostEx key + GiftWALA admin token are empty) |
| `scripts/generate-seed.mjs` | Regenerates `seed.sql` from `data/data-pack.json` |

## Deploy — run on your own PC (one time, ~10 minutes)

You need: Node.js LTS installed, and to be signed in to Cloudflare
(the same account that hosts giftwalapk.store).

```powershell
cd E:\giftwala-cloudflare        # or wherever you unzipped this folder
npm install

# 1) Cloudflare login (browser khulega — apne Cloudflare account se sign in karein)
npx wrangler login

# 2) D1 database banayein (FREE) — jo database_id mile, use wrangler.jsonc
#    mein 00000000-0000-0000-0000-000000000000 ki jagah daal dein
npx wrangler d1 create giftwala-software-db

# 3) Tables + seed data (REMOTE — asal Cloudflare D1 mein)
npm run db:migrate:remote
npm run db:seed:remote

# 4) Deploy
npm run deploy
```

### Login security (zaroori)

Deploy se pehle ya deploy ke baad ek strong password Cloudflare secret mein save karein:

```powershell
npx wrangler secret put APP_PASSWORD
```

Prompt par apna password type karein. Har software action server-side session ke baghair reject hota hai; login cookie 12 ghante baad expire hoti hai. Password badalne ke baad dobara deploy ki zaroorat nahi, sirf `secret put` kaafi hai.

After step 4 Wrangler prints the live URL, e.g.:

```
https://giftwala-software.<aap-ka-subdomain>.workers.dev
```

That URL is the software — browser mein kholein, wahi UI milega.

## Optional: apni domain — software.giftwalapk.store

giftwalapk.store pehle se isi Cloudflare account par hai, is liye:

```powershell
npx wrangler custom-domains add software.giftwalapk.store
# phir dobara deploy:
npm run deploy
```

Us ke baad software `https://software.giftwalapk.store` par chalega.

## Deploy ke baad — zaroori (tokens package mein nahi hain)

1. Software kholein → **Settings → Website Connection** → GiftWALA Admin
   Token daalein (website wala `ADMIN_TOKEN`), Save karein.
2. **Settings → Courier Profiles → PostEx → Edit** → PostEx API Key daalein.
3. **Website Orders → Sync Orders from Website** aur **Courier Desk →
   Sync Parcels from Courier** dabayein — live orders/parcels aa jayenge.

## Local test (deploy se pehle, bina login ke)

```powershell
npm run db:migrate:local
npm run db:seed:local
npm run dev        # http://localhost:8787
```

Verified 9 Dec 2026 (local `wrangler dev`): Dashboard low-stock 3
(GW-GB-003, GW-GB-011, GW-HD-031-L), draft sale stock nahi hilati
(19 → 19), confirm 19 → 17, void 17 → 19, purchase receive +5
(19 → 24), orders 11, customers 5, PostEx profile, Reports, Coupons,
ledger — sab chalte hain.

## Free-tier limits / honest notes

- **Outbound syncs (website / PostEx / GitHub) local test mein verify
  nahi ho sakay**: is sandbox mein Worker ka direct internet band hai
  (curl se store 200 milta hai, Worker fetch foran fail hota hai). Real
  Cloudflare Workers par `fetch()` seedha chalta hai — wahi code online
  version mein 2 Dec ko live verify ho chuka hai (PostEx 27 parcels,
  website products/orders sync). Deploy ke baad Settings mein
  "Test Connection" se khud check kar lein.
- **GitHub update check**: repo `saimansari123/software` abhi **Private**
  hai, is liye version.json bina token ke nahi milti — app imaandari se
  "failed" dikhata hai. Repo Public kar dein to update check chal jayega.
- **Data alag hai**: Cloudflare wala data, laptop .exe wala data aur
  online Muse wala data — teeno alag databases hain. Aik ko asal ledger
  bana lein; baaqi sirf dekhne ke liye use karein.
- **Costs abhi bhi Rs. 0 hain** (308 variants) — profit/stock value tab
  tak Rs. 0 rahega jab tak Bulk Costs se cost na bhari jaye.
- **SMS gateway nahi hai** — aap ke "rehny do" ke mutabiq.
- `wrangler.jsonc` mein `database_id` placeholder hai — step 2 ke baghair
  remote deploy nahi chalega; local test bina us ke chal jata hai.
