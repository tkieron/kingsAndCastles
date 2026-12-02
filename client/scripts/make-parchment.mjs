// Draws src/assets/parchment.svg (the burnt sheet, made with SVG filters) into src/assets/parchment.png.
// The game uses the PNG: a ready picture looks the same in every browser, while filters inside an SVG
// border image are not drawn everywhere. Run after changing the SVG:  node scripts/make-parchment.mjs
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const svg = readFileSync(new URL('../src/assets/parchment.svg', import.meta.url), 'utf8');
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 240, height: 240 }, deviceScaleFactor: 2 });
await page.setContent(`<body style="margin:0;background:transparent">${svg}</body>`);
await page.screenshot({ path: new URL('../src/assets/parchment.png', import.meta.url).pathname, omitBackground: true });
await browser.close();
