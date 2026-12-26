# nonogram-picross 交接紀錄

> **狀態：本機已驗收提交，待 GH 發布員單線建倉與 Pages 發布**

## 目標與使用情境

- 9 人陪審團公投榜 #025｜對標 Nonogram.com / Picture Cross。
- 80/20 純淨核心：徹底移除體力值限制、猜錯扣愛心與廣告，提供 **5×5 至 20×20 純邏輯免猜測關卡**、拖曳填色／標叉、隨機純邏輯題、自製關卡編輯器與 `#c=` 無伺服器分享連結、JSON 備份還原。
- 主要裝置：全裝置 RWD（行動優先 390×844 與桌面 1280×800 雙均衡排版）。

## 施工前查核與適用條件

- 查核日期：2026-12-26（已讀取 `webapp-kit/AGENTS.md`、`START.md`、`design.md`、`languages.md`、`legal.md`、`publishing.md`、`docs/TASTE.md`）。
- 裝置與硬體：全裝置純觸控／滑鼠／鍵盤；無需麥克風、鏡頭、大型 AI 模型或 COOP/COEP。
- 地區分類：(C) 可泛化工具（不標記 `data-region`）。
- R053 分享歸類：成果／互動／帶參數設定型 → 主頁工具列與過關橫幅提供分享按鈕，遵守 R102 防破梗。
- 預覽編號：`v001`（`version.js` 嚴格保持 `const RELEASE = 'v001';`，頁首低調顯示 `v001 · Beta`）。
- 歷史版本：`history/index.json` 為 `[]`（首版尚無舊版）。
- 統計：GoatCounter `https://taione.goatcounter.com/count`，限定 `https://peterkuo.github.io/nonogram-picross/` 及其 `index.html`，不夾帶 `#c=` 或參數。
- 意見許願箱：`#feedback` 指向 `https://peterkuo.github.io/webApps/feedback/?app=nonogram-picross&lang=en`（執行期動態附加 `&v=v001&lang=<lang>`），已列入離線與歷史白名單。
- 公開清單 18 語系名稱：已於 `tools/directory-names.json` 全數填妥（繁中：`數織邏輯繪圖`、英文：`Nonogram`）。

## 檔案分工與資料保存

- `nonogram-core.js`：純邏輯 DP 線段推演求解器、唯一解驗證、提示引擎、Base64URL `#c=` 編解碼、隨機純邏輯生成器、14 道內建驗證關卡（5×5×4、10×10×5、15×15×3、20×20×2）。
- `app.js`：UI 狀態機、Pointer Events 拖曳塗色（軟鎖軸）、Undo/Redo、自製編輯器、關卡庫、分享、JSON 備份還原、`localStorage`（`nonogram-picross:v1`，`schemaVersion: 1`）安全包裝。
- `locales.js`：完整 18 語系框架（`en`、`zh-TW`、`zh-CN`、`ja` 等全欄位完整，零缺漏）。
- `style.css`：無印風和紙 Design Tokens、RWD 雙欄／手機大拇指熱區、RTL、`prefers-reduced-motion`。
- `tools/icons.mjs`：自製黛綠松底 4×4 數織棋盤 PNG 圖示（180/192/512）。
- `offline.html`：由 `node tools/prepare-preview.mjs` 建置之零外部依賴離線單檔。

## GitHub 發布規格（待 GH 發布員單線處理）

- **預計儲存庫**：`peterkuo/nonogram-picross`（Public，分支 `main`，Pages 來源 `main` 根目錄）
- **預計正式網址**：`https://peterkuo.github.io/nonogram-picross/`
- **預計公開目錄標籤**：`Beta`（轉正式版前須依規範通過 5 角色黑盒假人驗貨）
- **預計英文 About**：`Pure-logic Nonogram / Picross puzzles (5×5 to 20×20) with drag painting, zero hearts, custom editor, and offline support.`
- **本機狀態**：已完成本機 `git init -b main` 與首次乾淨提交（嚴守 GH 單線解耦，尚未建倉、尚未 push、尚未寫入 `webApps`）。

## 已測項目與結果

- `node tools/prepare-preview.mjs`：PASS（產出 `v001` 與 `offline.html`）。
- `node --test tools/verify.mjs`：**20 / 20 PASS**（含 14 關純邏輯唯一解驗證、URL Hash 往返、提示與誤填偵測、18 語系完整性、GoatCounter 隔離、雙軌 SW 快取、離線單檔白名單、歷史封存防線）。
- `node ../webapp-kit/tools/stability-lint.mjs nonogram-picross`：**PASS（0 error, 0 warn）**。
- 無頭 Chrome CDP 實機渲染煙霧測試：
  - 69 個 HTML ID 唯一、0 寫死根路徑。
  - 桌面 `1280×800` 與手機 `390×844`：0 水平溢位、0 被遮擋／裁切控件、0 `console.error` / `pageerror` / HTTP ≥ 400。
  - 核心互動實測：`heart-5` 提示與真實滑鼠點擊破關（`100%` + `winBanner` 揭曉「愛心」）、`zh-TW`/`de`/`ar`（RTL）切換無溢位、20×20 `castle-20` 桌面與手機 0 溢位、自製編輯器即時純邏輯驗證、`#c=` 分享連結破關前不破梗、損毀 `localStorage` 自動降級、`file://` 實開 `offline.html` 正常。
  - 截圖肉眼檢視：已修正 `.editor-bar[hidden]` 隱藏規則與過關時單一視覺焦點（`is-solved` 弱化「填色」鍵），復測與復拍均已通過。
- Local 清單：`catalog.mjs --add nonogram-picross` 與 `--refresh` 登記完成。

## 待實機與下一步

- 待 GH 發布員單線執行 `gh repo create`、推送 `main`、啟用 Pages、線上驗收與投遞 `directory-queue`。
- 待實機驗收項目：iPhone Safari / Android Chrome 手指拖曳繪製手感與 20×20 縮放捲動、主畫面安裝與手動更新、轉正前 5 角色黑盒假人驗貨（Persona QA）。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-26T13:07:42.940Z
- **GitHub 儲存庫**：https://github.com/peterkuo/nonogram-picross（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/nonogram-picross/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs nonogram-picross --sync --queue` 投遞至 `webApps` 待合批收錄。
