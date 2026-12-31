'use strict';

const IS_BETA = true;
const STORAGE_KEY = 'nonogram-picross:v1';
const SCHEMA_VERSION = 1;
const LANG_KEY = 'nonogram-picross:lang';

// Exposed globally so site.js avoids reloading over active work
let currentSessionModified = false;
function hasActiveWork() {
  return currentSessionModified;
}

const builtins = NonogramCore.getBuiltinPuzzles();

const DEFAULT_PREFS = {
  autoCross: true,
  autoCheck: true,
  colorReveal: true
};

function safeReadStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function loadStore() {
  const empty = {
    schemaVersion: SCHEMA_VERSION,
    prefs: { ...DEFAULT_PREFS },
    progress: {},
    solved: {},
    customs: [],
    lastPuzzleId: builtins[0].id
  };
  const raw = safeReadStorage(STORAGE_KEY);
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return empty;
    return {
      schemaVersion: SCHEMA_VERSION,
      prefs: {
        autoCross: typeof parsed.prefs?.autoCross === 'boolean' ? parsed.prefs.autoCross : true,
        autoCheck: typeof parsed.prefs?.autoCheck === 'boolean' ? parsed.prefs.autoCheck : true,
        colorReveal: typeof parsed.prefs?.colorReveal === 'boolean' ? parsed.prefs.colorReveal : true
      },
      progress: parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : {},
      solved: parsed.solved && typeof parsed.solved === 'object' ? parsed.solved : {},
      customs: Array.isArray(parsed.customs) ? parsed.customs.filter(c => c && typeof c.code === 'string' && typeof c.id === 'string') : [],
      lastPuzzleId: typeof parsed.lastPuzzleId === 'string' ? parsed.lastPuzzleId : builtins[0].id
    };
  } catch {
    return empty;
  }
}

let store = loadStore();

function saveStore() {
  safeWriteStorage(STORAGE_KEY, JSON.stringify(store));
}

function resolveInitialLanguage() {
  const params = new URLSearchParams(location.search);
  const urlLang = matchLanguage(params.get('lang'));
  if (urlLang) return urlLang;
  const saved = matchLanguage(safeReadStorage(LANG_KEY));
  if (saved) return saved;
  return detectLanguage(navigator.languages, navigator.language);
}

let lang = resolveInitialLanguage();

function t(key, vars) {
  const dict = messages[lang] || messages.en;
  let str = dict[key] ?? messages.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll('{' + k + '}', String(v));
    }
  }
  return str;
}

// App runtime state
let mode = 'play'; // 'play' | 'edit'
let tool = 'fill'; // 'fill' | 'cross'
let currentPuzzle = null; // { id, w, h, grid, clues, color, names, source, title, pureLogic, code }
let board = new Int8Array(0); // 0 empty, 1 fill, -1 cross
let undoStack = [];
let redoStack = [];
let activeHint = null; // { type, r, c, axis, index, value }
let hoveredCell = null; // { r, c }
let elapsedSec = 0;
let timerHandle = null;
let timerRunning = false;
let solved = false;
let zoomFactor = 1;
let libFilter = 'all';
let clearConfirmUntil = 0;

// Editor state
let editorSize = 10;
let editorGrid = new Uint8Array(100);
let editorAnalysis = null;

// Drag painting state
let dragActive = false;
let dragPointerId = null;
let dragBrush = 1; // 1, -1, or 0
let dragBefore = null;
let dragChanged = false;
let dragStartAxis = null;
let dragStartCell = null;

// Elements
const els = {
  version: document.getElementById('version'),
  language: document.getElementById('language'),
  appTitle: document.getElementById('appTitle'),
  openLibrary: document.getElementById('openLibrary'),
  help: document.getElementById('help'),
  puzzleTitle: document.getElementById('puzzleTitle'),
  puzzleBadge: document.getElementById('puzzleBadge'),
  logicBadge: document.getElementById('logicBadge'),
  progressText: document.getElementById('progressText'),
  timerText: document.getElementById('timerText'),
  customEditorBar: document.getElementById('customEditorBar'),
  editorSize: document.getElementById('editorSize'),
  editorName: document.getElementById('editorName'),
  editorLogicStatus: document.getElementById('editorLogicStatus'),
  editorClear: document.getElementById('editorClear'),
  editorPlay: document.getElementById('editorPlay'),
  editorSave: document.getElementById('editorSave'),
  boardWrap: document.getElementById('boardWrap'),
  boardGrid: document.getElementById('boardGrid'),
  zoomStrip: document.getElementById('zoomStrip'),
  zoomOut: document.getElementById('zoomOut'),
  zoomIn: document.getElementById('zoomIn'),
  zoomLabel: document.getElementById('zoomLabel'),
  winBanner: document.getElementById('winBanner'),
  winTitle: document.getElementById('winTitle'),
  winSub: document.getElementById('winSub'),
  winShare: document.getElementById('winShare'),
  winNext: document.getElementById('winNext'),
  toolFill: document.getElementById('toolFill'),
  toolCross: document.getElementById('toolCross'),
  btnUndo: document.getElementById('btnUndo'),
  btnHint: document.getElementById('btnHint'),
  btnShare: document.getElementById('btnShare'),
  sideNewRandom: document.getElementById('sideNewRandom'),
  sideCreate: document.getElementById('sideCreate'),
  sideRedo: document.getElementById('sideRedo'),
  sideRestart: document.getElementById('sideRestart'),
  hintBanner: document.getElementById('hintBanner'),
  libraryDialog: document.getElementById('libraryDialog'),
  puzzleList: document.getElementById('puzzleList'),
  libRandom5: document.getElementById('libRandom5'),
  libRandom10: document.getElementById('libRandom10'),
  libRandom15: document.getElementById('libRandom15'),
  libCreate: document.getElementById('libCreate'),
  helpDialog: document.getElementById('helpDialog'),
  prefAutoCross: document.getElementById('prefAutoCross'),
  prefAutoCheck: document.getElementById('prefAutoCheck'),
  prefColorReveal: document.getElementById('prefColorReveal'),
  btnExportJson: document.getElementById('btnExportJson'),
  btnImportJson: document.getElementById('btnImportJson'),
  importJsonInput: document.getElementById('importJsonInput'),
  btnClearData: document.getElementById('btnClearData'),
  feedback: document.getElementById('feedback'),
  toast: document.getElementById('toast'),
  errorEscape: document.getElementById('errorEscape'),
  errorReload: document.getElementById('errorReload')
};

