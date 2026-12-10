/**
 * 아이콘·시작 화면 원본을 만든다 (resources/*.png → `npm run assets` 가 각 크기로 펼친다).
 * - 아이콘 마크: 사이트 머리의 노트 아이콘(NotebookPen)과 같은 모양
 * - 시작 화면(splash / splash-dark): Chrome headless + Paperlogy 웹폰트로 렌더링해
 *   아이콘, 앱 이름, 마케팅 문구, 핵심 기능 배지를 선명하게 담는다.
 * - Android 12+ 하단 브랜딩 이미지(splash_branding.png)도 함께 생성한다.
 */
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const mobileDir = join(scriptsDir, '..');
const repoRoot = join(mobileDir, '..');
const out = join(mobileDir, 'resources');
const fontsDir = join(repoRoot, 'public', 'fonts');
mkdirSync(out, { recursive: true });

const CREAM = '#FAF9F5';
const CORAL = '#A9583E';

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

const iconSvg = (size, body, bg) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${
      bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : ''
    }${body}</svg>`
  );

// 1) 앱 아이콘 원본 (기존과 동일한 크림 바탕 + 코랄 노트 마크)
const iconJobs = [
  ['icon-only.png', iconSvg(1024, mark(1024, 0.56, CORAL), CREAM)],
  ['icon-foreground.png', iconSvg(1024, mark(1024, 0.4, CORAL))],
  ['icon-background.png', iconSvg(1024, '', CREAM)],
];

for (const [name, buf] of iconJobs) {
  await sharp(buf).png().toFile(join(out, name));
  console.log('만듦:', name);
}

// 2) Paperlogy 웹폰트 Data URI (Chrome headless 에서 100% 확실하게 로드)
function fontFaceCss() {
  const weights = [
    [400, 'Paperlogy-4Regular.woff2'],
    [500, 'Paperlogy-5Medium.woff2'],
    [600, 'Paperlogy-6SemiBold.woff2'],
    [700, 'Paperlogy-7Bold.woff2'],
  ];
  return weights
    .map(([weight, file]) => {
      const p = join(fontsDir, file);
      if (!existsSync(p)) return '';
      const b64 = readFileSync(p).toString('base64');
      return `@font-face {
        font-family: 'Paperlogy';
        font-style: normal;
        font-weight: ${weight};
        src: url('data:font/woff2;base64,${b64}') format('woff2');
      }`;
    })
    .join('\n');
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  throw new Error('Chrome 실행 파일을 찾을 수 없습니다. CHROME_PATH 환경 변수를 지정해 주세요.');
}

function renderHtmlToPng({ html, width, height, outPath, transparent = false }) {
  const chrome = findChrome();
  const tmpHtml = join(tmpdir(), `krctech-splash-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
  writeFileSync(tmpHtml, html, 'utf8');
  try {
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--window-size=${width},${height}`,
      `--screenshot=${outPath}`,
    ];
    if (transparent) args.push('--default-background-color=00000000');
    args.push(`file://${tmpHtml}`);
    execFileSync(chrome, args, { stdio: 'pipe' });
  } finally {
    rmSync(tmpHtml, { force: true });
  }
}

const FONT_CSS = fontFaceCss();

