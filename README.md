# ChromaQuote

**Open-source 3D printing personal filament color catalog, spool inventory manager, and instant quote estimator.**

ChromaQuote lets anyone with a 3D printer host their own public quoting site for **$0/month** while keeping internal business data completely private:

- **Public Frontend** → Hosted free on **GitHub Pages** (visitors upload `.STL`, `.3MF`, `.OBJ`, or `.ZIP` files — or paste a MakerWorld link — and get instant estimates).
- **Private Database & Pricing Engine** → Hosted free on **Cloudflare Workers + D1 (SQLite)** (no credit card required). Your raw spool costs, remaining gram inventory, profit margins, failure buffers, and custom extra-fee rules live strictly inside your private D1 database — never exposed in your public GitHub repository.

---

## Features

### 3D Model Analysis & Preview (100% Client-Side)
- **Supported Formats**: `.STL` (Binary & ASCII), `.3MF`, `.OBJ`, and `.ZIP` archives (auto-extracts multi-part kits, ignores `__MACOSX/`, packs all parts on the build plate, and includes a part switcher dropdown).
- **Exact Bambu Studio / MakerWorld `.3MF` Metadata & Native Plate Thumbnails**: Reads `Metadata/slice_info.config`, `Metadata/plate_*.gcode` (exact swaps, flush grams, prime tower mass), `Metadata/project_settings.config`, and native `Metadata/plate_*.png` color plate thumbnails (with click-to-zoom preview), auto-matching AMS slots against your personal filament library.
- **Interactive Three.js 3D Preview & 2D Build Plate Mini-Map**: Calibrated build plate with fit/overflow checks (default `256 × 256 × 256 mm` for Bambu Lab A1 + AMS lite, configurable for any printer), realistic finish shaders (`Matte`, `Glossy`, `Silk`, `Translucent`, `Sparkle`), and a live top-down **2D Build Plate Mini-Map** showing Plate 1 part placements, the prime tower corner, and By-Object `73 mm` clearance halos / `25 mm` X-gantry rod limit.
- **Per-Component & Per-Layer Multicolor 3D Preview**:
  - **By Component**: Automatically extracts individual sub-parts from multi-object `.3MF` files, `.OBJ` `o`/`g` groups, and multi-part `.ZIP` kits (as well as built-in multi-component samples) so you can assign a **different filament color & finish to each component** with live 3D rendering and exact per-spool volume shares.
  - **Bambu Studio–Accurate Split Rules**: A plain `.STL` loads as **one object**. *Split to Parts* always prints **By Layer** (with a prime tower); *Split to Objects* defaults to **By Layer** and can optionally switch to **By Object** (one color finished at a time, `N - 1` swaps, no prime tower).
  - **`.3MF` Default Colors**: Reads `filament_colour` / `filament_type` from `Metadata/project_settings.config` (even for unsliced projects) and each object's AMS slot, then pre-assigns the closest filament from your library to every object. A **Reset to .3MF colors** button restores them after manual changes.
  - **Layer Split & AMS Painted**: Per-pixel WebGL fragment shader renders razor-sharp horizontal layer color boundaries even on vertical walls, supporting **Layer Split (by Z height / exact Layer # & mm ranges, minimal `N - 1` swaps)** and **AMS Painted (multi-swap)** modes.

### MakerWorld Integration (Desktop & Mobile)
- **MakerWorld Link Mode**: Paste a `makerworld.com` link (including `#profileId-...`) to attach the model and quote directly from sliced weight & print time.
- **Exact MakerWorld `.3MF` Flow**: MakerWorld requires sign-in and uses bot protection, so ChromaQuote never scrapes or auto-downloads files. Instead, one click opens the model page so you can download the `.3mf` yourself, then drop it into the MakerWorld dropzone for exact per-slot grams, print time and colors.
- **Mobile Smart Paste**: One-tap **Paste** button extracts MakerWorld links, titles, weights (`65g` / `65克`), and print times (`2h 15m` / `2小時15分`) from Bambu Handy share text or copied page text.
- **1-Click Browser Bookmarklet & Shareable Links**: Drag the built-in bookmarklet to your desktop bookmarks bar to send any open MakerWorld page's title, cover preview photo, weight, print time, and URL straight to ChromaQuote via `?mw=...&g=...&m=...&img=...`.

### Personal Filament Library, Printed Stock & Transparent Quoting
- **Visual Swatch Catalog**: Filterable by material (`PLA`, `PETG`, `ABS`, `TPU`, `ASA`), finish, and live stock status (`In Stock`, `Low Stock`, `Out of Stock`), with one-click **"Quote with Color"**.
- **Printed Stock (Ready-to-Ship Storage)**: Public catalog of finished, in-stock prints with category filters, in-stock toggle, multi-color or photo previews, dimensions, selling price (`NT$`), live quantity badges, and one-click **Copy Order Inquiry** (while keeping internal manufacturing costs and storage bin locations private in Admin Studio).
- **Weighted Per-Color AMS Purge, Flush Multiplier & Dynamic Prime Tower**: Every color swap is charged to the **incoming** filament at **its own price per kg**, scaled by a color-transition flush factor (dark → light flushes ≈ 1.8–2.2× vs. ≈ 0.45–0.65× light → dark; swap time scales with flush volume, averaging ~75 s on Bambu A1 AMS lite) and an Admin-configurable **Flush Multiplier** (`0.2–2.5`, default `1.0`, matching Bambu Studio's global flushing volume multiplier). The **prime tower** (`35 mm` width + `3 mm` brim = `41 mm`, `45 mm³` per swap + sparse support shell up to the last color-change layer) is dynamically sized in both mass and bed footprint — and disabled automatically in **By Object** mode. Embedded flush and prime-tower mass is always itemized cleanly even on single-copy sliced `.3mf` jobs without double-charging.
- **Bambu Lab A1 Hardware Guardrails**: Automatic live warnings when customers select **TPU** (incompatible with AMS lite — external spool only), **Glow-in-the-dark / fluorescent filaments** (abrasive, incompatible with AMS lite, and requires a `≥ 0.4 mm` hardened steel nozzle — flags `0.2 mm` nozzle selections), **ABS / ASA** (open-frame warping warning), or **mixed polymers** (e.g., PLA + PETG).
- **Same-Plate Packing & Plate Consolidation (Bambu A1 Rules)**: Uses 2D grid / shelf packing with 0°/90° rotation against the `252 × 252 mm` usable bed (`4 mm` spacing in **By Layer**, reserving the prime tower corner; `73 mm` toolhead clearance and `25 mm` X-gantry rod height limit in **By Object**). When multiple copies fit on one plate in By Layer mode, filament swaps, flush waste, prime tower, and heat-up overhead stay **per plate** rather than multiplying per copy (including carving out embedded purge & swap time from sliced `.3mf` and MakerWorld metrics). Multi-plate `.3mf` projects that fit on fewer plates can also be consolidated and re-quoted.
- **Promo Codes / Coupons**: Customers can enter a promo code in the quote panel. Codes are validated **server-side only** (percent or fixed NT$ off, optional minimum order, max discount cap and expiry date); the coupon list never appears in the public catalog. Coupons can also **waive selected charges**: core costs (machine time & wear, prep/setup fee, failure-rate buffer, studio margin) and any extra fee or provider-controlled add-on (e.g. sanding, packaging upgrade). The waived charge is removed from the full pricing chain, including its failure-buffer and margin share; filament and electricity are always charged. Demo codes: `WELCOME10` (10% off, min NT$150, cap NT$150), `FRIEND50` (NT$50 off orders ≥ NT$250) and `FREEFINISH` (waives fine sanding + packaging upgrade).
- **Spool Inventory Alerts**: Checks required filament weight (including AMS purge waste) against private spool balances and warns when a print exceeds remaining grams.
- **Transparent Price Breakdown**: Computes material cost, AMS purge waste, electricity, machine wear/depreciation, setup fee, custom extra fees, failure-rate buffer, studio margin, and minimum order floor — with one-click **Copy Summary** (formatted for Line, Discord, email) and **Print / Save PDF**.
- **Mobile-First & Bilingual**: Compact mobile header, 4-tab bottom navigation bar, sticky live quote dock, card-based Admin tables, and built-in **English / Traditional Chinese (`繁體中文`)** toggle.

### Password-Protected Admin Studio (Private D1 DB)
- **Filaments & Spools**: Full CRUD with color picker, material/finish, private cost per kg, remaining grams progress bars, and quick `-50g` / `Refill` buttons.
- **Printed Storage Inventory**: Manage finished ready-to-ship prints with selling price, private internal cost & profit margin, private shelf/bin location, stock quantity (`-1` / `+1` buttons), photo URL or direct photo upload, and public visibility toggle.
- **Printer & Pricing Rules**: Customize printer name, build volume (`X/Y/Z mm`), average wattage, electricity rate, machine hourly rate, setup fee, waste %, failure buffer %, profit margin %, minimum order price, AMS purge base grams & **Flush Multiplier** (`0.2–2.5`), and public breakdown visibility.
- **Provider-Controlled Print Parameters & Add-ons**: Create custom dropdown selectors (e.g., Nozzle Size `0.4mm / 0.2mm +extra`, Build Plate Texture, Packaging) and paid toggle add-ons (e.g., Top Surface Ironing) with fixed or percentage surcharges and print-time multipliers.
- **Extra Fee Rules**: Configure automatic surcharges (always, supports enabled, AMS multicolor, large prints) or customer-selectable services (rush queue, sanding/finishing).
- **Coupons**: Create, edit, enable/disable and delete promo codes (percent or fixed amount, minimum order, max discount, expiry date, add-ons to waive, private notes).

---

## Architecture

```text
[Visitor Browser]
  ├─ Parses STL / 3MF / OBJ / ZIP locally (Three.js + JSZip — files never uploaded)
  ├─ GET  /api/catalog            ──► Public filament swatches, printed stock & selectable controls
  │                                   (hides spool costs, remaining grams, margins, hidden fees & bin locations)
  ├─ POST /api/quote              ──► Sends geometry or slicer metrics (+ optional couponCode);
  │                                   Worker calculates quote & validates coupons server-side
  ├─ POST /api/makerworld/inspect ──► Parses MakerWorld URL & safely checks public metadata
  └─ /api/admin/*                 ──► Protected by HMAC-SHA256 bearer token (ADMIN_PASSWORD secret)
```

| Layer | Hosting | Cost | Visibility |
| --- | --- | --- | --- |
| Frontend (`src/`) | **GitHub Pages** | Free forever | Public |
| API & Database (`worker/`) | **Cloudflare Workers + D1** | Free tier (no credit card, 100k req/day) | **Private** |

---

## Local Development

Running `npm run dev` starts Vite alongside a built-in Node SQLite bridge ([server/localApiPlugin.ts](./server/localApiPlugin.ts)) that executes the exact same Cloudflare Worker API locally against `.local-db/chroma-quote.sqlite` (gitignored):

```bash
git clone https://github.com/joyao/chroma-quote.git
cd chroma-quote
npm install
npm run dev
```

- Open `http://localhost:5173`
- Default local Admin Studio password: `chroma-dev-admin` (override via `ADMIN_PASSWORD=... npm run dev`)

---

## Deploy Your Own Instance (Free)

Anyone can fork this repository and launch their own private-database instance in ~5 minutes:

### Step 1 — Deploy the Private Cloudflare Worker + D1 Database

1. Fork this repository on GitHub and clone your fork.
2. Install Wrangler dependencies and sign in to a free Cloudflare account (no credit card required):

   ```bash
   cd worker
   npm install
   npx wrangler login
   ```

3. Create your private D1 SQLite database:

   ```bash
   npx wrangler d1 create chroma-quote-db
   ```

   Copy the `database_id` from the output into `worker/wrangler.toml` (replacing `REPLACE_WITH_YOUR_D1_DATABASE_ID`). Also update `ALLOWED_ORIGINS` in `worker/wrangler.toml` to include your GitHub Pages origin (e.g. `https://<your-username>.github.io`).

4. Apply the schema migrations and initial seed data to your remote D1 database:

   ```bash
   npx wrangler d1 migrations apply chroma-quote-db --remote
   ```

5. Set your encrypted Admin secrets (never committed to Git):

   ```bash
   npx wrangler secret put ADMIN_PASSWORD
   npx wrangler secret put TOKEN_SECRET
   ```
   - `ADMIN_PASSWORD`: The password you will use to sign into **Admin Studio**.
   - `TOKEN_SECRET`: Any long random string (32+ characters) used to sign admin session tokens.

6. Deploy the Worker:

   ```bash
   npx wrangler deploy
   ```

   Copy your deployed Worker URL (e.g. `https://chroma-quote-api.<your-subdomain>.workers.dev`) and verify `<YOUR_WORKER_URL>/api/health` returns `{"ok":true,...}`.

### Step 2 — Enable GitHub Pages for the Public Frontend

1. In your forked GitHub repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Go to **Settings → Secrets and variables → Actions → Variables** and add a repository variable:
   - **Name**: `VITE_API_BASE_URL`
   - **Value**: Your deployed Worker URL (e.g. `https://chroma-quote-api.<your-subdomain>.workers.dev`, with no trailing slash).
3. Push to `main` (or manually run **Deploy ChromaQuote to GitHub Pages** in the **Actions** tab).

> **Tip:** Before `VITE_API_BASE_URL` is configured, the frontend automatically runs in **Local Demo Mode** using browser `localStorage` so you can preview the UI immediately.

### Step 3 — Customize Your Studio

Open your live site, switch to **Admin Studio**, sign in with your `ADMIN_PASSWORD`, and update:
- Your **printer specs** (model name, build volume, wattage, hourly rate, setup fee, margin, minimum order)
- Your **personal filament catalog** (colors, finishes, real spool purchase costs, remaining grams, AMS slots)
- Your **ready-to-ship printed stock** (prices, private costs, shelf locations, stock quantities)
- Your **custom print controls & extra fee rules**
- Your **promo codes** (disable or delete the demo `WELCOME10` / `FRIEND50` / `FREEFINISH` codes if you don't want them)

---

## Project Structure

```text
chroma-quote/
├── shared/                   # Shared TypeScript contracts, pricing engine & MakerWorld URL parser
│   ├── types.ts
│   ├── pricing.ts
│   ├── makerworld.ts
│   └── defaultData.ts
├── src/                      # Public React + Vite + Three.js frontend (Vanilla CSS)
│   ├── components/
│   │   ├── Header.tsx        # Desktop header + 4-tab mobile bottom navigation
│   │   ├── Viewport3D.tsx    # Interactive Three.js preview (per-component & per-layer shaders)
│   │   ├── PlateLayoutMiniMap.tsx # 2D top-down Bambu A1 build plate layout & prime tower mini-map
│   │   ├── QuoteView.tsx     # 3D File / ZIP / MakerWorld quoting & breakdown
│   │   ├── CatalogView.tsx   # Visual filament swatch library
│   │   ├── PrintedStockView.tsx # Ready-to-ship printed storage & pricing catalog
│   │   └── AdminView.tsx     # Private DB management studio
│   ├── lib/
│   │   ├── meshParser.ts     # STL, OBJ, 3MF (incl. Bambu slice_info.config, G-code & thumbnails), and ZIP parser
│   │   ├── bookmarklet.ts    # 1-click MakerWorld bookmarklet & shareable URL builder
│   │   └── api.ts            # Typed API client with local demo fallback
│   ├── i18n/translations.ts  # English & Traditional Chinese dictionary
│   └── styles/index.css      # Responsive studio design system & print stylesheet
├── worker/                   # Private Cloudflare Worker + D1 SQLite backend
│   ├── wrangler.toml
│   ├── migrations/           # 0001_init.sql .. 0009_ams_flush_multiplier.sql
│   └── src/index.ts
├── server/localApiPlugin.ts  # Local Node SQLite bridge for Vite dev server
└── .github/workflows/        # Automated GitHub Pages deployment
```

---

## Contributing

Issues and pull requests are welcome! Feel free to open an issue for feature ideas (such as multi-currency support, additional slicer metadata parsers, or new printer presets).

## License

MIT — see [LICENSE](./LICENSE).