// Toast (Top Layer popover="manual" with Undo button support, R098/R099)
let toastTimer = null;
function showToast(msg, actionLabel, onAction, duration = 2000) {
  const el = els.toast;
  if (!el) return;
  clearTimeout(toastTimer);
  el.replaceChildren();
  const span = document.createElement('span');
  span.textContent = msg;
  el.appendChild(span);
  if (actionLabel && onAction) {
    el.style.pointerEvents = 'auto';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = actionLabel;
    btn.style.marginInlineStart = '10px';
    btn.style.minHeight = '32px';
    btn.style.padding = '2px 10px';
    btn.style.background = '#f4f1ea';
    btn.style.color = '#263029';
    btn.style.fontWeight = '600';
    btn.style.borderRadius = '999px';
    btn.addEventListener('click', () => {
      onAction();
      hideToast();
    });
    el.appendChild(btn);
  } else {
    el.style.pointerEvents = 'none';
  }
  try {
    if (typeof el.showPopover === 'function') {
      if (!el.matches(':popover-open')) el.showPopover();
    } else {
      el.classList.add('show');
    }
  } catch {
    el.classList.add('show');
  }
  toastTimer = setTimeout(hideToast, duration);
}

function hideToast() {
  clearTimeout(toastTimer);
  const el = els.toast;
  if (!el) return;
  try {
    if (typeof el.hidePopover === 'function' && el.matches(':popover-open')) el.hidePopover();
  } catch { /* ignore */ }
  el.classList.remove('show');
}

// Language selector & dynamic i18n
function populateLanguageSelect() {
  els.language.replaceChildren();
  const autoOpt = document.createElement('option');
  autoOpt.value = '';
  autoOpt.textContent = t('auto');
  els.language.appendChild(autoOpt);
  for (const [code, dict] of Object.entries(messages)) {
    const opt = document.createElement('option');
    opt.value = code;
    opt.textContent = dict.name || code;
    els.language.appendChild(opt);
  }
  const saved = matchLanguage(safeReadStorage(LANG_KEY));
  els.language.value = saved || '';
}

function applyTranslations() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t('appName');
  els.version.textContent = IS_BETA ? RELEASE + ' · Beta' : RELEASE;

  for (const node of document.querySelectorAll('[data-text]')) {
    const key = node.dataset.text;
    if (key) node.textContent = t(key);
  }
  for (const node of document.querySelectorAll('[data-placeholder]')) {
    const key = node.dataset.placeholder;
    if (key) node.setAttribute('placeholder', t(key));
  }
  els.help.setAttribute('aria-label', t('help'));
  const closeBtn = document.getElementById('close');
  if (closeBtn) closeBtn.setAttribute('aria-label', t('close'));
  const closeLib = document.getElementById('closeLibrary');
  if (closeLib) closeLib.setAttribute('aria-label', t('close'));
  const autoOpt = els.language.querySelector('option[value=""]');
  if (autoOpt) autoOpt.textContent = t('auto');
  if (els.feedback) {
    els.feedback.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?app=nonogram-picross&v=' +
      encodeURIComponent(RELEASE) + '&lang=' + encodeURIComponent(lang));
  }
  if (currentPuzzle) updateHeaderMeta();
  if (mode === 'edit') updateEditorStatus();
  if (els.libraryDialog.open) renderLibrary();
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return String(m).padStart(2, '0') + ':' + String(rem).padStart(2, '0');
}

function startTimer() {
  if (timerRunning || solved || mode !== 'play') return;
  timerRunning = true;
  clearInterval(timerHandle);
  timerHandle = setInterval(() => {
    if (!document.hidden && !solved && mode === 'play') {
      elapsedSec++;
      els.timerText.textContent = formatTime(elapsedSec);
    }
  }, 1000);
}

function stopTimer() {
  timerRunning = false;
  clearInterval(timerHandle);
  timerHandle = null;
}

function puzzleDisplayName(puzzle, reveal) {
  if (!puzzle) return '—';
  if (puzzle.source === 'custom') {
    if (reveal && puzzle.title) return puzzle.title;
    return t('customHiddenTitle');
  }
  if (puzzle.source === 'random') {
    return t('randomTitle');
  }
  if (!reveal && !store.solved[puzzle.id]) {
    // Keep slight mystery or show title? Built-ins are classic Picross gallery names,
    // revealing after solve makes solving even more rewarding!
    return '#' + (builtins.findIndex(b => b.id === puzzle.id) + 1) + ' · ' + puzzle.w + '×' + puzzle.h;
  }
  return puzzle.names?.[lang] || puzzle.names?.en || puzzle.title || puzzle.id;
}

function saveCurrentProgress() {
  if (!currentPuzzle || mode !== 'play' || currentPuzzle.source === 'draft') return;
  if (solved) {
    delete store.progress[currentPuzzle.id];
  } else {
    store.progress[currentPuzzle.id] = {
      board: Array.from(board),
      elapsed: elapsedSec
    };
  }
  store.lastPuzzleId = currentPuzzle.id;
  saveStore();
}

function computeProgressPercent() {
  if (!currentPuzzle) return 0;
  let totalTarget = 0;
  let matched = 0;
  for (let i = 0; i < currentPuzzle.grid.length; i++) {
    if (currentPuzzle.grid[i] === 1) {
      totalTarget++;
      if (board[i] === 1) matched++;
    }
  }
  if (totalTarget === 0) return 0;
  return Math.round((matched / totalTarget) * 100);
}

function updateHeaderMeta() {
  if (mode === 'edit') {
    els.puzzleTitle.textContent = t('createCustom');
    els.puzzleBadge.textContent = editorSize + '×' + editorSize;
    els.logicBadge.hidden = true;
    els.progressText.textContent = editorGrid.reduce((a, b) => a + b, 0) + '/' + (editorSize * editorSize);
    els.timerText.textContent = 'EDIT';
    return;
  }
  const showName = solved || Boolean(store.solved[currentPuzzle.id]);
  els.puzzleTitle.textContent = puzzleDisplayName(currentPuzzle, showName);
  els.puzzleBadge.textContent = currentPuzzle.w + '×' + currentPuzzle.h;
  els.logicBadge.hidden = false;
  if (currentPuzzle.pureLogic !== false) {
    els.logicBadge.textContent = t('pureLogicTag');
    els.logicBadge.classList.remove('is-warn');
  } else {
    els.logicBadge.textContent = t('ambiguousTag');
    els.logicBadge.classList.add('is-warn');
  }
  els.progressText.textContent = (solved ? 100 : computeProgressPercent()) + '%';
  els.timerText.textContent = formatTime(elapsedSec);
}