function splashHtml({ dark }) {
  const t = dark
    ? {
        bg: '#181715',
        grid: 'rgba(230, 223, 216, 0.065)',
        glow: 'rgba(232, 165, 143, 0.16)',
        tileBg: 'linear-gradient(145deg, #2A2421 0%, #201C19 100%)',
        tileBorder: 'rgba(232, 165, 143, 0.28)',
        tileShadow:
          '0 34px 72px -18px rgba(0, 0, 0, 0.68), 0 10px 24px -6px rgba(0, 0, 0, 0.45), inset 0 2px 0 rgba(255, 255, 255, 0.08)',
        markStroke: '#E8A58F',
        title: '#FAF9F5',
        accentBar: 'linear-gradient(90deg, #E8A58F 0%, #CC785C 100%)',
        tagline: '#D7CEC0',
        taglineStrong: '#E8A58F',
        chipBg: '#24211E',
        chipBorder: '#3A352F',
        chipText: '#D7CEC0',
        footer: '#8A857A',
      }
    : {
        bg: '#FAF9F5',
        grid: 'rgba(169, 88, 62, 0.065)',
        glow: 'rgba(204, 120, 92, 0.14)',
        tileBg: 'linear-gradient(145deg, #FBF3EF 0%, #F4E2D8 100%)',
        tileBorder: 'rgba(169, 88, 62, 0.18)',
        tileShadow:
          '0 30px 68px -18px rgba(138, 71, 50, 0.22), 0 10px 24px -8px rgba(20, 20, 19, 0.06), inset 0 2px 0 rgba(255, 255, 255, 0.9)',
        markStroke: '#A9583E',
        title: '#141413',
        accentBar: 'linear-gradient(90deg, #CC785C 0%, #A9583E 100%)',
        tagline: '#3D3D3A',
        taglineStrong: '#A9583E',
        chipBg: '#F4EFE6',
        chipBorder: '#E5DDD1',
        chipText: '#55534E',
        footer: '#8A857A',
      };

  // 모든 핵심 요소는 2732×2732 중앙 안전 영역(가로 ≤ 1020px, 세로 ≤ 1200px) 안에 배치해
  // 세로 비율이 긴 스마트폰(iPhone/Galaxy)과 가로 태블릿(iPad) 어디에서도 잘리지 않는다.
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<style>
  ${FONT_CSS}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 2732px;
    height: 2732px;
    overflow: hidden;
    background: ${t.bg};
    font-family: 'Paperlogy', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif;
    -webkit-font-smoothing: antialiased;
    text-rendering: geometricPrecision;
  }
  .canvas {
    position: relative;
    width: 2732px;
    height: 2732px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: ${t.bg};
  }
  /* SVG 배경(방안지 그리드 + 코랄 글로우) — CSS mask 타일 경계 없이 전 영역 균일 렌더링 */
  .bg-svg {
    position: absolute;
    inset: 0;
    width: 2732px;
    height: 2732px;
    pointer-events: none;
  }
  .safe {
    position: relative;
    z-index: 1;
    width: 1020px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    transform: translateY(-24px);
  }
  .icon-tile {
    width: 292px;
    height: 292px;
    border-radius: 72px;
    background: ${t.tileBg};
    border: 3px solid ${t.tileBorder};
    box-shadow: ${t.tileShadow};
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .title {
    margin-top: 66px;
    font-size: 92px;
    font-weight: 700;
    letter-spacing: -0.03em;
    line-height: 1.15;
    color: ${t.title};
  }
  .rule {
    width: 84px;
    height: 6px;
    border-radius: 999px;
    background: ${t.accentBar};
    margin: 40px 0 38px;
  }
  .tagline {
    font-size: 46px;
    font-weight: 500;
    letter-spacing: -0.02em;
    line-height: 1.5;
    color: ${t.tagline};
  }
  .tagline .accent {
    color: ${t.taglineStrong};
    font-weight: 700;
  }
  .chips {
    margin-top: 56px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 16px;
    flex-wrap: nowrap;
  }
  .chip {
    padding: 15px 28px;
    border-radius: 999px;
    background: ${t.chipBg};
    border: 2px solid ${t.chipBorder};
    font-size: 30px;
    font-weight: 500;
    letter-spacing: -0.015em;
    color: ${t.chipText};
    white-space: nowrap;
  }
  .footer {
    margin-top: 74px;
    font-size: 28px;
    font-weight: 400;
    letter-spacing: 0.02em;
    color: ${t.footer};
  }
</style>
</head>
<body>
  <div class="canvas">
    <svg class="bg-svg" viewBox="0 0 2732 2732" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <pattern id="draftGrid" width="64" height="64" patternUnits="userSpaceOnUse">
          <path d="M 64 0 L 0 0 0 64" fill="none" stroke="${t.grid}" stroke-width="2" />
        </pattern>
        <radialGradient id="gridFade" cx="50%" cy="48%" r="34%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="58%" stop-color="#ffffff" stop-opacity="0.45" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </radialGradient>
        <mask id="gridMask">
          <rect width="2732" height="2732" fill="url(#gridFade)" />
        </mask>
        <radialGradient id="coralGlow" cx="50%" cy="43%" r="24%">
          <stop offset="0%" stop-color="${t.glow}" />
          <stop offset="100%" stop-color="${t.bg}" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect width="2732" height="2732" fill="url(#draftGrid)" mask="url(#gridMask)" />
      <rect width="2732" height="2732" fill="url(#coralGlow)" />
    </svg>
    <main class="safe">
      <div class="icon-tile">
        <svg width="160" height="160" viewBox="0 0 24 24" fill="none" stroke="${t.markStroke}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
          <path d="M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4"/>
          <path d="M2 6h4"/><path d="M2 10h4"/><path d="M2 14h4"/><path d="M2 18h4"/>
          <path d="M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"/>
        </svg>
      </div>
      <h1 class="title">기술박사의 농공노트</h1>
      <div class="rule"></div>
      <p class="tagline">
        농업토목 설계의 기준,<br />
        내 손안의 <span class="accent">AI 실무 파트너</span>
      </p>
      <div class="chips">
        <span class="chip">AI 질문</span>
        <span class="chip">실무요령</span>
        <span class="chip">관계법령</span>
        <span class="chip">기술사노트</span>
      </div>
      <p class="footer">한국농어촌공사 농업토목 실무 워크스페이스</p>
    </main>
  </div>
</body>
</html>`;
}

/** Android 12+ SplashScreen API 하단 브랜딩 이미지 (200dp × 80dp @ xxxhdpi = 800 × 320px) */
function androidBrandingHtml({ dark }) {
  const titleColor = dark ? '#FAF9F5' : '#141413';
  const subColor = dark ? '#D7CEC0' : '#3D3D3A';
  const accentColor = dark ? '#E8A58F' : '#A9583E';
  const metaColor = '#8A857A';
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<style>
  ${FONT_CSS}
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 800px;
    height: 320px;
    overflow: hidden;
    background: transparent;
    font-family: 'Paperlogy', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif;
    -webkit-font-smoothing: antialiased;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
  }
  .title {
    font-size: 56px;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: ${titleColor};
    line-height: 1.2;
  }
  .tagline {
    margin-top: 14px;
    font-size: 31px;
    font-weight: 500;
    letter-spacing: -0.02em;
    color: ${subColor};
    line-height: 1.3;
  }
  .tagline .accent {
    color: ${accentColor};
    font-weight: 700;
  }
  .meta {
    margin-top: 16px;
    font-size: 22px;
    font-weight: 400;
    letter-spacing: 0.01em;
    color: ${metaColor};
  }
</style>
</head>
<body>
  <div class="title">기술박사의 농공노트</div>
  <div class="tagline">농업토목 설계의 기준, 내 손안의 <span class="accent">AI 실무 파트너</span></div>
  <div class="meta">AI 질문 · 실무요령 · 관계법령 · 기술사노트</div>
</body>
</html>`;
}

