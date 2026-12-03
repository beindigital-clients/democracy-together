#!/usr/bin/env node
// Democracy Together reinforced brochure (10 A4 pages), French only.
//
//   node design/plaquette/build-renforcee.mjs
//
// Prints plaquette-renforcee.html to PDF and writes one PNG preview per page,
// plus an overview as the folded booklet reads. It reuses visuels.js and the
// globe-*.svg files written by build.mjs: run build.mjs first on a fresh
// checkout where they are missing.
//
// Dependencies come from the repo's node_modules (@playwright/test). If the
// pinned Playwright browser is missing, set PLAYWRIGHT_CHROMIUM_PATH to an
// installed chrome-headless-shell.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const HERE = dirname(fileURLToPath(import.meta.url));
const PDF = 'democracy-together-plaquette-renforcee-a4-fr.pdf';
const PREVIEWS = join(HERE, 'apercu', 'renforcee');

for (const f of ['visuels.js', 'globe-monde.svg', 'globe-couverture.svg', 'globe-afrique-europe-ameriques.svg']) {
  if (!existsSync(join(HERE, f))) throw new Error(`${f} is missing: run node design/plaquette/build.mjs first`);
}

const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
);
const page = await browser.newPage({ viewport: { width: 1240, height: 1754 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(join(HERE, 'plaquette-renforcee.html')).href, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
const missing = await page.evaluate(() =>
  ['500 20px Newsreader', 'italic 400 20px Newsreader', '400 12px "IBM Plex Sans"', '500 12px "IBM Plex Mono"'].filter(
    (f) => !document.fonts.check(f),
  ),
);
if (missing.length) throw new Error(`Fonts not loaded: ${missing.join(', ')}`);

// Fit guard: every .zone is a box of fixed size. Report, in mm, the room left
// under its last line; a negative room means the text overflows the box.
const report = await page.evaluate(() =>
  [...document.querySelectorAll('.page')].map((p, i) => {
    const mm = 96 / 25.4;
    const zones = [...p.querySelectorAll('.zone')].map((z) => {
      const top = z.getBoundingClientRect().top;
      const used = Math.max(...[...z.children].map((c) => c.getBoundingClientRect().bottom)) - top;
      const box = z.getBoundingClientRect().height;
      return { name: z.dataset.zone, room: Math.round(((box - used) / mm) * 10) / 10 };
    });
    return { page: i + 1, zones };
  }),
);
let fits = true;
for (const { page: n, zones } of report) {
  const parts = zones.map((z) => `${z.name} ${z.room >= 0 ? `${z.room}mm` : `OVERFLOW ${-z.room}mm`}`);
  if (zones.some((z) => z.room < 0)) fits = false;
  console.log(`page ${n}: ${parts.join(' · ') || 'no zone'}`);
}

await page.pdf({ path: join(HERE, PDF), preferCSSPageSize: true, printBackground: true });
console.log(`${PDF}`);

mkdirSync(PREVIEWS, { recursive: true });
const pages = await page.$$('.page');
for (const [i, el] of pages.entries()) await el.screenshot({ path: join(PREVIEWS, `page-${i + 1}.png`) });
// Overview as the folded booklet reads: cover, spreads (2-3, 4-5, ...), back cover.
// If the brochure gets shorter, old page-N.png files beyond the last page stay on disk: tidy them by hand.
const shot = (i) =>
  `<img src="data:image/png;base64,${readFileSync(join(PREVIEWS, `page-${i}.png`)).toString('base64')}">`;
const groups = [[1]];
for (let n = 2; n < pages.length; n += 2) groups.push([n, n + 1].filter((m) => m < pages.length));
groups.push([pages.length]);
const sheet = await browser.newPage({ viewport: { width: 2000, height: 1000 } });
await sheet.setContent(
  `<style>body{margin:0;padding:40px;background:#cfccc3;display:grid;grid-template-columns:repeat(3,auto);gap:40px 56px;justify-content:start}
  .s{display:flex;box-shadow:0 2px 10px rgba(0,0,0,.18)}img{width:260px;display:block}</style>` +
    groups.map((g) => `<div class="s">${g.map(shot).join('')}</div>`).join(''),
  { waitUntil: 'load' },
);
await sheet.screenshot({ path: join(PREVIEWS, 'planche.png'), fullPage: true });
await browser.close();
console.log('previews in apercu/renforcee/');
if (!fits) process.exitCode = 1;
