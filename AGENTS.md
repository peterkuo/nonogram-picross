# nonogram-picross 專案規則

此為獨立的 GitHub Pages 靜態 Web App（Top 100 公投榜 #025｜數織邏輯繪圖 Nonogram）。先讀全域指示指定的共用庫，或相鄰的 `../webapp-kit/AGENTS.md` 及其共用章節。無法存取時讀 [完整規則快照](docs/WEBAPP-RULES.md)。本專案例外優先，使用繁體中文（台灣）。

- 每次施工先依共用開工流程檢查規範更新，再依序讀本專案的 `README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md`（必讀第一、二層且絕不擅改真人原話與憲法）、`docs/RIGHTS.md` 與 Git 工作區；預設嚴格隔離不讀其他專案。
- 核心驗證指令：`node tools/prepare-preview.mjs`、`node --test tools/verify.mjs`、`node ../webapp-kit/tools/stability-lint.mjs nonogram-picross`。
- 本專案屬「成果／互動／帶參數設定型 App」（R053）：分享按鈕置於主頁工具列與過關橫幅，並遵守 R102 防破梗（未破關前分享與 `#c=` 連結不得明文洩漏答案或作品名稱）。
- 本專案屬 (C) 可泛化工具（非硬法規／硬地區限定），公開清單不加 `data-region` 硬地區標記。
- 內建關卡紅線：所有內建關卡必先通過 `nonogram-core.js` 的 `analyzePuzzle()` 驗證為 `pureLogic: true`（100% 純線段推演唯一解，免猜測）。
- `version.js` 嚴格保持 `v001` 格式；試作期 `Beta` 標記僅透過 `app.js` 的 `IS_BETA` 呈現於頁首 `#version`（`v001 · Beta`）。
- 嚴守新 App 首發 GH 單線解耦：本機提交後交由常駐窗口「GH 發布員」單線建倉、推送與投遞 `directory-queue`。
- `tools/offline.mjs`、`tools/history.mjs`、`tools/verify.mjs` 已精確放行 R042 `otherApps` 連結與意見許願箱 `feedback` 連結；其餘外部 `href`/`src`、統計或驗證標籤仍一律禁止。

## 本專案特有需求

- 5×5 至 20×20 純邏輯無猜測數織謎題、零體力限制、零愛心懲罰、拖曳流暢填色／標叉、自動補 ×、零懲罰邏輯提示、自製關卡編輯器與 `#c=` Base64URL 無伺服器分享、一鍵 JSON 備份還原。
- 盤面 `.board-grid` 僅於繪圖操作區域內停用文字選取（防止觸控拖曳誤觸選字）；頁首、說明與所有其他文字維持原生自由選取複製。