function computeCellSizing(w, h, maxRowClues, maxColClues) {
  const wrapWidth = Math.max(240, (els.boardWrap.clientWidth || Math.min(window.innerWidth - 40, 620)) - 26);
  const availH = window.innerWidth <= 860 ? Math.max(260, window.innerHeight * 0.5) : Math.max(300, window.innerHeight * 0.58);
  const clueCols = Math.max(2, maxRowClues * 0.85 + 0.8);
  const clueRows = Math.max(2, maxColClues * 0.72 + 0.8);
  const byW = wrapWidth / (w + clueCols);
  const byH = availH / (h + clueRows);
  let base = Math.floor(Math.min(byW, byH));
  base = Math.max(15, Math.min(48, base));
  const cellPx = Math.round(base * zoomFactor);
  const clueFont = Math.max(10, Math.min(15, Math.round(cellPx * 0.42)));
  const rowClueW = Math.max(34, Math.ceil(maxRowClues * (clueFont * 0.92 + 4) + 12));
  const colClueH = Math.max(32, Math.ceil(maxColClues * (clueFont * 1.12) + 10));
  return { cellPx, clueFont, rowClueW, colClueH };
}

function getLineClueEvaluations() {
  const w = currentPuzzle.w;
  const h = currentPuzzle.h;
  const rowEval = [];
  const colEval = [];
  const rowBuf = new Int8Array(w);
  const colBuf = new Int8Array(h);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) rowBuf[c] = board[r * w + c];
    rowEval.push(NonogramCore.evaluateLineClues(rowBuf, currentPuzzle.clues.rows[r]));
  }
  for (let c = 0; c < w; c++) {
    for (let r = 0; r < h; r++) colBuf[r] = board[r * w + c];
    colEval.push(NonogramCore.evaluateLineClues(colBuf, currentPuzzle.clues.cols[c]));
  }
  return { rowEval, colEval };
}

function renderBoard() {
  const gridEl = els.boardGrid;
  gridEl.replaceChildren();

  if (mode === 'edit') {
    const n = editorSize;
    const { cellPx } = computeCellSizing(n, n, 1, 1);
    const editCell = Math.max(16, Math.min(46, Math.round(cellPx * 1.12)));
    gridEl.style.setProperty('--cell-size', editCell + 'px');
    gridEl.style.gridTemplateColumns = `repeat(${n}, var(--cell-size))`;
    gridEl.style.gridTemplateRows = `repeat(${n}, var(--cell-size))`;
    gridEl.classList.remove('is-solved', 'is-plain-reveal');
    els.zoomStrip.hidden = n < 15;
    els.zoomLabel.textContent = Math.round(zoomFactor * 100) + '%';

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const idx = r * n + c;
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-label', `${r + 1},${c + 1}`);
        if (editorGrid[idx] === 1) cell.classList.add('is-filled');
        if ((c + 1) % 5 === 0 && c < n - 1) cell.classList.add('is-major-right');
        if ((r + 1) % 5 === 0 && r < n - 1) cell.classList.add('is-major-bottom');
        if (c === n - 1) cell.classList.add('is-last-col');
        if (r === n - 1) cell.classList.add('is-last-row');
        gridEl.appendChild(cell);
      }
    }
    updateHeaderMeta();
    return;
  }

  if (!currentPuzzle) return;
  const { w, h, clues } = currentPuzzle;
  const maxRowClues = Math.max(...clues.rows.map(r => r.length));
  const maxColClues = Math.max(...clues.cols.map(c => c.length));
  const { cellPx, clueFont, rowClueW, colClueH } = computeCellSizing(w, h, maxRowClues, maxColClues);

  gridEl.style.setProperty('--cell-size', cellPx + 'px');
  gridEl.style.setProperty('--clue-font', clueFont + 'px');
  gridEl.style.setProperty('--puzzle-color', currentPuzzle.color || '#2f5a4a');
  gridEl.style.gridTemplateColumns = `${rowClueW}px repeat(${w}, var(--cell-size))`;
  gridEl.style.gridTemplateRows = `${colClueH}px repeat(${h}, var(--cell-size))`;
  gridEl.classList.toggle('is-solved', solved);
  gridEl.classList.toggle('is-plain-reveal', !store.prefs.colorReveal);

  els.zoomStrip.hidden = w < 15 && h < 15;
  els.zoomLabel.textContent = Math.round(zoomFactor * 100) + '%';

  const { rowEval, colEval } = getLineClueEvaluations();

  // Corner cell
  const corner = document.createElement('div');
  corner.className = 'corner-cell';
  corner.textContent = w + '×' + h;
  gridEl.appendChild(corner);

  // Column clues
  for (let c = 0; c < w; c++) {
    const colBox = document.createElement('div');
    colBox.className = 'col-clue';
    colBox.dataset.colClue = String(c);
    if ((c + 1) % 5 === 0 && c < w - 1) colBox.classList.add('clue-major-right');
    if (colEval[c].complete) colBox.classList.add('is-complete');
    else if (store.prefs.autoCheck && colEval[c].error) colBox.classList.add('is-error');
    if (activeHint && activeHint.axis === 'col' && activeHint.index === c) colBox.classList.add('is-hint');
    if (hoveredCell && hoveredCell.c === c && !solved) colBox.classList.add('is-active');
    clues.cols[c].forEach((num, idx) => {
      const span = document.createElement('span');
      span.className = 'clue-num';
      if (colEval[c].done[idx]) span.classList.add('is-done');
      span.textContent = String(num);
      colBox.appendChild(span);
    });
    gridEl.appendChild(colBox);
  }

  // Rows + cells
  for (let r = 0; r < h; r++) {
    const rowBox = document.createElement('div');
    rowBox.className = 'row-clue';
    rowBox.dataset.rowClue = String(r);
    if ((r + 1) % 5 === 0 && r < h - 1) rowBox.classList.add('clue-major-bottom');
    if (rowEval[r].complete) rowBox.classList.add('is-complete');
    else if (store.prefs.autoCheck && rowEval[r].error) rowBox.classList.add('is-error');
    if (activeHint && activeHint.axis === 'row' && activeHint.index === r) rowBox.classList.add('is-hint');
    if (hoveredCell && hoveredCell.r === r && !solved) rowBox.classList.add('is-active');
    clues.rows[r].forEach((num, idx) => {
      const span = document.createElement('span');
      span.className = 'clue-num';
      if (rowEval[r].done[idx]) span.classList.add('is-done');
      span.textContent = String(num);
      rowBox.appendChild(span);
    });
    gridEl.appendChild(rowBox);

    for (let c = 0; c < w; c++) {
      const idx = r * w + c;
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.r = String(r);
      cell.dataset.c = String(c);
      cell.setAttribute('role', 'gridcell');
      const v = board[idx];
      if (v === 1) cell.classList.add('is-filled');
      else if (v === -1) cell.classList.add('is-crossed');
      if ((c + 1) % 5 === 0 && c < w - 1) cell.classList.add('is-major-right');
      if ((r + 1) % 5 === 0 && r < h - 1) cell.classList.add('is-major-bottom');
      if (c === w - 1) cell.classList.add('is-last-col');
      if (r === h - 1) cell.classList.add('is-last-row');
      if (hoveredCell && !solved && (hoveredCell.r === r || hoveredCell.c === c)) {
        cell.classList.add('is-highlight');
      }
      if (activeHint && activeHint.r === r && activeHint.c === c) {
        cell.classList.add(activeHint.type === 'mistake' ? 'is-mistake-target' : 'is-hint-target');
      }
      gridEl.appendChild(cell);
    }
  }
  updateHeaderMeta();
  updateButtonsState();
}

