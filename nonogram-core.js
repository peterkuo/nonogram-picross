'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.NonogramCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function parsePattern(rows) {
    const h = rows.length;
    const w = rows[0].length;
    const grid = new Uint8Array(w * h);
    for (let r = 0; r < h; r++) {
      const line = rows[r];
      for (let c = 0; c < w; c++) {
        grid[r * w + c] = line[c] === '#' || line[c] === '1' ? 1 : 0;
      }
    }
    return { w, h, grid };
  }

  function computeLineClues(arr) {
    const clues = [];
    let run = 0;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] === 1) {
        run++;
      } else if (run > 0) {
        clues.push(run);
        run = 0;
      }
    }
    if (run > 0) clues.push(run);
    return clues.length ? clues : [0];
  }

  function computeClues(w, h, grid) {
    const rows = [];
    const cols = [];
    const tmp = [];
    for (let r = 0; r < h; r++) {
      tmp.length = w;
      for (let c = 0; c < w; c++) tmp[c] = grid[r * w + c] === 1 ? 1 : 0;
      rows.push(computeLineClues(tmp));
    }
    for (let c = 0; c < w; c++) {
      tmp.length = h;
      for (let r = 0; r < h; r++) tmp[r] = grid[r * w + c] === 1 ? 1 : 0;
      cols.push(computeLineClues(tmp));
    }
    return { rows, cols };
  }

  /**
   * Exact O(N * K) dynamic programming line solver.
   * line: array of 0 (unknown), 1 (filled), -1 (crossed/empty).
   * clues: array of positive ints, or [0] for empty line.
   * Returns new Int8Array with deduced values, or null on contradiction.
   */
  function solveLineDP(line, clues) {
    const n = line.length;
    const out = new Int8Array(n);
    for (let i = 0; i < n; i++) out[i] = line[i];

    const isEmptyClue = clues.length === 0 || (clues.length === 1 && clues[0] === 0);
    if (isEmptyClue) {
      for (let i = 0; i < n; i++) {
        if (line[i] === 1) return null;
        out[i] = -1;
      }
      return out;
    }

    const kCount = clues.length;
    // Prefix sums to test range constraints in O(1)
    const prefFill = new Int32Array(n + 1);
    const prefCross = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) {
      prefFill[i + 1] = prefFill[i] + (line[i] === 1 ? 1 : 0);
      prefCross[i + 1] = prefCross[i] + (line[i] === -1 ? 1 : 0);
    }
    const hasFill = (l, r) => prefFill[r] - prefFill[l] > 0;
    const hasCross = (l, r) => prefCross[r] - prefCross[l] > 0;

    // ok[(i * stride) + k]: can clues[k..kCount-1] fit into line[i..n-1]
    const stride = kCount + 1;
    const ok = new Uint8Array((n + 1) * stride);
    ok[n * stride + kCount] = 1;

    for (let i = n - 1; i >= 0; i--) {
      // k === kCount: no more clues, rest must have no filled cell
      ok[i * stride + kCount] = line[i] === 1 ? 0 : ok[(i + 1) * stride + kCount];
      for (let k = kCount - 1; k >= 0; k--) {
        let valid = 0;
        if (line[i] !== 1 && ok[(i + 1) * stride + k]) {
          valid = 1;
        } else {
          const len = clues[k];
          const end = i + len;
          if (end <= n && !hasCross(i, end)) {
            if (end === n) {
              if (k === kCount - 1) valid = 1;
            } else if (line[end] !== 1 && ok[(end + 1) * stride + (k + 1)]) {
              valid = 1;
            }
          }
        }
        ok[i * stride + k] = valid;
      }
    }

    if (!ok[0]) return null;

    const reach = new Uint8Array((n + 1) * stride);
    reach[0] = 1;
    const canEmpty = new Uint8Array(n);
    const fillDiff = new Int32Array(n + 1);

    for (let i = 0; i < n; i++) {
      // k === kCount case
      if (reach[i * stride + kCount] && ok[i * stride + kCount]) {
        canEmpty[i] = 1;
        reach[(i + 1) * stride + kCount] = 1;
      }
      for (let k = 0; k < kCount; k++) {
        if (!reach[i * stride + k]) continue;
        // Skip cell i (empty)
        if (line[i] !== 1 && ok[(i + 1) * stride + k]) {
          canEmpty[i] = 1;
          reach[(i + 1) * stride + k] = 1;
        }
        // Place block k starting at i
        const len = clues[k];
        const end = i + len;
        if (end <= n && !hasCross(i, end)) {
          if (end === n) {
            if (k === kCount - 1) {
              fillDiff[i]++;
              fillDiff[end]--;
            }
          } else if (line[end] !== 1 && ok[(end + 1) * stride + (k + 1)]) {
            fillDiff[i]++;
            fillDiff[end]--;
            canEmpty[end] = 1;
            reach[(end + 1) * stride + (k + 1)] = 1;
          }
        }
      }
    }

    let running = 0;
    for (let i = 0; i < n; i++) {
      running += fillDiff[i];
      const f = running > 0;
      const e = canEmpty[i] === 1;
      if (f && !e) out[i] = 1;
      else if (!f && e) out[i] = -1;
      else if (!f && !e) return null;
    }
    return out;
  }

  /**
   * Pure line-solving solver (no guessing / no backtracking).
   */
  function solvePureLogic(w, h, rowClues, colClues, seedGrid) {
    const grid = new Int8Array(w * h);
    if (seedGrid) {
      for (let i = 0; i < w * h; i++) grid[i] = seedGrid[i];
    }

    const rowQueued = new Uint8Array(h);
    const colQueued = new Uint8Array(w);
    const queue = [];

    for (let r = 0; r < h; r++) {
      rowQueued[r] = 1;
      queue.push({ axis: 0, idx: r });
    }
    for (let c = 0; c < w; c++) {
      colQueued[c] = 1;
      queue.push({ axis: 1, idx: c });
    }

    let head = 0;
    let steps = 0;
    const rowBuf = new Int8Array(w);
    const colBuf = new Int8Array(h);

    while (head < queue.length) {
      const { axis, idx } = queue[head++];
      steps++;
      if (axis === 0) {
        rowQueued[idx] = 0;
        for (let c = 0; c < w; c++) rowBuf[c] = grid[idx * w + c];
        const solved = solveLineDP(rowBuf, rowClues[idx]);
        if (!solved) return { grid, solved: false, contradiction: true, steps };
        for (let c = 0; c < w; c++) {
          if (solved[c] !== rowBuf[c]) {
            grid[idx * w + c] = solved[c];
            if (!colQueued[c]) {
              colQueued[c] = 1;
              queue.push({ axis: 1, idx: c });
            }
          }
        }
      } else {
        colQueued[idx] = 0;
        for (let r = 0; r < h; r++) colBuf[r] = grid[r * w + idx];
        const solved = solveLineDP(colBuf, colClues[idx]);
        if (!solved) return { grid, solved: false, contradiction: true, steps };
        for (let r = 0; r < h; r++) {
          if (solved[r] !== colBuf[r]) {
            grid[r * w + idx] = solved[r];
            if (!rowQueued[r]) {
              rowQueued[r] = 1;
              queue.push({ axis: 0, idx: r });
            }
          }
        }
      }
    }

    let unknown = 0;
    for (let i = 0; i < w * h; i++) {
      if (grid[i] === 0) unknown++;
    }
    return {
      grid,
      solved: unknown === 0,
      contradiction: false,
      unknown,
      steps
    };
  }

  function analyzePuzzle(w, h, solutionGrid) {
    let filledCount = 0;
    for (let i = 0; i < w * h; i++) if (solutionGrid[i] === 1) filledCount++;
    if (filledCount === 0) {
      return { valid: false, reason: 'empty', pureLogic: false, filledCount: 0, unknown: w * h };
    }
    const clues = computeClues(w, h, solutionGrid);
    const res = solvePureLogic(w, h, clues.rows, clues.cols);
    let matchesSolution = res.solved && !res.contradiction;
    if (matchesSolution) {
      for (let i = 0; i < w * h; i++) {
        const expected = solutionGrid[i] === 1 ? 1 : -1;
        if (res.grid[i] !== expected) {
          matchesSolution = false;
          break;
        }
      }
    }
    return {
      valid: matchesSolution,
      pureLogic: matchesSolution,
      reason: matchesSolution ? 'ok' : (res.contradiction ? 'contradiction' : 'ambiguous'),
      filledCount,
      unknown: res.unknown || 0,
      clues,
      steps: res.steps
    };
  }

  /**
   * Check whether a line's filled runs match the target clues.
   * Also computes which individual clue numbers are clearly satisfied from edges or full completion.
   */
  function evaluateLineClues(line, clues) {
    const n = line.length;
    const isEmptyClue = clues.length === 0 || (clues.length === 1 && clues[0] === 0);
    const actualRuns = [];
    let run = 0;
    let hasUnknown = false;
    for (let i = 0; i < n; i++) {
      if (line[i] === 1) run++;
      else {
        if (run > 0) { actualRuns.push(run); run = 0; }
        if (line[i] === 0) hasUnknown = true;
      }
    }
    if (run > 0) actualRuns.push(run);

    const exactMatch = isEmptyClue
      ? actualRuns.length === 0
      : actualRuns.length === clues.length && actualRuns.every((v, idx) => v === clues[idx]);

    const done = new Array(clues.length).fill(false);

    if (exactMatch) {
      if (isEmptyClue) {
        if (!hasUnknown) done[0] = true;
      } else {
        for (let i = 0; i < done.length; i++) done[i] = true;
      }
    } else if (!isEmptyClue) {
      // Check prefix runs sealed by edge or cross (-1)
      let pos = 0;
      for (let k = 0; k < clues.length; k++) {
        while (pos < n && line[pos] === -1) pos++;
        if (pos >= n || line[pos] === 0) break;
        const start = pos;
        while (pos < n && line[pos] === 1) pos++;
        const len = pos - start;
        const sealed = pos === n || line[pos] === -1;
        if (sealed && len === clues[k]) {
          done[k] = true;
        } else {
          break;
        }
      }
      // Check suffix runs sealed by edge or cross (-1)
      pos = n - 1;
      for (let k = clues.length - 1; k >= 0; k--) {
        if (done[k]) break;
        while (pos >= 0 && line[pos] === -1) pos--;
        if (pos < 0 || line[pos] === 0) break;
        const end = pos;
        while (pos >= 0 && line[pos] === 1) pos--;
        const len = end - pos;
        const sealed = pos < 0 || line[pos] === -1;
        if (sealed && len === clues[k]) {
          done[k] = true;
        } else {
          break;
        }
      }
    }

    const dpCheck = solveLineDP(line, clues);
    return {
      done,
      complete: exactMatch,
      error: dpCheck === null
    };
  }

  /**
   * Check whether the player board matches the puzzle clues (handles alternate valid solutions if custom).
   */
  function isBoardSolved(w, h, playerGrid, rowClues, colClues) {
    const line = new Int8Array(Math.max(w, h));
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) line[c] = playerGrid[r * w + c] === 1 ? 1 : 0;
      const got = computeLineClues(line.subarray(0, w));
      const want = rowClues[r];
      if (got.length !== want.length || !got.every((v, i) => v === want[i])) return false;
    }
    for (let c = 0; c < w; c++) {
      for (let r = 0; r < h; r++) line[r] = playerGrid[r * w + c] === 1 ? 1 : 0;
      const got = computeLineClues(line.subarray(0, h));
      const want = colClues[c];
      if (got.length !== want.length || !got.every((v, i) => v === want[i])) return false;
    }
    return true;
  }

  /**
   * Find a zero-penalty logical hint.
   * First flags any cell contradicting the target solution; otherwise picks a cell
   * directly deducible from the player's current board via a single row/column DP pass.
   */
  function findHint(w, h, playerGrid, solutionGrid, rowClues, colClues) {
    // 1. Check for player mistakes relative to unique solution
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const idx = r * w + c;
        const val = playerGrid[idx];
        if (val === 0) continue;
        const want = solutionGrid[idx] === 1 ? 1 : -1;
        if (val !== want) {
          return { type: 'mistake', r, c, expected: want, axis: 'row', index: r };
        }
      }
    }

    // 2. Try single-line deduction preferring fill cells (more satisfying for players)
    const rowBuf = new Int8Array(w);
    const colBuf = new Int8Array(h);
    let fallbackCross = null;

    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) rowBuf[c] = playerGrid[r * w + c];
      const next = solveLineDP(rowBuf, rowClues[r]);
      if (next) {
        for (let c = 0; c < w; c++) {
          if (rowBuf[c] === 0 && next[c] === 1) {
            return { type: 'deduce', axis: 'row', index: r, r, c, value: 1 };
          }
          if (!fallbackCross && rowBuf[c] === 0 && next[c] === -1) {
            fallbackCross = { type: 'deduce', axis: 'row', index: r, r, c, value: -1 };
          }
        }
      }
    }

    for (let c = 0; c < w; c++) {
      for (let r = 0; r < h; r++) colBuf[r] = playerGrid[r * w + c];
      const next = solveLineDP(colBuf, colClues[c]);
      if (next) {
        for (let r = 0; r < h; r++) {
          if (colBuf[r] === 0 && next[r] === 1) {
            return { type: 'deduce', axis: 'col', index: c, r, c, value: 1 };
          }
          if (!fallbackCross && colBuf[r] === 0 && next[r] === -1) {
            fallbackCross = { type: 'deduce', axis: 'col', index: c, r, c, value: -1 };
          }
        }
      }
    }

    if (fallbackCross) return fallbackCross;

    // 3. Fallback for ambiguous custom puzzles: reveal first unknown filled cell
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const idx = r * w + c;
        if (playerGrid[idx] === 0 && solutionGrid[idx] === 1) {
          return { type: 'reveal', axis: 'row', index: r, r, c, value: 1 };
        }
      }
    }
    return null;
  }

  function bytesToBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = typeof btoa === 'function'
      ? btoa(bin)
      : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(str) {
    const pad = str.length % 4 ? '='.repeat(4 - (str.length % 4)) : '';
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  function encodePuzzle(w, h, grid, title) {
    const totalBits = w * h;
    const bytes = new Uint8Array(Math.ceil(totalBits / 8));
    for (let i = 0; i < totalBits; i++) {
      if (grid[i] === 1) bytes[i >> 3] |= 1 << (7 - (i & 7));
    }
    let hash = w + 'x' + h + '.' + bytesToBase64Url(bytes);
    if (title && title.trim()) {
      const clean = title.trim().slice(0, 32);
      const utf8 = new TextEncoder().encode(clean);
      hash += '.' + bytesToBase64Url(utf8);
    }
    return hash;
  }

  function decodePuzzle(code) {
    if (typeof code !== 'string') return null;
    const match = /^(\d{1,2})x(\d{1,2})\.([A-Za-z0-9_-]+)(?:\.([A-Za-z0-9_-]+))?$/.exec(code.trim());
    if (!match) return null;
    const w = Number(match[1]);
    const h = Number(match[2]);
    if (w < 5 || w > 20 || h < 5 || h > 20) return null;
    let bytes;
    try {
      bytes = base64UrlToBytes(match[3]);
    } catch {
      return null;
    }
    const needBytes = Math.ceil((w * h) / 8);
    if (bytes.length < needBytes) return null;
    const grid = new Uint8Array(w * h);
    let filled = 0;
    for (let i = 0; i < w * h; i++) {
      const bit = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
      grid[i] = bit;
      filled += bit;
    }
    if (filled === 0) return null;
    let title = '';
    if (match[4]) {
      try {
        const titleBytes = base64UrlToBytes(match[4]);
        title = new TextDecoder().decode(titleBytes).trim().slice(0, 32);
      } catch {
        title = '';
      }
    }
    return { w, h, grid, title };
  }

  /**
   * Generates a seeded deterministic pure-logic puzzle of requested size (5, 10, 15, 20).
   */
  function generatePurePuzzle(size, seed, density) {
    let s = (seed >>> 0) || 123456789;
    const rand = () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return ((s >>> 0) % 10000) / 10000;
    };
    const p = density || (size <= 5 ? 0.6 : size <= 10 ? 0.56 : 0.58);
    const maxTries = size <= 10 ? 40 : 24;
    for (let attempt = 0; attempt < maxTries; attempt++) {
      const grid = new Uint8Array(size * size);
      // Slight symmetry bias produces cleaner, more pleasant patterns
      const useSym = rand() < 0.45;
      const halfW = useSym ? Math.ceil(size / 2) : size;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < halfW; c++) {
          const val = rand() < p ? 1 : 0;
          grid[r * size + c] = val;
          if (useSym) grid[r * size + (size - 1 - c)] = val;
        }
      }
      const analysis = analyzePuzzle(size, size, grid);
      if (analysis.pureLogic && analysis.filledCount >= size * size * 0.35 && analysis.filledCount <= size * size * 0.78) {
        return { w: size, h: size, grid, analysis };
      }
    }
    return null;
  }

  /**
   * Built-in curated pure-logic puzzles (5x5 to 20x20).
   * Every single puzzle is verified line-solvable with zero guessing.
   */
  const BUILTIN_PUZZLES = [
    // --- 5x5 ---
    {
      id: 'heart-5',
      size: 5,
      color: '#a34c48',
      names: { en: 'Heart', 'zh-TW': '愛心', 'zh-CN': '爱心', ja: 'ハート' },
      pattern: [
        '.#.#.',
        '#####',
        '#####',
        '.###.',
        '..#..'
      ]
    },
    {
      id: 'house-5',
      size: 5,
      color: '#4c6655',
      names: { en: 'House', 'zh-TW': '小屋', 'zh-CN': '小屋', ja: 'おうち' },
      pattern: [
        '..#..',
        '.###.',
        '#####',
        '#...#',
        '#.###'
      ]
    },
    {
      id: 'arrow-5',
      size: 5,
      color: '#3f5f6d',
      names: { en: 'Sailboat', 'zh-TW': '帆船', 'zh-CN': '帆船', ja: 'ヨット' },
      pattern: [
        '..#..',
        '.##..',
        '###..',
        '..#..',
        '#####'
      ]
    },
    {
      id: 'note-5',
      size: 5,
      color: '#6b5344',
      names: { en: 'Music Note', 'zh-TW': '音符', 'zh-CN': '音符', ja: '音符' },
      pattern: [
        '..###',
        '..#.#',
        '..#.#',
        '.##.#',
        '##.##'
      ]
    },
    // --- 10x10 ---
    {
      id: 'coffee-10',
      size: 10,
      color: '#6b4f3a',
      names: { en: 'Coffee Cup', 'zh-TW': '咖啡杯', 'zh-CN': '咖啡杯', ja: 'コーヒー' },
      pattern: [
        '...#..#...',
        '..#..#....',
        '...#..#...',
        '.######...',
        '.########.',
        '.######..#',
        '.######..#',
        '.########.',
        '..#####...',
        '##########'
      ]
    },
    {
      id: 'cat-10',
      size: 10,
      color: '#444b46',
      names: { en: 'Cat', 'zh-TW': '貓咪', 'zh-CN': '猫咪', ja: 'ねこ' },
      pattern: [
        '.#....#...',
        '###..###..',
        '########..',
        '##.##.##..',
        '########..',
        '.######...',
        '..####..#.',
        '.######.#.',
        '.########.',
        '.######...'
      ]
    },
    {
      id: 'umbrella-10',
      size: 10,
      color: '#385c5b',
      names: { en: 'Umbrella', 'zh-TW': '雨傘', 'zh-CN': '雨伞', ja: 'かさ' },
      pattern: [
        '....##....',
        '..######..',
        '.########.',
        '##########',
        '##########',
        '....##....',
        '....##....',
        '....##....',
        '..#.##....',
        '..####....'
      ]
    },
    {
      id: 'pine-10',
      size: 10,
      color: '#2f5a4a',
      names: { en: 'Pine Tree', 'zh-TW': '松樹', 'zh-CN': '松树', ja: 'もみの木' },
      pattern: [
        '....##....',
        '...####...',
        '..######..',
        '...####...',
        '..######..',
        '.########.',
        '..######..',
        '.########.',
        '##########',
        '....##....'
      ]
    },
    {
      id: 'rocket-10',
      size: 10,
      color: '#475975',
      names: { en: 'Rocket', 'zh-TW': '火箭', 'zh-CN': '火箭', ja: 'ロケット' },
      pattern: [
        '....##....',
        '...####...',
        '...####...',
        '..######..',
        '..##..##..',
        '..######..',
        '.########.',
        '.###..###.',
        '##..##..##',
        '....##....'
      ]
    },
    // --- 15x15 ---
    {
      id: 'lantern-15',
      size: 15,
      color: '#8f4739',
      names: { en: 'Lantern', 'zh-TW': '燈籠', 'zh-CN': '灯笼', ja: 'ちょうちん' },
      pattern: [
        '......###......',
        '.....#####.....',
        '....#######....',
        '..###########..',
        '.###.#####.###.',
        '.###.#####.###.',
        '.###.#####.###.',
        '#####.###.#####',
        '#####.###.#####',
        '.###.#####.###.',
        '.###.#####.###.',
        '..###########..',
        '....#######....',
        '.....#####.....',
        '......###......'
      ]
    },
    {
      id: 'whale-15',
      size: 15,
      color: '#34586c',
      names: { en: 'Whale', 'zh-TW': '鯨魚', 'zh-CN': '鲸鱼', ja: 'クジラ' },
      pattern: [
        '...##..#..##...',
        '....#..#..#....',
        '.......##......',
        '....#####......',
        '..#########..#.',
        '.###########.##',
        '####.#######.##',
        '############.##',
        '###############',
        '.#############.',
        '..###########..',
        '...#########...',
        '###############',
        '.##..##..##..##',
        '..##..##..##...'
      ]
    },
    {
      id: 'owl-15',
      size: 15,
      color: '#6b5344',
      names: { en: 'Owl', 'zh-TW': '貓頭鷹', 'zh-CN': '猫头鹰', ja: 'フクロウ' },
      pattern: [
        '..##.......##..',
        '.####.###.####.',
        '.#############.',
        '##...#####...##',
        '#.##.#####.##.#',
        '#.##..###..##.#',
        '##...#####...##',
        '.######.######.',
        '.#####...#####.',
        '######.#.######',
        '#####.###.#####',
        '.####.###.####.',
        '..###########..',
        '...##.###.##...',
        '..###.....###..'
      ]
    },
    // --- 20x20 ---
    {
      id: 'castle-20',
      size: 20,
      color: '#4a544c',
      names: { en: 'Castle', 'zh-TW': '城堡', 'zh-CN': '城堡', ja: 'お城' },
      pattern: [
        '##.##..........##.##',
        '#####..........#####',
        '#####...####...#####',
        '.###...######...###.',
        '.###..########..###.',
        '.###..###..###..###.',
        '.###..########..###.',
        '.###.##.####.##.###.',
        '####################',
        '####################',
        '###..###.##.###..###',
        '###..###.##.###..###',
        '###..###.##.###..###',
        '####################',
        '####...######...####',
        '####...##..##...####',
        '####...##..##...####',
        '####...##..##...####',
        '####################',
        '####################'
      ]
    },
    {
      id: 'fuji-20',
      size: 20,
      color: '#3d5866',
      names: { en: 'Mt. Fuji', 'zh-TW': '富士日出', 'zh-CN': '富士日出', ja: '富士山' },
      pattern: [
        '.............#####..',
        '............#######.',
        '............#######.',
        '............#######.',
        '.......######.......',
        '......########......',
        '......##.##.##......',
        '.....##..##..##.....',
        '.....##......##.....',
        '....###.####.###....',
        '...####.####.####...',
        '..################..',
        '.##################.',
        '####################',
        '####################',
        '..####..####..####..',
        '####..####..####..##',
        '####################',
        '..###...###...###...',
        '####################'
      ]
    }
  ];

  function getBuiltinPuzzles() {
    return BUILTIN_PUZZLES.map(p => {
      const parsed = parsePattern(p.pattern);
      const clues = computeClues(parsed.w, parsed.h, parsed.grid);
      return {
        ...p,
        w: parsed.w,
        h: parsed.h,
        grid: parsed.grid,
        clues
      };
    });
  }

  return {
    parsePattern,
    computeLineClues,
    computeClues,
    solveLineDP,
    solvePureLogic,
    analyzePuzzle,
    evaluateLineClues,
    isBoardSolved,
    findHint,
    encodePuzzle,
    decodePuzzle,
    generatePurePuzzle,
    getBuiltinPuzzles
  };
});
