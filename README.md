# Nonogram

Pure-logic Nonogram / Picture Cross puzzles from 5×5 to 20×20 — no hearts, no energy limits, no guessing, no ads. Works 100% offline.

- Planned live URL: https://peterkuo.github.io/nonogram-picross/
- Directory: https://peterkuo.github.io/webApps/
- Current release: `v001 · Beta`

## Features

- **Pure-logic curated library (14 puzzles)**: 5×5, 10×10, 15×15, and 20×20 artworks, every one mathematically verified line-solvable with zero guessing.
- **No hearts, no energy, no ads**: Unlimited undo/redo and zero-penalty logical hints that highlight a forced row/column deduction or gently flag mistakes.
- **Smooth drag painting**: Pointer-event dragging with soft axis lock for mouse and touch; right-click toggles `×` marks on desktop. Auto-strikes completed clues and optionally auto-marks `×` on solved lines.
- **Random pure-logic generator**: Seeded deterministic 5×5, 10×10, and 15×15 puzzles verified line-solvable before loading.
- **Custom puzzle creator & spoiler-free sharing**: Draw your own 5×5–20×20 puzzle with live pure-logic uniqueness checking, save locally, and share via compact `#c=` URL hashes. Titles stay hidden until the puzzle is solved.
- **Offline-first & private**: Zero runtime CDN dependencies, single-file downloadable HTML (`Ctrl+S` / `⌘S`), and one-click JSON backup/restore.

## Usage & Platforms

Works in modern mobile, tablet, and desktop browsers (iOS Safari, Android Chrome, desktop Chrome/Edge/Firefox). Add to Home Screen via Safari **Share → Add to Home Screen** or Chrome **⋮ → Install / Add to Home screen**.

- **Updates**: Browser visits check automatically. Installed standalone apps update manually inside **?** → **Check for updates and install**. Downloaded offline HTML files stay fixed at their release version.
- **Keyboard shortcuts**: `X` toggles Fill / Mark `×`, `Ctrl+Z` / `⌘Z` undoes, `Ctrl+Y` / `Ctrl+Shift+Z` redoes, `Ctrl+S` / `⌘S` downloads offline HTML, `?` opens Help.

## Privacy & Analytics

- All progress, custom puzzles, and preferences stay strictly in local browser storage (`localStorage`). Nothing is uploaded.
- Online visits on the official GitHub Pages URL send one anonymous page-view hit to GoatCounter (`https://taione.goatcounter.com/count`) using the fixed path `/nonogram-picross/`. URL hashes (`#c=...`), query parameters, and gameplay data are never sent. Local preview, installed offline usage, and downloaded HTML files never report analytics.

## Development

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

## Author & License

I write under the pen name **TaiOne**, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they'll bring Taiwan a little closer to your heart.

Licensed under the [MIT License](LICENSE).