function updateCellsVisualOnly() {
  if (mode === 'edit') {
    const n = editorSize;
    const cells = els.boardGrid.querySelectorAll('.cell');
    for (const cell of cells) {
      const idx = Number(cell.dataset.r) * n + Number(cell.dataset.c);
      cell.classList.toggle('is-filled', editorGrid[idx] === 1);
    }
    updateHeaderMeta();
    return;
  }
  const { w, h } = currentPuzzle;
  const cells = els.boardGrid.querySelectorAll('.cell');
  for (const cell of cells) {
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    const v = board[r * w + c];
    cell.classList.toggle('is-filled', v === 1);
    cell.classList.toggle('is-crossed', v === -1);
    cell.classList.toggle('is-highlight', Boolean(hoveredCell && !solved && (hoveredCell.r === r || hoveredCell.c === c)));
    cell.classList.toggle('is-hint-target', Boolean(activeHint && activeHint.type !== 'mistake' && activeHint.r === r && activeHint.c === c));
    cell.classList.toggle('is-mistake-target', Boolean(activeHint && activeHint.type === 'mistake' && activeHint.r === r && activeHint.c === c));
  }
  const { rowEval, colEval } = getLineClueEvaluations();
  for (const el of els.boardGrid.querySelectorAll('[data-row-clue]')) {
    const r = Number(el.dataset.rowClue);
    el.classList.toggle('is-complete', rowEval[r].complete);
    el.classList.toggle('is-error', !rowEval[r].complete && store.prefs.autoCheck && rowEval[r].error);
    el.classList.toggle('is-hint', Boolean(activeHint && activeHint.axis === 'row' && activeHint.index === r));
    el.classList.toggle('is-active', Boolean(hoveredCell && hoveredCell.r === r && !solved));
    const nums = el.querySelectorAll('.clue-num');
    nums.forEach((n, idx) => n.classList.toggle('is-done', rowEval[r].done[idx]));
  }
  for (const el of els.boardGrid.querySelectorAll('[data-col-clue]')) {
    const c = Number(el.dataset.colClue);
    el.classList.toggle('is-complete', colEval[c].complete);
    el.classList.toggle('is-error', !colEval[c].complete && store.prefs.autoCheck && colEval[c].error);
    el.classList.toggle('is-hint', Boolean(activeHint && activeHint.axis === 'col' && activeHint.index === c));
    el.classList.toggle('is-active', Boolean(hoveredCell && hoveredCell.c === c && !solved));
    const nums = el.querySelectorAll('.clue-num');
    nums.forEach((n, idx) => n.classList.toggle('is-done', colEval[c].done[idx]));
  }
  updateHeaderMeta();
  updateButtonsState();
}

function updateButtonsState() {
  els.toolFill.classList.toggle('is-active', tool === 'fill');
  els.toolFill.setAttribute('aria-pressed', String(tool === 'fill'));
  els.toolCross.classList.toggle('is-active', tool === 'cross');
  els.toolCross.setAttribute('aria-pressed', String(tool === 'cross'));
  els.btnUndo.disabled = undoStack.length === 0 || solved;
  els.sideRedo.disabled = redoStack.length === 0 || solved;
  els.btnHint.disabled = mode !== 'play' || solved;
}

function autoCrossSolvedLines() {
  if (!store.prefs.autoCross || mode !== 'play' || solved) return;
  const { w, h, clues } = currentPuzzle;
  const rowBuf = new Int8Array(w);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) rowBuf[c] = board[r * w + c];
    const ev = NonogramCore.evaluateLineClues(rowBuf, clues.rows[r]);
    if (ev.complete) {
      for (let c = 0; c < w; c++) {
        if (board[r * w + c] === 0) board[r * w + c] = -1;
      }
    }
  }
  const colBuf = new Int8Array(h);
  for (let c = 0; c < w; c++) {
    for (let r = 0; r < h; r++) colBuf[r] = board[r * w + c];
    const ev = NonogramCore.evaluateLineClues(colBuf, clues.cols[c]);
    if (ev.complete) {
      for (let r = 0; r < h; r++) {
        if (board[r * w + c] === 0) board[r * w + c] = -1;
      }
    }
  }
}

function checkSolved() {
  if (mode !== 'play' || solved) return;
  if (NonogramCore.isBoardSolved(currentPuzzle.w, currentPuzzle.h, board, currentPuzzle.clues.rows, currentPuzzle.clues.cols)) {
    solved = true;
    stopTimer();
    activeHint = null;
    currentSessionModified = false;
    // Cross remaining empty squares silently
    for (let i = 0; i < board.length; i++) if (board[i] === 0) board[i] = -1;
    // Record best time
    const prev = store.solved[currentPuzzle.id];
    const best = prev && prev.bestSec > 0 ? Math.min(prev.bestSec, elapsedSec) : elapsedSec;
    if (currentPuzzle.source !== 'draft') {
      store.solved[currentPuzzle.id] = { bestSec: best, at: new Date().toISOString() };
      delete store.progress[currentPuzzle.id];
      saveStore();
    }
    els.winBanner.hidden = false;
    const revealedName = puzzleDisplayName(currentPuzzle, true);
    els.winTitle.textContent = t('solvedStatus') + ' ' + revealedName;
    els.winSub.textContent = `${t('solvedTime')} ${formatTime(elapsedSec)} · ${t('bestTime')} ${formatTime(best)}`;
    els.hintBanner.textContent = t('solvedStatus') + ' ' + revealedName;
    renderBoard();
  }
}

