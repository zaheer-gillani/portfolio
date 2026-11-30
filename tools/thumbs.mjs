// Screenshot each demo app for the Work cards → WebP thumbnails.
import { createRequire } from 'module';
const require = createRequire('/Users/zaheergillani/OmniRoute/node_modules/');
const { chromium } = require('playwright');
const sharp = require('sharp');

const base = 'http://127.0.0.1:8902/apps/';
const out = '/Applications/cloude ai/online job /02_PORTFOLIO/portfolio-v2/img/work/';
const phone = { width: 390, height: 844 }, desk = { width: 1280, height: 800 };
const apps = [
  ['snooker', phone], ['garage', desk], ['wfm', phone], ['pizza', phone], ['dukaan', desk],
  ['flourmill', desk], ['sim', phone], ['amir', phone], ['afro', desk], ['gold', desk],
];
const only = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
for (const [slug, vp] of apps) {
  if (only.length && !only.includes(slug)) continue;
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: vp === phone, hasTouch: vp === phone });
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-11-12T14:30:00'));   // a normal Thursday afternoon, not 00:25 on the 1st
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(base + slug + '/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  if (slug === 'gold') { for (let i = 0; i < 12; i++) await page.click('#step'); }
  const buf = await page.screenshot();
  // card thumbnail: 16:10 crop from the top, 800 px wide
  // desk: 16:10 at 800 px wide · phone: the top 390×720 of the screen at 300 px wide
  const w = vp.width * 2, h = vp === phone ? 1440 : Math.round(w * 10 / 16);
  await sharp(buf).extract({ left: 0, top: 0, width: w, height: h }).resize(vp === phone ? 300 : 800).webp({ quality: 74 }).toFile(out + slug + '.webp');
  console.log(slug, errs.length ? 'ERRORS: ' + errs.join(' | ') : 'ok');
  await ctx.close();
}
await browser.close();