// 3) iOS · Android 시작 화면 원본 (2732×2732)
renderHtmlToPng({ html: splashHtml({ dark: false }), width: 2732, height: 2732, outPath: join(out, 'splash.png') });
console.log('만듦: splash.png');

renderHtmlToPng({ html: splashHtml({ dark: true }), width: 2732, height: 2732, outPath: join(out, 'splash-dark.png') });
console.log('만듦: splash-dark.png');

// 4) Android 12+ 하단 브랜딩 이미지 (800×320 투명 PNG → android res 에 배치)
const androidLightDir = join(mobileDir, 'android/app/src/main/res/drawable-xxxhdpi');
const androidDarkDir = join(mobileDir, 'android/app/src/main/res/drawable-night-xxxhdpi');
if (existsSync(join(mobileDir, 'android/app/src/main/res'))) {
  mkdirSync(androidLightDir, { recursive: true });
  mkdirSync(androidDarkDir, { recursive: true });
  renderHtmlToPng({
    html: androidBrandingHtml({ dark: false }),
    width: 800,
    height: 320,
    outPath: join(androidLightDir, 'splash_branding.png'),
    transparent: true,
  });
  renderHtmlToPng({
    html: androidBrandingHtml({ dark: true }),
    width: 800,
    height: 320,
    outPath: join(androidDarkDir, 'splash_branding.png'),
    transparent: true,
  });
  console.log('만듦: Android 12+ splash_branding.png (light/dark)');
}
