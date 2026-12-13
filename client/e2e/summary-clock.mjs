// End-to-end check of "the next turn's clock waits for the turn summary" on the server version.
// Three children: after a turn the clock stands still; one closing the summary is not enough, two of three start it
// for everyone, also for the child still reading.
//
//   KC_URL=http://localhost:8080 node e2e/summary-clock.mjs
//
// Screenshots land in e2e/out/summary-clock-*.png. PW_CHROMIUM can point at an installed Chromium.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const url = (process.env.KC_URL ?? 'http://localhost:8080').replace(/\/$/, '') + '/';
const out = new URL('./out/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const problems = [];
const shot = (page, name) => page.screenshot({ path: `${out}summary-clock-${name}.png` });

async function open(who) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'pl-PL' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${who}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`${who} console: ${m.text()}`));
  await page.goto(url);
  return page;
}

function check(ok, what) {
  if (!ok) throw new Error(what);
  console.log('ok:', what);
}

/** The host opens a room for {children} children with a 60 s turn and the option on; everyone joins and starts. */
async function game(children, screenshotForm) {
  const host = await open('host');
  await host.getByRole('button', { name: /Nowa gra/ }).click();
  const form = host.locator('form', { has: host.getByRole('button', { name: 'Załóż pokój' }) });
  await form.locator('select').first().selectOption('180');
  const box = form.getByRole('checkbox', { name: /Koniec tury, gdy większość skończy/ });
  check(await box.isChecked(), 'the option is on for a new game');
  await form.getByRole('radio', { name: `Graczy: ${children}` }).click();
  for (let i = 0; i < 7 - children; i++) await form.locator('.seats select').nth(i).selectOption('AI_BEGINNER');
  await form.getByRole('button', { name: 'Załóż pokój' }).click();
  await host.getByText('Podaj graczom ten kod').waitFor();
  const code = ((await host.textContent('body')).match(/room=(\d{6})/) ?? [])[1];
  const kids = [];
  for (let i = 0; i < children; i++) {
    const page = await open(`child ${i}`);
    await page.getByRole('button', { name: /Dołącz do gry/ }).click();
    const join = page.locator('form').first();
    await join.locator('input').nth(0).fill(code);
    await join.locator('input').nth(1).fill(`Dziecko${i + 1}`);
    await join.locator('.who-pick').first().click();
    await join.locator('.avatar-pick').first().click();
    await join.getByRole('button', { name: 'Dołącz' }).click();
    kids.push(page);
  }
  await host.getByText(`Dziecko${children}`).first().waitFor();
  await host.getByRole('button', { name: 'Zaczynamy!' }).click();
  for (const page of kids) {
    await page.getByText(/1 \/ 60/).first().waitFor();
    const tour = page.getByRole('dialog', { name: 'Jak grać' });
    if (await tour.waitFor({ timeout: 8000 }).then(() => true, () => false)) {
      await tour.getByRole('button', { name: 'Pomiń' }).click();
      await tour.waitFor({ state: 'hidden' });
    }
  }
  return kids;
}

const timeText = async (page) => (await page.locator('.big-num.gold-light').first().textContent()) ?? '';


try {
  const kids = await game(3);
  // two of three press Ready ("end when most are done" is on): turn 1 ends and every child sees its summary
  for (const page of kids.slice(0, 2)) await page.getByRole('button', { name: /Gotowe/ }).first().click();
  for (const page of kids) await page.getByRole('button', { name: /Dalej: tura 2/ }).waitFor({ timeout: 15000 });
  check(true, 'turn 1 ended, every child sees the summary');
  await kids[0].getByText('Czas tury 2 stoi').first().waitFor();
  await shot(kids[0], '1-summary');

  await kids[0].waitForTimeout(2500);
  check(/przeczytało: 0 z 3/.test(await timeText(kids[0])), `the clock stands still while all read: "${await timeText(kids[0])}"`);

  await kids[0].getByRole('button', { name: /Dalej: tura 2/ }).click();
  await kids[0].getByText('przeczytało: 1 z 3').first().waitFor({ timeout: 5000 });
  await kids[0].waitForTimeout(1500);
  check(/przeczytało: 1 z 3/.test(await timeText(kids[0])), 'one of three closed it: the clock still waits');
  await shot(kids[0], '2-one-of-three');

  await kids[1].getByRole('button', { name: /Dalej: tura 2/ }).click();
  for (const page of kids) await page.locator('.big-num.gold-light', { hasText: /^\d+:\d\d$/ }).first().waitFor({ timeout: 5000 });
  const third = await timeText(kids[2]);
  const [m, s] = third.split(':').map(Number);
  check(m * 60 + s >= 260, `two of three closed it: the clock started for everyone, the third child (still reading) sees ${third}`);
  check(await kids[2].getByRole('button', { name: /Dalej: tura 2/ }).isVisible(), 'the third child may still read the summary');
  await shot(kids[2], '3-clock-runs');

  check(problems.length === 0, `no errors in the browsers${problems.length ? ': ' + problems.join('; ') : ''}`);
} finally {
  await browser.close();
}