function loadPuzzle(puzzle, options = {}) {
  mode = 'play';
  stopTimer();
  currentPuzzle = puzzle;
  solved = false;
  activeHint = null;
  hoveredCell = null;
  undoStack = [];
  redoStack = [];
  zoomFactor = 1;
  els.customEditorBar.hidden = true;
  els.winBanner.hidden = true;

  const total = puzzle.w * puzzle.h;
  board = new Int8Array(total);
  const saved = !options.fresh ? store.progress[puzzle.id] : null;
  if (saved && Array.isArray(saved.board) && saved.board.length === total) {
    for (let i = 0; i < total; i++) {
      const v = saved.board[i];
      board[i] = v === 1 || v === -1 ? v : 0;
    }
    elapsedSec = Number.isFinite(saved.elapsed) ? saved.elapsed : 0;
    currentSessionModified = board.some(v => v !== 0);
  } else {
    elapsedSec = 0;
    currentSessionModified = false;
  }

  els.hintBanner.textContent = t('hintIdle');
  renderBoard();
  if (puzzle.source !== 'draft') {
    store.lastPuzzleId = puzzle.id;
    saveStore();
  }
  startTimer();
}

function openBuiltinById(id) {
  const found = builtins.find(p => p.id === id);
  if (found) {
    loadPuzzle({ ...found, source: 'builtin', pureLogic: true });
    return true;
  }
  return false;
}

function openCustomRecord(rec) {
  const decoded = NonogramCore.decodePuzzle(rec.code);
  if (!decoded) return false;
  const analysis = NonogramCore.analyzePuzzle(decoded.w, decoded.h, decoded.grid);
  loadPuzzle({
    id: rec.id,
    w: decoded.w,
    h: decoded.h,
    grid: decoded.grid,
    clues: analysis.clues,
    title: decoded.title || rec.title || '',
    color: '#2f5a4a',
    source: 'custom',
    pureLogic: analysis.pureLogic,
    code: rec.code
  });
  return true;
}

function startRandomPuzzle(size) {
  const seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  const gen = NonogramCore.generatePurePuzzle(size, seed);
  if (!gen) {
    showToast(t('genFailed'));
    return;
  }
  const code = NonogramCore.encodePuzzle(gen.w, gen.h, gen.grid);
  loadPuzzle({
    id: 'rnd-' + size + '-' + seed.toString(36),
    w: gen.w,
    h: gen.h,
    grid: gen.grid,
    clues: gen.analysis.clues,
    title: '',
    color: '#34586c',
    source: 'random',
    pureLogic: true,
    code
  }, { fresh: true });
  if (els.libraryDialog.open) els.libraryDialog.close();
}

function enterEditor(initialSize) {
  mode = 'edit';
  stopTimer();
  activeHint = null;
  hoveredCell = null;
  solved = false;
  zoomFactor = 1;
  els.winBanner.hidden = true;
  els.customEditorBar.hidden = false;
  if (initialSize) {
    editorSize = initialSize;
    els.editorSize.value = String(initialSize);
  } else {
    editorSize = Number(els.editorSize.value) || 10;
  }
  editorGrid = new Uint8Array(editorSize * editorSize);
  // Seed subtle cross center hint in empty draft? No, keep pure blank canvas ready to draw
  updateEditorStatus();
  renderBoard();
  if (els.libraryDialog.open) els.libraryDialog.close();
}

function updateEditorStatus() {
  editorAnalysis = NonogramCore.analyzePuzzle(editorSize, editorSize, editorGrid);
  if (editorAnalysis.filledCount === 0) {
    els.editorLogicStatus.textContent = t('editorNeedMore');
    els.editorLogicStatus.classList.add('is-warn');
  } else if (editorAnalysis.pureLogic) {
    els.editorLogicStatus.textContent = t('editorPureOk');
    els.editorLogicStatus.classList.remove('is-warn');
  } else {
    els.editorLogicStatus.textContent = t('editorAmbiguous');
    els.editorLogicStatus.classList.add('is-warn');
  }
  els.editorPlay.disabled = editorAnalysis.filledCount === 0;
  els.editorSave.disabled = editorAnalysis.filledCount === 0;
}

function saveEditorCustomAndShare() {
  if (!editorAnalysis || editorAnalysis.filledCount === 0) return;
  const title = els.editorName.value.trim().slice(0, 32);
  const code = NonogramCore.encodePuzzle(editorSize, editorSize, editorGrid, title);
  const id = 'custom-' + Date.now().toString(36);
  store.customs.unshift({
    id,
    code,
    w: editorSize,
    h: editorSize,
    title,
    pureLogic: editorAnalysis.pureLogic,
    createdAt: new Date().toISOString()
  });
  saveStore();
  showToast(t('savedCustom'));
  const shareUrl = buildShareUrlForCode(code);
  const shareText = t('shareCustomText', { size: editorSize + '×' + editorSize });
  shareContent(shareText, shareUrl, t('copiedLink'));
}

function playEditorDraft() {
  if (!editorAnalysis || editorAnalysis.filledCount === 0) return;
  const title = els.editorName.value.trim().slice(0, 32);
  const code = NonogramCore.encodePuzzle(editorSize, editorSize, editorGrid, title);
  loadPuzzle({
    id: 'draft-' + Date.now().toString(36),
    w: editorSize,
    h: editorSize,
    grid: new Uint8Array(editorGrid),
    clues: editorAnalysis.clues,
    title,
    color: '#2f5a4a',
    source: 'draft',
    pureLogic: editorAnalysis.pureLogic,
    code
  }, { fresh: true });
}

// Pointer drag painting (mouse & touch)
function getCellFromPoint(clientX, clientY) {
  const el = document.elementFromPoint(clientX, clientY);
  if (!el) return null;
  const cell = el.closest?.('.cell');
  if (!cell || !els.boardGrid.contains(cell)) return null;
  return { r: Number(cell.dataset.r), c: Number(cell.dataset.c) };
}

function applyPaintAt(r, c) {
  if (mode === 'edit') {
    const idx = r * editorSize + c;
    if (editorGrid[idx] !== dragBrush) {
      editorGrid[idx] = dragBrush;
      dragChanged = true;
      updateCellsVisualOnly();
    }
    return;
  }
  const idx = r * currentPuzzle.w + c;
  if (board[idx] !== dragBrush) {
    board[idx] = dragBrush;
    dragChanged = true;
    activeHint = null;
    updateCellsVisualOnly();
  }
}

els.boardGrid.addEventListener('contextmenu', e => e.preventDefault());

