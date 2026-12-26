// Original minimalist Nonogram board icon (Muji-inspired sage green & warm paper).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

// 4x4 iconic pattern inside a rounded frame
const grid = [
  [1, 1, 0, 1],
  [1, 0, 1, 1],
  [0, 1, 1, 1],
  [1, 1, 1, 0]
];

const BG = 0x2f5a4a;
const PAPER = 0xf4f1ea;
const FILLED = 0x263029;
const CROSS = 0x9aa39b;

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const pad = n * 0.16;
  const board = n - pad * 2;
  const cell = board / 4;
  const line = Math.max(1.5, n * 0.014);
  const inner = Math.max(2, n * 0.025);

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let color = BG;
      const bx = x - pad;
      const by = y - pad;
      if (bx >= 0 && bx < board && by >= 0 && by < board) {
        const cx = Math.min(3, Math.floor(bx / cell));
        const cy = Math.min(3, Math.floor(by / cell));
        const lx = bx - cx * cell;
        const ly = by - cy * cell;
        if (lx < line || lx > cell - line || ly < line || ly > cell - line) {
          color = BG;
        } else if (grid[cy][cx] === 1) {
          color = (lx > inner && lx < cell - inner && ly > inner && ly < cell - inner) ? PAPER : BG;
        } else {
          // Subtle X mark on empty squares
          const dx = Math.abs(lx - cell / 2);
          const dy = Math.abs(ly - cell / 2);
          const maxSpan = cell * 0.24;
          const diag = Math.abs(dx - dy);
          color = (dx < maxSpan && dy < maxSpan && diag < Math.max(1.2, n * 0.018)) ? CROSS : BG;
          // Draw faint paper inset so empty squares stay balanced
          if (color === BG) color = 0x3b6857;
          else color = 0xd9e1da;
        }
      }
      void FILLED;
      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated Nonogram icons (180, 192, 512).');
