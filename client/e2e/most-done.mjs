// End-to-end check of "end the turn when most players are done" on the server version.
// Three children: two pressing Ready end the turn. Four children: two pressing Ready cut the turn by a quarter.
//
//   KC_URL=http://localhost:8080 node e2e/most-done.mjs
//
// Screenshots land in e2e/out/most-done-*.png. PW_CHROMIUM can point at an installed Chromium.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const url = (process.env.KC_URL ?? 'http://localhost:8080').replace(/\/$/, '') + '/';
const out = new URL('./out/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const problems = [];
const shot = (page, name) => page.screenshot({ path: `${out}most-done-${name}.png` });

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
  await form.locator('select').first().selectOption('60');
  const box = form.getByRole('checkbox', { name: /Koniec tury, gdy większość skończy/ });
  check(await box.isChecked(), 'the option is on for a new game');
  await form.getByRole('radio', { name: `Graczy: ${children}` }).click();
  for (let i = 0; i < 7 - children; i++) await form.locator('.seats select').nth(i).selectOption('AI_BEGINNER');
  if (screenshotForm) {
    await box.scrollIntoViewIfNeeded();
    await form.screenshot({ path: `${out}most-done-1-new-game.png` });
  }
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
    await page.getByText(/1\/60/).first().waitFor();
    const tour = page.getByRole('dialog', { name: 'Jak grać' });
    if (await tour.waitFor({ timeout: 8000 }).then(() => true, () => false)) {
      await tour.getByRole('button', { name: 'Pomiń' }).click();
      await tour.waitFor({ state: 'hidden' });
    }
  }
  return kids;
}

const secondsLeft = async (page) => {
  const [m, s] = ((await page.locator('.big-num.gold-light').first().textContent()) ?? '0:0').split(':').map(Number);
  return m * 60 + s;
};

try {
  // three children: two of three is most, the turn ends without waiting for the clock
  const three = await game(3, true);
  await three[0].getByText('Tura skończy się wcześniej').first().waitFor();
  await shot(three[0], '2-hint');
  await three[0].getByRole('button', { name: /Gotowe/ }).first().click();
  await three[1].getByRole('button', { name: /Gotowe/ }).first().click();
  for (const page of three) await page.getByText(/2\/60/).first().waitFor({ timeout: 15000 });
  check(true, 'three children: two Ready end turn 1 (90 s on the clock), the third does not have to wait');

  // four children: two of four is half, a quarter of 90 s is cut, the turn goes on
  const four = await game(4, false);
  const before = await secondsLeft(four[2]);
  await four[0].getByRole('button', { name: /Gotowe/ }).first().click();
  await four[1].getByRole('button', { name: /Gotowe/ }).first().click();
  await four[2].getByText('tura skrócona o 1/4').first().waitFor({ timeout: 10000 });
  await four[2].waitForTimeout(1200);
  const after = await secondsLeft(four[2]);
  check(after <= 68 && before - after >= 15, `four children: half Ready cut the clock from ${before} s to ${after} s`);
  check((await four[2].getByText(/1\/60/).count()) > 0, 'four children: the turn is still turn 1');
  await shot(four[2], '3-shortened');

  check(problems.length === 0, `no errors in the browsers${problems.length ? ': ' + problems.join('; ') : ''}`);
} finally {
  await browser.close();
}
