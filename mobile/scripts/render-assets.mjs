/**
 * 아이콘·시작 화면 원본을 만든다 (resources/*.png → `npm run assets` 가 각 크기로 펼친다).
 * 마크는 사이트 머리의 노트 아이콘과 같은 모양이다.
 */
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'resources');
mkdirSync(out, { recursive: true });

const CREAM = '#FAF9F5';
const CORAL = '#A9583E';
const DARK = '#181715';

/** 노트 + 펜 (lucide NotebookPen 의 선) — size 안에 scale 배로 가운데 놓는다 */
function mark(size, scale, stroke) {
  const s = (size * scale) / 24;
  const off = (size - 24 * s) / 2;
  return `<g transform="translate(${off} ${off}) scale(${s})" fill="none" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/>
    <path d="M2 6h4"/><path d="M2 10h4"/><path d="M2 14h4"/><path d="M2 18h4"/>
    <path d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/>
  </g>`;
}

const svg = (size, body, bg) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : ''}${body}</svg>`);

const jobs = [
  // 단색 배경 아이콘 (iOS · 구형 Android)
  ['icon-only.png', svg(1024, mark(1024, 0.56, CORAL), CREAM)],
  // Android 적응형 아이콘: 앞(마크, 안전 영역 안) + 뒤(배경)
  ['icon-foreground.png', svg(1024, mark(1024, 0.4, CORAL))],
  ['icon-background.png', svg(1024, '', CREAM)],
  // 시작 화면
  ['splash.png', svg(2732, mark(2732, 0.16, CORAL), CREAM)],
  ['splash-dark.png', svg(2732, mark(2732, 0.16, '#E8A58F'), DARK)],
];

for (const [name, buf] of jobs) {
  await sharp(buf).png().toFile(join(out, name));
  console.log('만듦:', name);
}