els.boardGrid.addEventListener('pointerdown', e => {
  if (e.button === 1) return;
  if (mode === 'play' && solved) return;
  const cellPos = getCellFromPoint(e.clientX, e.clientY);
  if (!cellPos) return;
  e.preventDefault();
  dragActive = true;
  dragPointerId = e.pointerId;
  dragChanged = false;
  dragStartCell = cellPos;
  dragStartAxis = null;
  try { els.boardGrid.setPointerCapture(e.pointerId); } catch { /* ignore */ }

  if (mode === 'edit') {
    const idx = cellPos.r * editorSize + cellPos.c;
    dragBrush = editorGrid[idx] === 1 ? 0 : 1;
    applyPaintAt(cellPos.r, cellPos.c);
    return;
  }

  dragBefore = new Int8Array(board);
  hoveredCell = cellPos;
  const idx = cellPos.r * currentPuzzle.w + cellPos.c;
  const cur = board[idx];
  const effectiveTool = e.button === 2 ? 'cross' : tool;
  if (effectiveTool === 'fill') {
    dragBrush = cur === 1 ? 0 : 1;
  } else {
    dragBrush = cur === -1 ? 0 : -1;
  }
  applyPaintAt(cellPos.r, cellPos.c);
});

els.boardGrid.addEventListener('pointermove', e => {
  const pos = getCellFromPoint(e.clientX, e.clientY);
  if (!dragActive) {
    if (mode === 'play' && !solved && pos && (!hoveredCell || hoveredCell.r !== pos.r || hoveredCell.c !== pos.c)) {
      hoveredCell = pos;
      updateCellsVisualOnly();
    }
    return;
  }
  if (e.pointerId !== dragPointerId || !pos) return;
  // Soft axis lock when dragging along a straight row or column
  if (!dragStartAxis && (pos.r !== dragStartCell.r || pos.c !== dragStartCell.c)) {
    dragStartAxis = Math.abs(pos.r - dragStartCell.r) >= Math.abs(pos.c - dragStartCell.c) ? 'col' : 'row';
  }
  const targetR = dragStartAxis === 'row' ? dragStartCell.r : pos.r;
  const targetC = dragStartAxis === 'col' ? dragStartCell.c : pos.c;
  hoveredCell = { r: targetR, c: targetC };
  applyPaintAt(targetR, targetC);
});

function finishDrag(e) {
  if (!dragActive) return;
  if (e && e.pointerId !== undefined && dragPointerId !== null && e.pointerId !== dragPointerId) return;
  dragActive = false;
  dragPointerId = null;
  dragStartAxis = null;
  dragStartCell = null;
  if (mode === 'edit') {
    if (dragChanged) updateEditorStatus();
    return;
  }
  if (dragChanged && dragBefore) {
    undoStack.push(dragBefore);
    if (undoStack.length > 200) undoStack.shift();
    redoStack = [];
    currentSessionModified = board.some(v => v !== 0);
    autoCrossSolvedLines();
    updateCellsVisualOnly();
    checkSolved();
    saveCurrentProgress();
  }
  dragBefore = null;
}

els.boardGrid.addEventListener('pointerup', finishDrag);
els.boardGrid.addEventListener('pointercancel', finishDrag);
els.boardGrid.addEventListener('pointerleave', () => {
  if (!dragActive && hoveredCell) {
    hoveredCell = null;
    if (mode === 'play') updateCellsVisualOnly();
  }
});

// Undo / Redo / Restart / Hint
function doUndo() {
  if (mode !== 'play' || solved || undoStack.length === 0) return;
  redoStack.push(new Int8Array(board));
  board = undoStack.pop();
  activeHint = null;
  currentSessionModified = board.some(v => v !== 0);
  updateCellsVisualOnly();
  saveCurrentProgress();
}

function doRedo() {
  if (mode !== 'play' || solved || redoStack.length === 0) return;
  undoStack.push(new Int8Array(board));
  board = redoStack.pop();
  activeHint = null;
  currentSessionModified = board.some(v => v !== 0);
  updateCellsVisualOnly();
  checkSolved();
  saveCurrentProgress();
}

function doRestart() {
  if (mode !== 'play' || !currentPuzzle) return;
  const backup = new Int8Array(board);
  const prevElapsed = elapsedSec;
  const wasSolved = solved;
  undoStack = [];
  redoStack = [];
  board = new Int8Array(currentPuzzle.w * currentPuzzle.h);
  elapsedSec = 0;
  solved = false;
  activeHint = null;
  currentSessionModified = false;
  els.winBanner.hidden = true;
  els.hintBanner.textContent = t('hintIdle');
  renderBoard();
  startTimer();
  saveCurrentProgress();
  if (backup.some(v => v !== 0)) {
    showToast(t('restartedToast'), t('undoAction'), () => {
      board = backup;
      elapsedSec = prevElapsed;
      solved = wasSolved;
      currentSessionModified = board.some(v => v !== 0);
      renderBoard();
      saveCurrentProgress();
    }, 4500);
  }
}

function doHint() {
  if (mode !== 'play' || solved || !currentPuzzle) return;
  const hint = NonogramCore.findHint(
    currentPuzzle.w, currentPuzzle.h, board, currentPuzzle.grid,
    currentPuzzle.clues.rows, currentPuzzle.clues.cols
  );
  if (!hint) {
    els.hintBanner.textContent = t('hintNone');
    showToast(t('hintNone'));
    return;
  }
  activeHint = hint;
  hoveredCell = { r: hint.r, c: hint.c };
  if (hint.type === 'mistake') {
    els.hintBanner.textContent = t('hintMistake');
  } else if (hint.type === 'deduce') {
    els.hintBanner.textContent = hint.axis === 'row'
      ? t('hintDeduceRow', { n: hint.index + 1 })
      : t('hintDeduceCol', { n: hint.index + 1 });
  } else {
    els.hintBanner.textContent = t('hintReveal');
  }
  updateCellsVisualOnly();
}

// Sharing (R053 + R102 spoiler-safe)
function buildShareUrlForCode(code) {
  const base = location.origin === 'null' ? 'https://peterkuo.github.io/nonogram-picross/' : (location.origin + location.pathname);
  return base + '#c=' + code;
}

function buildResultGridEmoji() {
  const { w, h, grid } = currentPuzzle;
  // Compact 5x5 summary block for large puzzles to stay readable inside messages
  if (w > 10 || h > 10) {
    return '■'.repeat(5) + ' ' + w + '×' + h;
  }
  const rows = [];
  for (let r = 0; r < h; r++) {
    let line = '';
    for (let c = 0; c < w; c++) line += grid[r * w + c] === 1 ? '■' : '□';
    rows.push(line);
  }
  return rows.join('\n');
}

