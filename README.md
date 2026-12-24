# ChromaQuote — 3D 列印個人色庫與即時估價系統

**ChromaQuote** 是一套專為個人 3D 列印工作室打造的**線材色庫、庫存管理與即時報價系統**。  
採用 **公開前端（GitHub Pages）+ 私有後端資料庫（Cloudflare Workers + D1 SQLite）** 架構——**永久免費、免綁信用卡**，同時將您的線材進價、剩餘克數、利潤率與額外加價規則完全隱藏在私有資料庫中，不對外公開原始資料。

---

## 核心功能 Features

- **瀏覽器端 3D 幾何解析**：支援 `.STL`（Binary / ASCII）、`.3MF`、`.OBJ`，完全於訪客瀏覽器內計算精準體積（$\text{cm}^3$）、表面積（$\text{cm}^2$）與外框尺寸（mm），模型檔案無須上傳伺服器。
- **MakerWorld 連結即時估價**：直接貼上 `makerworld.com` 模型連結（含 `#profileId`），自動擷取模型 ID、標題與公開配置資訊（若遇網站防護則無縫切換手動輸入頁面顯示之耗材克數與列印時間），手機免下載 `.3mf` 也能精準試算 NT$ 報價，並於複製估價單時自動附上原頁連結。
- **互動式 Three.js 3D 預覽與手機最佳化介面**：內建 **Bambu Lab A1 (AMS lite) 256 × 256 × 256 mm** 擬真底板與尺寸檢查，依實際線材色號與表面材質（`Matte`、`Glossy`、`Silk`、`Translucent`、`Sparkle`）即時著色渲染；手機端支援底部導覽列、即時浮動估價條與 2 欄色票瀏覽。
- **AMS 多色列印與沖洗料估算**：最多選擇 4 色模擬 AMS 多色分層預覽，自動計算換色沖洗廢料（g）、擦拭塔重量、換料耗時與多色處理費。
- **個人線材色庫與庫存警示**：支援材質 / 質感 / 庫存篩選，估價時自動比對私有資料庫中的線材剩餘克數，庫存不足時即時顯示短缺克數提醒。
- **透明 NT$ 報價與一鍵複製**：涵蓋線材、沖洗料、電費、機台折舊、上機整備費、私有資料庫額外加價、風險緩衝、利潤與最低接單價；支援一鍵複製 Line / Discord 估價單與列印 PDF，並內建 **繁體中文 / English** 雙語切換。
- **密碼保護私有管理後台（Admin Studio）**：
  - 管理線材色庫、每捲進價（NT$/kg）、剩餘克數（含快速 `-50g` 與補滿 1kg 按鈕）
  - 調整印表機尺寸、瓦數、電費、機台費率、良率緩衝、利潤率與 AMS 參數
  - 自訂 **列印參數與加值控制（Print Controls & Add-ons）**：可自由新增/編輯客戶在「列印參數與加值項目」看到的下拉選單（如 A1 快拆噴嘴 `0.4mm / 0.2mm +NT$ 120`、底板紋理、防撞紙盒包裝）與開關加值項（如頂面熨燙），並可為每個選項設定固定金額（NT$）、百分比（%）與工時倍率
  - 自訂 **額外加價規則（Extra Fees）**：支援固定金額（NT$）或百分比（%），可設為自動觸發（每筆自動、啟用支撐、AMS 多色、長時程大件）或客戶可勾選加購項目（如 24h 急件、手工打磨）

---

## 架構說明 Architecture (Public Frontend + Private Free DB)

```text
[Visitor Browser]
   ├─ 解析 STL / 3MF / OBJ (Three.js + JSZip，檔案留在本機)
   ├─ GET  /api/catalog  ──► 僅回傳公開色庫與庫存狀態（隱藏成本、剩餘克數、利潤與隱藏加價）
   ├─ POST /api/quote    ──► 傳送模型幾何參數，由私有 Worker 讀取 D1 規則試算 NT$ 報價
   └─ /api/admin/*       ──► 需通過 ADMIN_PASSWORD 簽發之 HMAC Token 才可讀寫私有 D1 資料表
```

| 元件 | 託管方案 | 費用 | 可見性 |
| --- | --- | --- | --- |
| 靜態前端 (`src/`) | **GitHub Pages** | 永久免費 | 公開（任何人皆可上傳模型估價） |
| API 與私有資料庫 (`worker/`) | **Cloudflare Workers + D1** | 永久免費（免信用卡，100k req/日） | **私有**（成本、剩餘克數、加價規則皆藏於 D1） |

---

## 本機開發 Local Development

本機啟動 `npm run dev` 時，Vite 會透過內建 SQLite 橋接器（`.local-db/chroma-quote.sqlite`）自動執行與正式環境完全相同的 Worker API：

```bash
npm install
npm run dev
```

- 瀏覽器開啟 `http://localhost:5173`
- 本機開發預設管理員密碼：`chroma-dev-admin`（可透過環境變數 `ADMIN_PASSWORD` 覆蓋）

---

## 免費上線部署指南 Free Production Deployment

### 1. 部署私有後端 API 與 D1 資料庫（Cloudflare Workers 免費方案）

```bash
cd worker
npm install

# 1) 登入 Cloudflare（免費帳號，無須信用卡）
npx wrangler login

# 2) 建立私有 D1 SQLite 資料庫，並將回傳的 database_id 貼入 worker/wrangler.toml
npx wrangler d1 create chroma-quote-db

# 3) 套用資料表結構與初始範例資料至遠端 D1
npx wrangler d1 migrations apply chroma-quote-db --remote

# 4) 設定私有管理員密碼（絕不寫入 Git 儲存庫）
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put TOKEN_SECRET

# 5) 部署 Worker，記下回傳的網址（例如 https://chroma-quote-api.<帳號>.workers.dev）
npx wrangler deploy
```

> 若您的前端使用自訂網域，請一併更新 `worker/wrangler.toml` 中的 `ALLOWED_ORIGINS`。

### 2. 啟用 GitHub Pages 公開前端

1. 前往本 GitHub Repo 的 **Settings → Pages**，將 **Source** 設為 **GitHub Actions**。
2. 前往 **Settings → Secrets and variables → Actions → Variables**，新增一個 Repository Variable：
   - Name: `VITE_API_BASE_URL`
   - Value: 您的 Cloudflare Worker 網址（例如 `https://chroma-quote-api.<帳號>.workers.dev`，末尾不加 `/`）
3. 推送至 `main` 或於 **Actions** 手動觸發 **Deploy ChromaQuote to GitHub Pages**，即可完成上線！

> 在設定 `VITE_API_BASE_URL` 之前，GitHub Pages 前端會自動進入「本機展示模式（Local Demo Mode）」，方便先預覽介面與 3D 互動功能。