async function shareContent(text, url, fallbackToast) {
  const payloadText = url ? `${text}\n${url}` : text;
  if (navigator.share) {
    try {
      await navigator.share({ title: t('appName'), text: payloadText });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(payloadText);
    showToast(fallbackToast || t('copiedSummary'));
  } catch {
    showToast(fallbackToast || t('copiedSummary'));
  }
}

function handleShareClick(isWinButton) {
  if (!currentPuzzle) return;
  const base = location.origin === 'null' ? 'https://peterkuo.github.io/nonogram-picross/' : (location.origin + location.pathname);
  if (isWinButton || solved) {
    const name = puzzleDisplayName(currentPuzzle, true);
    const size = currentPuzzle.w + '×' + currentPuzzle.h;
    const summary = t('shareSolvedText', { name, size, time: formatTime(elapsedSec) }) + '\n' + buildResultGridEmoji();
    const url = currentPuzzle.code && (currentPuzzle.source === 'custom' || currentPuzzle.source === 'draft')
      ? buildShareUrlForCode(currentPuzzle.code)
      : base;
    shareContent(summary, url, t('copiedSummary'));
    return;
  }
  if (currentPuzzle.code && (currentPuzzle.source === 'custom' || currentPuzzle.source === 'draft')) {
    const text = t('shareCustomText', { size: currentPuzzle.w + '×' + currentPuzzle.h });
    shareContent(text, buildShareUrlForCode(currentPuzzle.code), t('copiedLink'));
    return;
  }
  const text = t('sharePlayingText', { size: currentPuzzle.w + '×' + currentPuzzle.h });
  shareContent(text, base, t('copiedLink'));
}

// Library dialog
function createMiniPreview(w, h, grid, color) {
  const box = document.createElement('div');
  box.className = 'mini-preview';
  box.style.gridTemplateColumns = `repeat(${w}, 1fr)`;
  box.style.gridTemplateRows = `repeat(${h}, 1fr)`;
  for (let i = 0; i < w * h; i++) {
    const dot = document.createElement('i');
    dot.style.background = grid[i] === 1 ? (color || '#2f5a4a') : 'transparent';
    box.appendChild(dot);
  }
  return box;
}

function renderLibrary() {
  const list = els.puzzleList;
  list.replaceChildren();

  const items = [];
  if (libFilter === 'custom') {
    for (const c of store.customs) {
      const dec = NonogramCore.decodePuzzle(c.code);
      if (dec) items.push({ kind: 'custom', rec: c, w: dec.w, h: dec.h, grid: dec.grid, title: dec.title || c.title });
    }
    if (items.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = t('noCustomYet');
      empty.style.gridColumn = '1 / -1';
      list.appendChild(empty);
      return;
    }
  } else {
    for (let i = 0; i < builtins.length; i++) {
      const p = builtins[i];
      if (libFilter === 'all' || String(p.size) === libFilter) {
        items.push({ kind: 'builtin', puzzle: p, idx: i });
      }
    }
  }

  for (const item of items) {
    if (item.kind === 'builtin') {
      const p = item.puzzle;
      const done = store.solved[p.id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'puzzle-item';
      if (currentPuzzle?.id === p.id && mode === 'play') btn.classList.add('is-current');
      const top = document.createElement('div');
      top.className = 'puzzle-item-top';
      const name = document.createElement('span');
      name.className = 'puzzle-item-name';
      name.textContent = done ? (p.names?.[lang] || p.names?.en) : `#${item.idx + 1}`;
      top.appendChild(name);
      if (done) {
        top.appendChild(createMiniPreview(p.w, p.h, p.grid, p.color));
      } else {
        const badge = document.createElement('span');
        badge.className = 'size-badge';
        badge.textContent = `${p.w}×${p.h}`;
        top.appendChild(badge);
      }
      const meta = document.createElement('span');
      meta.className = 'puzzle-item-meta';
      meta.textContent = done ? `${t('solvedCount')} · ${formatTime(done.bestSec)}` : `${p.w}×${p.h} · ${t('pureLogicTag')}`;
      btn.append(top, meta);
      btn.addEventListener('click', () => {
        openBuiltinById(p.id);
        els.libraryDialog.close();
      });
      list.appendChild(btn);
    } else {
      const { rec, w, h, grid, title } = item;
      const done = store.solved[rec.id];
      const wrap = document.createElement('div');
      wrap.className = 'puzzle-item';
      if (currentPuzzle?.id === rec.id && mode === 'play') wrap.classList.add('is-current');
      const top = document.createElement('div');
      top.className = 'puzzle-item-top';
      const name = document.createElement('span');
      name.className = 'puzzle-item-name';
      name.textContent = (done && title) ? title : t('customHiddenTitle');
      top.append(name, createMiniPreview(w, h, grid, '#2f5a4a'));
      const meta = document.createElement('span');
      meta.className = 'puzzle-item-meta';
      meta.textContent = `${w}×${h} · ${rec.pureLogic ? t('pureLogicTag') : t('ambiguousTag')}`;
      const acts = document.createElement('div');
      acts.className = 'puzzle-item-actions';
      const playBtn = document.createElement('button');
      playBtn.type = 'button';
      playBtn.className = 'btn-secondary';
      playBtn.style.minHeight = '34px';
      playBtn.style.padding = '2px 10px';
      playBtn.style.fontSize = '0.8rem';
      playBtn.textContent = t('playDraft');
      playBtn.addEventListener('click', () => {
        openCustomRecord(rec);
        els.libraryDialog.close();
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'mini-del';
      delBtn.textContent = t('deleteLabel');
      delBtn.addEventListener('click', () => {
        store.customs = store.customs.filter(x => x.id !== rec.id);
        delete store.progress[rec.id];
        delete store.solved[rec.id];
        saveStore();
        renderLibrary();
      });
      acts.append(playBtn, delBtn);
      wrap.append(top, meta, acts);
      list.appendChild(wrap);
    }
  }
}

function nextPuzzleAfterCurrent() {
  if (!currentPuzzle || currentPuzzle.source !== 'builtin') {
    openBuiltinById(builtins[0].id);
    return;
  }
  const idx = builtins.findIndex(p => p.id === currentPuzzle.id);
  const next = builtins[(idx + 1) % builtins.length];
  openBuiltinById(next.id);
}

// JSON Export / Import
function exportBackupJson() {
  const payload = JSON.stringify({ app: 'nonogram-picross', version: RELEASE, exportedAt: new Date().toISOString(), data: store }, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.setAttribute('href', url);
  a.download = `nonogram-picross-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(t('backupExported'));
}

function importBackupJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const d = parsed?.data || parsed;
      if (!d || typeof d !== 'object' || d.schemaVersion !== SCHEMA_VERSION) throw Error('bad');
      store = {
        schemaVersion: SCHEMA_VERSION,
        prefs: { ...DEFAULT_PREFS, ...(d.prefs || {}) },
        progress: d.progress && typeof d.progress === 'object' ? d.progress : {},
        solved: d.solved && typeof d.solved === 'object' ? d.solved : {},
        customs: Array.isArray(d.customs) ? d.customs.filter(c => c && typeof c.code === 'string' && typeof c.id === 'string') : [],
        lastPuzzleId: typeof d.lastPuzzleId === 'string' ? d.lastPuzzleId : builtins[0].id
      };
      saveStore();
      syncPrefInputs();
      renderBoard();
      showToast(t('backupImported'));
    } catch {
      showToast(t('backupInvalid'));
    }
  };
  reader.readAsText(file);
}

function syncPrefInputs() {
  els.prefAutoCross.checked = store.prefs.autoCross;
  els.prefAutoCheck.checked = store.prefs.autoCheck;
  els.prefColorReveal.checked = store.prefs.colorReveal;
}

// Event bindings
els.language.addEventListener('change', () => {
  const val = els.language.value;
  if (!val) {
    try { localStorage.removeItem(LANG_KEY); } catch { /* ignore */ }
    lang = detectLanguage(navigator.languages, navigator.language);
  } else {
    safeWriteStorage(LANG_KEY, val);
    lang = val;
  }
  applyTranslations();
});

els.openLibrary.addEventListener('click', () => {
  renderLibrary();
  els.libraryDialog.showModal();
});
els.help.addEventListener('click', () => els.helpDialog.showModal());

els.toolFill.addEventListener('click', () => { tool = 'fill'; updateButtonsState(); });
els.toolCross.addEventListener('click', () => { tool = 'cross'; updateButtonsState(); });
els.btnUndo.addEventListener('click', doUndo);
els.sideRedo.addEventListener('click', doRedo);
els.btnHint.addEventListener('click', doHint);
els.btnShare.addEventListener('click', () => handleShareClick(false));
els.winShare.addEventListener('click', () => handleShareClick(true));
els.winNext.addEventListener('click', nextPuzzleAfterCurrent);
els.sideRestart.addEventListener('click', doRestart);
els.sideNewRandom.addEventListener('click', () => startRandomPuzzle(currentPuzzle && currentPuzzle.w >= 10 ? 10 : 5));
els.sideCreate.addEventListener('click', () => enterEditor(10));

els.libRandom5.addEventListener('click', () => startRandomPuzzle(5));
els.libRandom10.addEventListener('click', () => startRandomPuzzle(10));
els.libRandom15.addEventListener('click', () => startRandomPuzzle(15));
els.libCreate.addEventListener('click', () => enterEditor(10));

for (const tab of document.querySelectorAll('.tab-btn')) {
  tab.addEventListener('click', () => {
    libFilter = tab.dataset.filter || 'all';
    for (const b of document.querySelectorAll('.tab-btn')) b.classList.toggle('is-active', b === tab);
    renderLibrary();
  });
}

els.editorSize.addEventListener('change', () => enterEditor(Number(els.editorSize.value)));
els.editorClear.addEventListener('click', () => {
  editorGrid = new Uint8Array(editorSize * editorSize);
  updateEditorStatus();
  renderBoard();
});
els.editorPlay.addEventListener('click', playEditorDraft);
els.editorSave.addEventListener('click', saveEditorCustomAndShare);

els.zoomOut.addEventListener('click', () => {
  zoomFactor = Math.max(0.75, Math.round((zoomFactor - 0.25) * 100) / 100);
  renderBoard();
});
els.zoomIn.addEventListener('click', () => {
  zoomFactor = Math.min(2.25, Math.round((zoomFactor + 0.25) * 100) / 100);
  renderBoard();
});

els.prefAutoCross.addEventListener('change', () => {
  store.prefs.autoCross = els.prefAutoCross.checked;
  saveStore();
});
els.prefAutoCheck.addEventListener('change', () => {
  store.prefs.autoCheck = els.prefAutoCheck.checked;
  saveStore();
  if (mode === 'play') updateCellsVisualOnly();
});
els.prefColorReveal.addEventListener('change', () => {
  store.prefs.colorReveal = els.prefColorReveal.checked;
  saveStore();
  if (mode === 'play') renderBoard();
});

els.btnExportJson.addEventListener('click', exportBackupJson);
els.btnImportJson.addEventListener('click', () => els.importJsonInput.click());
els.importJsonInput.addEventListener('change', () => {
  importBackupJson(els.importJsonInput.files?.[0]);
  els.importJsonInput.value = '';
});
els.btnClearData.addEventListener('click', () => {
  const now = Date.now();
  if (now > clearConfirmUntil) {
    clearConfirmUntil = now + 5000;
    showToast(t('confirmClearData'), null, null, 3000);
    return;
  }
  clearConfirmUntil = 0;
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  store = loadStore();
  syncPrefInputs();
  openBuiltinById(builtins[0].id);
  showToast(t('clearedAll'));
});

els.errorReload.addEventListener('click', () => {
  history.go(0);
});

// Keyboard shortcuts
document.addEventListener('keydown', e => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.key === '?' && !e.ctrlKey && !e.metaKey) {
    if (!els.helpDialog.open) els.helpDialog.showModal();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
    e.preventDefault();
    doUndo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
    e.preventDefault();
    doRedo();
    return;
  }
  if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'x') {
    tool = tool === 'fill' ? 'cross' : 'fill';
    updateButtonsState();
  }
});

window.addEventListener('resize', () => {
  if (mode === 'play' || mode === 'edit') renderBoard();
});

window.addEventListener('error', () => {
  if (els.errorEscape) els.errorEscape.hidden = false;
});
window.addEventListener('unhandledrejection', () => {
  if (els.errorEscape) els.errorEscape.hidden = false;
});

function loadFromHashOrDefault() {
  const hash = location.hash || '';
  const customMatch = /^#c=([A-Za-z0-9x._-]+)$/.exec(hash);
  if (customMatch) {
    const dec = NonogramCore.decodePuzzle(customMatch[1]);
    if (dec) {
      const analysis = NonogramCore.analyzePuzzle(dec.w, dec.h, dec.grid);
      loadPuzzle({
        id: 'shared-' + customMatch[1].slice(0, 12),
        w: dec.w,
        h: dec.h,
        grid: dec.grid,
        clues: analysis.clues,
        title: dec.title,
        color: '#2f5a4a',
        source: 'custom',
        pureLogic: analysis.pureLogic,
        code: customMatch[1]
      });
      return;
    }
  }
  if (!openBuiltinById(store.lastPuzzleId)) {
    const customRec = store.customs.find(c => c.id === store.lastPuzzleId);
    if (!customRec || !openCustomRecord(customRec)) {
      openBuiltinById(builtins[0].id);
    }
  }
}

window.addEventListener('hashchange', () => {
  if (/^#c=/.test(location.hash)) loadFromHashOrDefault();
});

// Boot
populateLanguageSelect();
syncPrefInputs();
applyTranslations();
loadFromHashOrDefault();

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { window.prompt('URL', u); }
  });
})();
