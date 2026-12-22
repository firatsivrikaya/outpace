// One journey per file in ../features. Every step is what a person does, in English and Turkish, on a desktop and a phone.
// Words come from the app's own STRINGS, numbers from the server's view, so a step can't pass on a guess.
import assert from 'node:assert/strict';
import { PERIODS, type Period } from '../../../../shared/view.ts';
import { STRINGS, type Lang } from '../../../../web/src/lib/i18n.ts';
import type { Ctx, Screen } from './harness.ts';

const FUND = 'TEFAS:AAA';
const SLOW = 12_000;

async function until<T>(read: () => Promise<T>, ok: (v: T) => boolean, what: string, timeout = 8000) {
  const end = Date.now() + timeout;
  let last = await read();
  while (!ok(last)) {
    if (Date.now() > end) {
      throw new Error(`${what}: still ${JSON.stringify(last)} after ${timeout}ms`);
    }
    await new Promise((r) => setTimeout(r, 100));
    last = await read();
  }
  return last;
}

// A whole-number amount as the page writes it, in either language.
const amount = (text: string) => Number(text.replace(/[^0-9]/g, '')) * (/[−-]/.test(text) ? -1 : 1);
// A decimal as the owner would type it in this language.
const typed = (c: Ctx, en: string) => (c.lang === 'tr' ? en.replace(/[.,]/g, (m) => (m === '.' ? ',' : '.')) : en);
const card = (c: Ctx, title: string) => c.page.locator('[data-slot=card]', { hasText: title });
const nav = (c: Ctx, index: 0 | 1) => c.page.getByRole('link', { name: c.s.nav[index], exact: true }).first();
const period = (c: Ctx, p: Period) => c.page.getByRole('radio', { name: c.s.periods[p], exact: true });
const dollars = (c: Ctx) => c.page.getByRole('radio', { name: /USD/ });

async function overview(c: Ctx) {
  const { page, s, f, lang } = c;
  await c.step('total-matches-server', async () => {
    await c.open('/');
    const view = await c.view();
    await page.getByText(f.money(view.value.TRY, 'TRY'), { exact: true }).first().waitFor();
    await page.getByText(s.paidTotal(f.money(view.value.TRY - view.periods.all.returns.home.gain, 'TRY')), { exact: false }).waitFor();
    await page.getByRole('heading', { level: 1, name: s.title }).waitFor();
    assert.equal(await page.title(), `${s.brand} · ${s.title}`);
  });
  await c.step('each-period-shows-its-return', async () => {
    const view = await c.view();
    const tiles = page.locator('main section').first();
    for (const p of PERIODS) {
      await c.hit(period(c, p));
      const ret = view.periods[p].returns.home;
      const yearly = ret.perYear !== undefined && ret.perYear !== null;
      const want = f.pct(yearly ? ret.perYear! : ret.ret);
      await until(() => tiles.innerText(), (t) => t.includes(want), `period ${p} return ${want}`);
    }
  });
  await c.step('dollars-switch-the-page', async () => {
    const view = await c.view();
    // The address alone is not a choice, so the language is picked here for the device step below.
    await c.hit(page.getByRole('radio', { name: lang === 'en' ? 'TR' : 'EN', exact: true }));
    await c.hit(page.getByRole('radio', { name: lang.toUpperCase(), exact: true }));
    await c.hit(period(c, 'y'));
    await c.hit(dollars(c));
    await page.getByText(f.money(view.value.USD, 'USD'), { exact: true }).first().waitFor();
    await page.getByText(s.inflation(true, f.pct(view.periods.y.benchmarks.find((b) => b.id === 'uscpi')?.ret.USD ?? null, false)), { exact: false }).first().waitFor();
  });
  await c.step('choices-survive-reload', async () => {
    await c.page.waitForTimeout(300);
    await page.goto(c.gate.url);
    await page.getByRole('heading').first().waitFor();
    await until(() => period(c, 'y').getAttribute('aria-checked'), (v) => v === 'true', 'period after reload');
    assert.equal(await dollars(c).getAttribute('aria-checked'), 'true');
  });
  await c.step('choices-follow-to-another-device', async () => {
    const other = await c.browser.newContext();
    const tab = await other.newPage();
    await tab.goto(c.gate.url);
    await until(() => tab.getByRole('radio', { name: /USD/ }).getAttribute('aria-checked'), (v) => v === 'true', 'currency on the other device');
    await until(() => tab.evaluate('document.documentElement.lang'), (v) => v === lang, 'language on the other device');
    await other.close();
  });
  await c.step('what-moved-over-a-month', async () => {
    await c.open('/', 'sample&period=m');
    await page.getByRole('heading', { name: s.chart.moved }).waitFor();
    assert.equal(await page.getByText(s.sample, { exact: true }).count(), 1);
  });
  await c.step('theme-sticks', async () => {
    await c.open('/');
    await c.hit(page.getByRole('button', { name: s.theme.label }));
    await c.hit(page.getByRole('menuitemradio', { name: s.theme.dark }));
    await until(() => page.evaluate('document.documentElement.classList.contains("dark")'), (v) => v === true, 'dark class');
    await page.waitForTimeout(300);
    await c.open('/');
    await until(() => page.evaluate('document.documentElement.classList.contains("dark")'), (v) => v === true, 'dark class after reload');
  });
  await c.step('sources-can-be-read', async () => {
    await c.hit(page.locator('summary', { hasText: s.allSources }));
    assert.ok((await page.locator('details', { hasText: s.allSources }).locator('li').count()) > 0);
  });
}

async function emptyLedger(c: Ctx) {
  const { page, s } = c;
  await c.step('first-visit-leads-to-the-form', async () => {
    await c.open('/');
    await page.getByRole('heading', { name: s.empty.title }).waitFor();
    await c.hit(page.getByRole('button', { name: s.empty.add }).first());
    await page.getByRole('heading', { level: 1, name: s.tx.title }).waitFor();
    await page.locator('form').waitFor();
    await page.getByText(s.tx.empty, { exact: true }).waitFor();
  });
  await c.step('first-deposit-is-confirmed', async () => {
    const form = page.locator('form');
    await c.field(form, s.detail.tradeCols.kind).selectOption('deposit');
    await c.field(form, s.tx.fields.amount).fill(typed(c, '1,000'));
    await c.hit(form.locator('button[type=submit]'));
    await until(async () => (await c.app.entries()).length, (n) => n === 1, 'the deposit stored');
    await page.waitForTimeout(500);
    assert.equal(await page.getByRole('status').filter({ hasText: s.tx.saved }).count(), 1, `"${s.tx.saved}" is gone half a second after saving`);
  });
  await c.step('first-deposit-fills-the-overview', async () => {
    await c.hit(nav(c, 0));
    await page.getByText(c.f.money(1000, 'TRY'), { exact: true }).first().waitFor();
  });
}

const race = (c: Ctx) => c.page.locator('section', { hasText: c.s.race.have });

async function raceRows(c: Ctx) {
  const rows = race(c).locator('tbody tr');
  const out = [];
  for (let i = 0; i < (await rows.count()); i++) {
    const [name, worth, gap] = await rows.nth(i).locator('td').allInnerTexts();
    out.push({ name, worth: amount(worth), gap: gap.trim() === '' ? null : amount(gap) });
  }
  return out;
}

async function checkRace(c: Ctx) {
  const rows = await raceRows(c);
  assert.ok(rows.length >= 5, `only ${rows.length} rows`);
  assert.deepEqual(rows.map((r) => r.worth), rows.map((r) => r.worth).sort((a, b) => b - a), 'best first');
  const you = rows.filter((r) => r.gap === null);
  assert.equal(you.length, 1, 'one row is yours');
  assert.equal(you[0].name, c.s.chart.value);
  for (const r of rows) {
    if (r.gap !== null) {
      assert.ok(Math.abs(you[0].worth - r.worth - r.gap) <= 2, `${r.name}: ${you[0].worth} - ${r.worth} != ${r.gap}`);
    }
  }
  return rows;
}

async function rankedList(c: Ctx) {
  const { page } = c;
  let lira: Awaited<ReturnType<typeof raceRows>> = [];
  await c.step('best-first-with-the-gaps-right', async () => {
    await c.open('/', 'sample');
    await race(c).getByRole('row', { name: new RegExp(`^${c.s.chart.value}`) }).waitFor();
    lira = await checkRace(c);
    c.note(`${lira.length} rows, portfolio ${lira.findIndex((r) => r.gap === null) + 1}`);
  });
  await c.step('another-period-reranks', async () => {
    await c.hit(period(c, 'y'));
    await until(() => raceRows(c), (r) => JSON.stringify(r) !== JSON.stringify(lira), 'the list after 1Y');
    await checkRace(c);
  });
  await c.step('dollars-swap-the-yardsticks', async () => {
    await c.hit(dollars(c));
    await until(() => raceRows(c), (r) => r.some((x) => x.name.includes(c.lang === 'tr' ? 'ABD' : 'US') || x.name.includes('T-Bill') || x.name.includes('Treasury')), 'a dollar yardstick');
    const rows = await checkRace(c);
    const names = rows.map((r) => r.name);
    assert.notDeepEqual(new Set(names), new Set(lira.map((r) => r.name)), 'dollars use other yardsticks');
  });
  await c.step('real-ledger-agrees-with-the-server', async () => {
    await page.goto(`${c.gate.url}/?lang=${c.lang}&ccy=TRY&period=all`);
    await page.getByRole('heading').first().waitFor();
    const view = await c.view();
    const want = view.periods.all.benchmarks.filter((b) => b.id !== 'uscpi' && b.id !== 'usmoney' && b.worth.TRY !== null);
    c.note(`${want.length} yardsticks have a price on the fake feeds`);
    if (want.length > 0) {
      const rows = await raceRows(c);
      for (const b of want) {
        const row = rows.find((r) => r.name === b.names[c.lang]);
        assert.ok(row, `${b.names[c.lang]} missing`);
        assert.ok(Math.abs(row.worth - b.worth.TRY!) <= 1, `${b.id}: ${row.worth} vs ${b.worth.TRY}`);
      }
    }
  });
}

const chart = (c: Ctx) => c.page.getByRole('img', { name: new RegExp(c.s.chart.title) });
const legend = (c: Ctx, name: string) => c.page.getByRole('button', { name, exact: false }).filter({ has: c.page.locator('svg') });
const chartDate = (c: Ctx) => c.page.locator('section', { hasText: c.s.chart.note }).locator('p').first();

async function chartJourney(c: Ctx) {
  const { page, s, screen } = c;
  const portfolio = () => legend(c, 'Nasdaq 100');
  await c.step('draws-and-names-its-lines', async () => {
    await c.open('/', 'sample');
    await chart(c).waitFor();
    const label = await chart(c).getAttribute('aria-label');
    assert.ok(label?.includes('Nasdaq 100'), label ?? 'no label');
    assert.ok((await page.locator('svg[role=img] path').count()) >= 4);
  });
  await c.step('starts-with-what-fits', async () => {
    assert.equal(await portfolio().getAttribute('aria-pressed'), 'true');
    assert.equal(await legend(c, 'BIST 100').getAttribute('aria-pressed'), 'false');
  });
  await c.step('reads-a-day', async () => {
    const before = [await chartDate(c).innerText(), await portfolio().innerText()];
    await chart(c).scrollIntoViewIfNeeded();
    const box = (await chart(c).boundingBox())!;
    if (screen === 'phone') {
      await page.touchscreen.tap(box.x + box.width * 0.5, box.y + 150);
    } else {
      await page.mouse.move(box.x + box.width * 0.5, box.y + 150);
    }
    await until(() => chartDate(c).innerText(), (d) => d !== before[0], 'the date beside the chart');
    await until(() => portfolio().innerText(), (d) => d !== before[1], 'the value in the list');
    const upright = await page.locator('svg[role=img] line[stroke="var(--muted-foreground)"]').evaluateAll((ls) => ls.filter((l) => l.getAttribute('x1') === l.getAttribute('x2')).length);
    assert.equal(upright, 1, 'one crosshair');
  });
  if (screen === 'desktop') {
    await c.step('reads-a-day-by-keyboard', async () => {
      await page.mouse.move(0, 0);
      await chart(c).focus();
      const today = await chartDate(c).innerText();
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press('ArrowLeft');
      }
      await until(() => chartDate(c).innerText(), (d) => d !== today, 'the date after arrows');
      await page.keyboard.press('Escape');
      await until(() => chartDate(c).innerText(), (d) => d === today, 'the date after Escape');
    });
    await c.step('hovering-a-name-fades-the-rest', async () => {
      await legend(c, 'Nasdaq 100').hover();
      await until(() => page.locator('svg[role=img] path[opacity="0.15"]').count(), (n) => n > 0, 'faded lines');
      await page.mouse.move(0, 0);
    });
  }
  await c.step('a-name-turns-its-line-on-and-it-stays', async () => {
    const gold = legend(c, 'BIST 100');
    await c.hit(gold);
    await until(() => gold.getAttribute('aria-pressed'), (v) => v === 'true', 'BIST on');
    await page.reload();
    await chart(c).waitFor();
    assert.equal(await gold.getAttribute('aria-pressed'), 'true');
  });
  await c.step('dollars-redraw-it', async () => {
    const before = await chart(c).getAttribute('aria-label');
    await c.hit(dollars(c));
    await until(() => chart(c).getAttribute('aria-label'), (l) => l !== before && (l?.includes('$') ?? false), 'the chart in dollars');
  });
  await c.step('a-period-changes-its-range-and-today-has-none', async () => {
    const ticks = () => page.locator('svg[role=img] text').allTextContents();
    const all = await ticks();
    await c.hit(period(c, 'm'));
    await until(ticks, (t) => t.join() !== all.join(), 'the axis after 1M');
    await c.hit(period(c, 'd'));
    await chart(c).waitFor({ state: 'detached' });
  });
}

async function holdings(c: Ctx) {
  const { page, s, f, screen } = c;
  const list = () => card(c, s.detail.gain).first();
  const row = (name: RegExp) => page.getByRole('row', { name }).first();
  await c.step('unrealized-pnl-adds-up', async () => {
    await c.open('/');
    const view = await c.view();
    const sum = view.holdings.reduce((a, h) => (h.cost.kind === 'cash' ? a : a + h.value.TRY - h.cost.basis.TRY), 0);
    await list().locator('dd').first().getByText(f.gain(sum, 'TRY'), { exact: true }).waitFor();
    await list().getByText(s.share(f.pct(view.holdings.filter((h) => h.cls === 'fund').reduce((a, h) => a + h.value.TRY, 0) / view.value.TRY, false))).waitFor();
  });
  await c.step('a-row-opens-with-its-record', async () => {
    await c.hit(row(/AAA/));
    await page.getByRole('columnheader', { name: s.realized.heldAfter }).first().waitFor();
    await page.getByText(s.detail.paid, { exact: true }).first().waitFor();
    await list().getByRole('cell', { name: new RegExp(`^${s.realized.balance}`) }).first().waitFor();
    await c.hit(row(/AAA/));
    await page.getByRole('columnheader', { name: s.realized.heldAfter }).waitFor({ state: 'detached' });
  });
  if (screen === 'desktop') {
    await c.step('a-row-opens-by-keyboard', async () => {
      await row(/AAA/).getByRole('button').first().focus();
      await page.keyboard.press('Enter');
      await page.getByRole('columnheader', { name: s.realized.heldAfter }).first().waitFor();
      await page.keyboard.press('Enter');
    });
  } else {
    await c.step('the-return-switch-changes-the-column', async () => {
      const group = page.getByRole('group', { name: s.show }).or(page.getByRole('radiogroup', { name: s.show }));
      await c.hit(group.getByRole('radio', { name: s.cols.real, exact: true }));
      await list().getByRole('columnheader', { name: s.cols.real }).waitFor();
    });
  }
  await c.step('update-sets-what-is-held', async () => {
    await c.hit(row(/AAA/));
    await c.hit(page.getByRole('button', { name: s.update.open }));
    const panel = page.locator('td form');
    await c.field(panel, s.tx.balance.by).selectOption('units');
    await c.field(panel, s.tx.balance.amount).fill(typed(c, '60.5'));
    await until(() => panel.locator('[aria-live]').innerText(), (t) => t.includes(`${f.qty(60.5)} ×`), 'the preview');
    await c.hit(panel.getByRole('button', { name: s.tx.save }));
    await list().getByRole('status').filter({ hasText: s.tx.balance.done }).waitFor();
    assert.equal((await c.app.holding(FUND))?.qty, 60.5);
  });
  await c.step('a-price-can-be-corrected-and-undone', async () => {
    await c.hit(page.getByRole('button', { name: s.update.open }));
    await c.hit(page.getByRole('radio', { name: s.update.price, exact: true }));
    const panel = page.locator('td form');
    await c.field(panel, s.detail.tradeCols.day).fill('2026-03-02');
    await c.field(panel, s.update.newPrice).fill(typed(c, '3.5'));
    await until(() => panel.locator('[aria-live]').innerText(), (t) => t.includes(f.price(3.5, 'TRY')), 'the preview');
    await c.hit(panel.getByRole('button', { name: s.tx.save }));
    await list().getByRole('status').filter({ hasText: s.update.corrected }).waitFor();
    assert.deepEqual((await c.app.holding(FUND))?.priceEdits, [{ day: '2026-03-02', price: 3.5 }]);
    await c.hit(page.getByRole('button', { name: s.update.open }));
    await c.hit(page.getByRole('button', { name: s.update.undo }));
    await list().getByRole('status').filter({ hasText: s.update.undone }).waitFor();
    assert.deepEqual((await c.app.holding(FUND))?.priceEdits ?? [], []);
  });
  await c.step('reorder-sticks-after-reload', async () => {
    await c.open('/');
    const order = async () => (await list().locator('tbody tr').allInnerTexts()).map((t) => t.split('\n')[0]).join();
    await c.hit(list().getByRole('button', { name: s.reorder.start }));
    const first = await order();
    await c.hit(list().getByRole('button', { name: s.reorder.down('AAA') }));
    await until(order, (t) => t !== first, 'the order');
    const moved = await order();
    await c.hit(list().getByRole('button', { name: s.reorder.done }));
    await page.waitForTimeout(300);
    await c.open('/');
    await until(order, (t) => t === moved, 'the order after reload');
  });
  await c.step('sample-rows-have-no-update', async () => {
    await c.open('/', 'sample');
    await c.hit(page.getByRole('row', { name: /TTE/ }).first());
    await page.getByRole('columnheader', { name: s.realized.heldAfter }).first().waitFor();
    assert.equal(await page.getByRole('button', { name: s.update.open }).count(), 0);
  });
}

async function realized(c: Ctx) {
  const { page, s, f, screen } = c;
  const box = () => card(c, s.realized.note);
  const rows = () => box().locator('tbody tr');
  const firstGain = async () => (await rows().first().locator('td').nth(6).innerText()).trim();
  await c.step('total-and-years-match-the-server', async () => {
    await c.open('/');
    const { realized: r } = await c.view();
    await box().getByRole('button', { name: new RegExp(f.gain(r.total.TRY, 'TRY').replace(/[+]/g, '\\+')) }).first().waitFor();
    for (const y of r.byYear) {
      await box().getByRole('button', { name: new RegExp(`^${y.year}`) }).waitFor();
    }
    assert.equal(r.byYear.length, 2);
  });
  await c.step('ten-rows-then-show-all', async () => {
    assert.equal(await rows().count(), 10);
    await c.hit(box().getByRole('button', { name: s.realized.showAll(14) }));
    await until(() => rows().count(), (n) => n === 14, 'rows after Show all');
    await c.hit(box().getByRole('button', { name: s.realized.showFewer }));
  });
  await c.step('sorts-by-biggest-loss', async () => {
    if (screen === 'phone') {
      await c.hit(box().getByRole('button', { name: s.realized.sort }));
      await c.hit(page.getByRole('menuitemradio', { name: s.realized.sorts.loss }));
    } else {
      const gain = box().getByRole('columnheader', { name: s.realized.gain }).getByRole('button');
      await gain.click();
      await until(() => box().getByRole('columnheader', { name: s.realized.gain }).getAttribute('aria-sort'), (v) => v === 'descending', 'first click on P&L');
      await gain.click();
      await until(() => box().getByRole('columnheader', { name: s.realized.gain }).getAttribute('aria-sort'), (v) => v === 'ascending', 'second click on P&L');
    }
    await until(firstGain, (t) => t === f.gain(-5, 'TRY'), 'the worst sale first');
  });
  await c.step('a-year-filters-the-list', async () => {
    await c.hit(box().getByRole('button', { name: /^2025/ }));
    await until(() => rows().count(), (n) => n === 1, 'rows in 2025');
    await c.hit(box().getByRole('button', { name: /^2026/ }));
    await until(() => rows().count(), (n) => n === 10, 'first rows in 2026');
    await c.hit(box().getByRole('button', { name: new RegExp(`^${s.realized.total}`) }));
  });
  await c.step('history-opens-from-a-sale', async () => {
    await c.hit(box().getByRole('button', { name: s.realized.history('AAA') }).first());
    await box().getByRole('heading', { name: 'AAA' }).waitFor();
    await until(() => page.evaluate('document.activeElement?.tagName'), (t) => t === 'H3', 'focus on the heading');
    await box().getByRole('cell', { name: new RegExp(`^${s.realized.balance}`) }).waitFor();
    await box().locator('dt', { hasText: s.realized.held }).waitFor();
  });
  await c.step('held-after-reads-back-to-the-buy', async () => {
    await c.hit(box().getByRole('button', { name: s.realized.showAll(15) }));
    await box().getByRole('cell', { name: new RegExp(`^${s.tx.kinds.buy}`) }).waitFor();
    const held = await rows().locator('td:last-child').allInnerTexts();
    assert.equal(held[0], f.qty(70), 'newest row');
    assert.equal(held.at(-1), f.qty(100), 'oldest row');
  });
  await c.step('back-to-all-keeps-focus', async () => {
    await c.hit(box().getByRole('button', { name: s.realized.everything }));
    await box().getByRole('heading', { name: 'AAA' }).waitFor({ state: 'detached' });
    await until(() => page.evaluate('document.activeElement?.textContent'), (t) => String(t).includes(s.realized.everything), 'focus on the menu');
  });
  await c.step('the-menu-picks-an-asset', async () => {
    await c.hit(box().getByRole('button', { name: s.realized.everything }));
    await c.hit(page.getByRole('menuitemradio', { name: 'CCC' }));
    await box().getByRole('heading', { name: 'CCC' }).waitFor();
  });
  await c.step('sold-out-position-stays', async () => {
    await c.app.post('/entries', { kind: 'sell', day: '2026-10-05', ccy: 'TRY', asset: 'TEFAS:CCC', qty: 40, price: 3, fee: 0, funding: 'external' });
    await until(async () => (await c.view()).holdings.some((h) => h.id === 'TEFAS:CCC'), (v) => v === false, 'CCC gone from holdings');
    await c.open('/');
    await c.hit(box().getByRole('button', { name: s.realized.everything }));
    await c.hit(page.getByRole('menuitemradio', { name: 'CCC' }));
    await box().getByRole('heading', { name: 'CCC' }).waitFor();
  });
}

async function targets(c: Ctx) {
  const { page, s, f } = c;
  const form = () => page.getByRole('region', { name: s.targets.title });
  const save = () => form().getByRole('button', { name: s.tx.save });
  const plan = () => card(c, s.targets.note);
  await c.step('refuses-targets-that-miss-100', async () => {
    await c.open('/settings');
    await page.getByLabel(s.targets.field(s.classes.fund)).fill('40');
    await c.hit(save());
    await page.getByText(s.targets.sum).waitFor();
    assert.deepEqual((await c.view()).targets, {});
  });
  await c.step('refuses-a-word', async () => {
    await page.getByLabel(s.targets.field(s.classes.fund)).fill('abc');
    await c.hit(save());
    await page.getByText(s.update.badNumber).waitFor();
  });
  await c.step('decimal-targets-say-what-to-trade', async () => {
    await page.getByLabel(s.targets.field(s.classes.fund)).fill(typed(c, '12.5'));
    await page.getByLabel(s.targets.field(s.classes.gold)).fill(typed(c, '87.5'));
    await c.hit(save());
    await form().getByText(s.targets.saved).waitFor();
    await c.open('/');
    await plan().waitFor();
    const view = await c.view();
    assert.equal(view.targets.fund, 0.125);
    for (const a of view.allocation.filter((x) => x.target > 0)) {
      const want = a.toBuy.TRY > 0 ? s.targets.buy(f.money(a.toBuy.TRY, 'TRY')) : s.targets.sell(f.money(-a.toBuy.TRY, 'TRY'));
      await plan().getByRole('row', { name: new RegExp(`^${s.classes[a.cls]}`) }).getByText(want).waitFor();
    }
  });
  await c.step('emptying-them-removes-the-plan', async () => {
    await c.open('/settings');
    await page.getByLabel(s.targets.field(s.classes.fund)).fill('');
    await page.getByLabel(s.targets.field(s.classes.gold)).fill('');
    await c.hit(save());
    await form().getByText(s.targets.saved).waitFor();
    await c.open('/');
    await page.getByRole('row', { name: /AAA/ }).first().waitFor();
    assert.equal(await plan().count(), 0);
  });
  await c.step('warning-limits-quiet-the-note', async () => {
    const words = c.lang === 'tr' ? `${s.risk.moves.TRY} oluşturuyor` : 'of your money is in';
    await page.getByText(words).first().waitFor();
    await c.open('/settings');
    const limits = page.getByRole('region', { name: s.risk.limits });
    await page.getByLabel(s.risk.fields.currency).fill('100');
    await page.getByLabel(s.risk.fields.cls).fill('100');
    await page.getByLabel(s.risk.fields.holding).fill('100');
    await c.hit(limits.getByRole('button', { name: s.tx.save }));
    await limits.getByText(s.risk.saved).waitFor();
    await c.open('/');
    await page.getByRole('row', { name: /AAA/ }).first().waitFor();
    await until(() => page.getByText(words).count(), (n) => n === 0, 'the note');
  });
  await c.step('sample-has-a-plan-but-no-form', async () => {
    await c.open('/', 'sample');
    await plan().waitFor();
    await c.open('/settings', 'sample');
    await page.getByRole('region', { name: s.keys.title }).waitFor();
    assert.equal(await form().count(), 0);
  });
}

async function entryForms(c: Ctx) {
  const { page, s, f, lang } = c;
  const form = () => page.locator('form').first();
  const pick = async (kind: string) => {
    await c.field(form(), s.detail.tradeCols.kind).selectOption(kind);
  };
  const number = async (label: string, en: string) => {
    await c.field(form(), label).fill(typed(c, en));
  };
  const asset = async (symbol: string) => {
    await form().getByPlaceholder(s.assets.placeholder).fill(symbol);
    await c.hit(form().getByRole('option', { name: new RegExp(`${symbol}.*TEFAS`) }).first());
  };
  const submit = () => c.hit(form().locator('button[type=submit]'));
  const plain = (text: string) => {
    if (lang === 'tr') {
      assert.doesNotMatch(text, /\b(you|the|sell|held|only|can't|too|that)\b/i, 'English refusal on a Turkish page');
    }
  };
  const added = async (kind: string) => {
    const before = ((await c.app.entries()) as unknown as { id: string }[]).map((e) => e.id);
    await submit();
    await until(async () => (await c.app.entries()).length, (n) => n === before.length + 1, `${kind} stored`);
    const list = (await c.app.entries()) as unknown as { id: string }[];
    return list.find((e) => !before.includes(e.id))!;
  };

  await c.step('opens-from-the-bottom-or-top-nav', async () => {
    await c.open('/');
    await c.hit(nav(c, 1));
    await page.getByRole('heading', { level: 1, name: s.tx.title }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/transactions');
    await c.hit(page.getByRole('button', { name: s.tx.add }).first());
  });
  for (const [kind, fill, want] of [
    ['deposit', async () => number(s.tx.fields.amount, '1,234.5'), { amount: 1234.5 }],
    ['withdraw', async () => number(s.tx.fields.amount, '100'), { amount: 100 }],
    ['fee', async () => number(s.tx.fields.amount, '5.25'), { amount: 5.25 }],
    ['convert', async () => {
      await c.field(form(), s.tx.fields.from).selectOption('TRY');
      await number(s.tx.fields.sold, '1,000');
      await number(s.tx.fields.bought, '20');
      await c.field(form(), s.tx.fields.ccy).selectOption('USD');
    }, { bought: 20 }],
    ['dividend', async () => {
      await asset('AAA');
      await number(s.tx.fields.gross, '10');
      await number(s.tx.fields.tax, '1.5');
    }, { gross: 10, tax: 1.5 }],
    ['interest', async () => {
      await asset('AAA');
      await number(s.tx.fields.gross, '4');
    }, { gross: 4 }],
    ['depositOpen', async () => {
      await number(s.tx.fields.amount, '2,000');
      await number(s.tx.fields.rate, '40');
      await number(s.tx.fields.tax, '10');
      await c.field(form(), s.tx.fields.matures).fill(new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10));
    }, { amount: 2000, rate: 0.4, tax: 0.1 }],
  ] as [string, () => Promise<void>, Record<string, number>][]) {
    await c.step(`adds-a-${kind}`, async () => {
      await pick(kind);
      await fill();
      const stored = (await added(kind)) as unknown as Record<string, number>;
      for (const [k, v] of Object.entries(want)) {
        assert.equal(stored[k], v, `${kind}.${k}`);
      }
      assert.equal(stored.kind as unknown as string, kind);
      await form().getByRole('status').filter({ hasText: s.tx.saved }).waitFor();
    });
  }
  await c.step('a-buy-fills-its-price-and-total', async () => {
    await pick('buy');
    await asset('BBB');
    await until(() => c.field(form(), s.tx.fields.price).inputValue(), (v) => v !== '', 'the suggested price');
    await number(s.tx.fields.qty, '10');
    await form().getByText(new RegExp(`^${lang === 'tr' ? 'Toplam' : 'Total'} `)).waitFor();
    await c.field(form(), s.tx.fields.funding).selectOption('external');
    await added('buy');
    await until(async () => (await c.view()).holdings.some((h) => h.id === 'TEFAS:BBB'), (v) => v, 'BBB held', SLOW);
  });
  await c.step('a-sale-over-what-is-held-is-refused-in-the-users-language', async () => {
    const before = (await c.app.entries()).length;
    await pick('sell');
    await asset('AAA');
    await number(s.tx.fields.qty, '500');
    await submit();
    const message = form().locator('p.text-loss');
    await message.waitFor();
    const text = await message.innerText();
    c.note(`said: ${text}`);
    assert.equal((await c.app.entries()).length, before);
    plain(text);
  });
  await c.step('sell-all-empties-the-position', async () => {
    await c.hit(form().getByRole('button', { name: s.tx.sellAll }));
    assert.equal(await c.field(form(), s.tx.fields.qty).inputValue(), f.editable(70));
    await added('sell');
    await until(() => c.app.holding(FUND), (h) => h === undefined, 'AAA sold out');
  });
  await c.step('a-word-is-not-a-number', async () => {
    const before = (await c.app.entries()).length;
    await pick('deposit');
    await number(s.tx.fields.amount, 'abc');
    await submit();
    await form().getByText(s.update.badNumber).waitFor();
    assert.equal((await c.app.entries()).length, before);
  });
  await c.step('edit-changes-the-entry', async () => {
    const row = page.getByRole('row', { name: new RegExp(f.money(1234.5, 'TRY', 2).replace(/[.]/g, '\\.')) });
    // The step before left a word in the form, so the page asks before it goes.
    await c.hit(row.getByRole('button', { name: s.tx.edit }));
    await c.hit(page.getByRole('alertdialog').getByRole('button', { name: s.unsaved.leave }));
    await page.getByText(s.tx.editTitle).waitFor();
    await until(() => c.field(form(), s.tx.fields.amount).inputValue(), (v) => v === (lang === 'tr' ? '1234,5' : '1234.5'), 'the amount being edited');
    await number(s.tx.fields.amount, '1,300');
    await submit();
    await page.getByRole('status').filter({ hasText: s.tx.changed }).waitFor();
    assert.ok((await c.app.entries()).some((e) => e.amount === 1300));
  });
  await c.step('remove-goes-at-once', async () => {
    const before = (await c.app.entries()).length;
    const row = page.getByRole('row', { name: new RegExp(f.money(1300, 'TRY', 2).replace(/[.]/g, '\\.')) });
    await c.hit(row.getByRole('button', { name: s.tx.remove }));
    await until(async () => (await c.app.entries()).length, (n) => n === before - 1, 'the entry gone');
    assert.deepEqual(c.dialogs, []);
  });
  await c.step('undo-brings-it-back', async () => {
    const before = (await c.app.entries()).length;
    await c.hit(page.getByRole('button', { name: s.tx.undo }));
    await until(async () => (await c.app.entries()).length, (n) => n === before + 1, 'the entry back');
  });
  await c.step('search-narrows-the-list', async () => {
    const all = (await c.app.entries()).length;
    await page.getByRole('searchbox').fill('ccc');
    await page.getByText(s.tx.found((await c.app.entries()).filter((e) => e.asset === 'TEFAS:CCC').length, all)).waitFor();
    await page.getByRole('searchbox').fill('');
    await page.getByText(s.tx.count(all)).waitFor();
  });
  await c.step('remove-refused-when-a-sale-depends-on-it', async () => {
    const before = (await c.app.entries()).length;
    await c.open('/transactions');
    const row = page.getByRole('row', { name: /CCC/ }).filter({ hasText: s.tx.kinds.buy });
    await c.hit(row.getByRole('button', { name: s.tx.remove }));
    await page.locator('main p.text-loss').waitFor();
    const text = await page.locator('main p.text-loss').innerText();
    c.note(`said: ${text}`);
    assert.equal((await c.app.entries()).length, before);
    plain(text);
  });
  await c.step('set-balance-for-cash-and-a-new-fund', async () => {
    await c.hit(page.getByRole('button', { name: s.tx.balance.title }).first());
    const box = form();
    await c.field(box, s.tx.fields.asset).selectOption('TRY');
    await c.field(box, s.tx.balance.amount).fill(typed(c, '300,000.5'));
    await c.hit(box.locator('button[type=submit]'));
    await box.getByRole('status').filter({ hasText: s.tx.balance.done }).waitFor();
    assert.equal((await c.app.holding('CASH:TRY'))?.qty, 300000.5);
    await c.field(box, s.tx.fields.asset).selectOption('new');
    await c.field(box, s.tx.balance.code).fill('ddd');
    await c.field(box, s.tx.balance.amount).fill('1000');
    await until(() => box.locator('button[type=submit]').isEnabled(), (v) => v, 'the Set balance button');
    await c.hit(box.locator('button[type=submit]'));
    await until(() => c.app.holding('TEFAS:DDD'), (h) => (h?.value.TRY ?? 0) > 999, 'DDD held', SLOW);
  });
  await c.step('sample-has-no-ledger', async () => {
    await page.goto(`${c.gate.url}/transactions?sample&lang=${lang}`);
    await page.getByText(s.tx.sampleOnly).waitFor();
    assert.equal(await page.locator('form').count(), 0);
  });
}

async function offline(c: Ctx) {
  const { page, s, f, lang } = c;
  const banner = () => page.getByRole('status').filter({ hasText: lang === 'tr' ? 'Çevrimdışı' : 'Offline' });
  const nothingSaved = lang === 'tr' ? 'Hiçbir şey kaydedilmedi' : 'Nothing was saved';
  const form = () => page.locator('form').first();
  const trySave = async (amount: string) => {
    await c.hit(page.getByRole('button', { name: s.tx.add }).first());
    await c.field(form(), s.detail.tradeCols.kind).selectOption('deposit');
    await c.field(form(), s.tx.fields.amount).fill(amount);
    await c.hit(form().locator('button[type=submit]'));
  };
  let total = '';
  let count = 0;
  await c.step('saves-numbers-while-the-server-is-up', async () => {
    await c.open('/');
    const view = await c.view();
    total = f.money(view.value.TRY, 'TRY');
    await page.getByText(total, { exact: true }).first().waitFor();
    await until(() => page.evaluate('!!navigator.serviceWorker.controller'), (v) => v === true, 'the service worker', SLOW);
    await page.reload();
    await page.getByText(total, { exact: true }).first().waitFor();
    await c.hit(nav(c, 1));
    await page.getByText(s.tx.count((await c.app.entries()).length)).waitFor();
    count = (await c.app.entries()).length;
    await c.hit(nav(c, 0));
  });
  c.quietNetwork(true);
  c.gate.sleep();
  await c.step('sleeping-server-opens-from-the-device', async () => {
    const started = Date.now();
    await page.reload({ waitUntil: 'commit', timeout: SLOW });
    await page.getByRole('link', { name: s.nav[0], exact: true }).first().waitFor({ timeout: SLOW });
    c.note(`page ${Date.now() - started}ms`);
    await banner().waitFor({ timeout: SLOW });
    c.note(`numbers ${Date.now() - started}ms`);
    await page.getByText(total, { exact: true }).first().waitFor();
  });
  await c.step('sleeping-server-still-lists-transactions', async () => {
    const started = Date.now();
    await c.hit(nav(c, 1));
    await page.getByText(s.tx.count(count)).waitFor({ timeout: SLOW });
    c.note(`list ${Date.now() - started}ms`);
  });
  await c.step('sleeping-server-refuses-a-write-plainly', async () => {
    const started = Date.now();
    await trySave('100');
    try {
      await page.getByText(nothingSaved).waitFor({ timeout: 15_000 });
      c.note(`refused in ${Date.now() - started}ms`);
    } finally {
      c.note(`Save disabled after ${Date.now() - started}ms: ${await form().locator('button[type=submit]').isDisabled()}`);
      assert.equal((await c.app.entries()).length, count, 'nothing stored');
    }
  });
  await c.step('waking-clears-the-banner', async () => {
    await c.gate.wake();
    const started = Date.now();
    await until(() => banner().count(), (n) => n === 0, 'the offline banner', 20_000);
    c.note(`gone ${Date.now() - started}ms`);
    assert.equal((await c.app.entries()).length, count, 'the sleeping write stayed lost');
  });
  await c.step('a-write-works-after-waking', async () => {
    await c.open('/transactions');
    await trySave('100');
    await until(async () => (await c.app.entries()).length, (n) => n === count + 1, 'the entry stored');
    await form().getByRole('status').filter({ hasText: s.tx.saved }).waitFor();
    count += 1;
  });
  await c.step('refused-connection-falls-back-at-once', async () => {
    await c.hit(nav(c, 0));
    await page.getByRole('heading', { level: 1, name: s.title }).waitFor();
    await c.gate.refuse();
    const started = Date.now();
    await page.reload({ waitUntil: 'commit' });
    await banner().waitFor({ timeout: SLOW });
    c.note(`numbers ${Date.now() - started}ms`);
    await c.hit(nav(c, 1));
    const asked = Date.now();
    await trySave('100');
    await page.getByText(nothingSaved).waitFor({ timeout: 3000 });
    c.note(`refused in ${Date.now() - asked}ms`);
    assert.equal((await c.app.entries()).length, count);
    await c.gate.wake();
  });
  c.quietNetwork(false);
}

function phrases(lang: Lang) {
  const out: string[] = [];
  const other = lang === 'en' ? STRINGS.tr : STRINGS.en;
  const walk = (mine: unknown, theirs: unknown) => {
    if (typeof mine === 'string' && typeof theirs === 'string' && mine !== theirs && mine.length >= 9) {
      out.push(theirs);
    } else if (mine && typeof mine === 'object') {
      for (const k of Object.keys(mine)) {
        walk((mine as Record<string, unknown>)[k], (theirs as Record<string, unknown>)?.[k]);
      }
    }
  };
  walk(STRINGS[lang], other);
  return [...new Set(out)].filter((p) => p.length >= 9);
}

async function language(c: Ctx) {
  const { page, lang } = c;
  const other: Lang = lang === 'en' ? 'tr' : 'en';
  const noLeak = async (where: string) => {
    const text = await page.locator('body').innerText();
    const leaked = phrases(lang).filter((p) => text.includes(p));
    assert.deepEqual(leaked, [], `${where} has words from the other language`);
  };
  await c.step('the-switch-changes-page-numbers-and-title', async () => {
    await c.open('/');
    const view = await c.view();
    await page.getByRole('radio', { name: other.toUpperCase(), exact: true }).click();
    const next = STRINGS[other];
    await until(() => page.evaluate('document.documentElement.lang'), (v) => v === other, 'html lang');
    await until(() => page.title(), (t) => t.includes(next.title), 'the title');
    const { formatter } = await import('../../../../web/src/lib/format.ts');
    await page.getByText(formatter(other).money(view.value.TRY, 'TRY'), { exact: true }).first().waitFor();
    await page.getByRole('radio', { name: lang.toUpperCase(), exact: true }).click();
  });
  await c.step('overview-in-one-language', async () => {
    await c.open('/');
    await c.hit(page.getByRole('row', { name: /AAA/ }).first());
    await page.locator('details').first().evaluate((d) => d.setAttribute('open', ''));
    await noLeak('the overview');
  });
  await c.step('sample-in-one-language', async () => {
    await c.open('/', 'sample');
    await page.getByRole('img', { name: new RegExp(c.s.chart.title) }).waitFor();
    await noLeak('the sample');
  });
  await c.step('settings-in-one-language', async () => {
    await c.open('/settings');
    await page.getByRole('region', { name: c.s.risk.limits }).waitFor();
    await noLeak('settings');
  });
  await c.step('transactions-in-one-language', async () => {
    await c.open('/transactions');
    await c.hit(page.getByRole('button', { name: c.s.tx.add }).first());
    await page.locator('form').first().waitFor();
    await noLeak('transactions');
  });
  await c.step('dates-and-money-read-locally', async () => {
    await c.open('/transactions');
    await page.getByRole('cell', { name: new RegExp(c.screen === 'desktop' ? c.f.date('2025-10-06') : c.f.dayShort('2025-10-06')) }).first().waitFor();
    await page.getByRole('cell', { name: c.f.money(500_000, 'TRY', 2), exact: true }).waitFor();
  });
}

async function layout(c: Ctx) {
  const { page, s } = c;
  const widths = c.screen === 'phone' ? [320, 360, 390, 430] : [768, 1024, 1280, 1920];
  await c.step('no-page-scrolls-sideways', async () => {
    const wide: string[] = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      for (const [path, query] of [['/', 'sample'], ['/', ''], ['/transactions', ''], ['/settings', '']]) {
        await c.open(path, query);
        await page.locator('main').waitFor();
        await page.waitForTimeout(150);
        const over = (await page.evaluate('document.documentElement.scrollWidth - innerWidth')) as number;
        if (over > 0) {
          wide.push(`${width}px ${path}?${query}: ${over}px`);
        }
      }
    }
    assert.deepEqual(wide, []);
  });
  await c.step('open-record-fits', async () => {
    await page.setViewportSize({ width: widths[1], height: 800 });
    await c.open('/');
    await c.hit(page.getByRole('row', { name: /AAA/ }).first());
    await page.getByRole('columnheader', { name: s.realized.heldAfter }).first().waitFor();
    const clipped = await page.evaluate(`[...document.querySelectorAll('[data-slot=table-container]')].filter((t) => t.scrollWidth > t.clientWidth + 1).length`);
    assert.equal(clipped, 0, 'a table hides columns behind a sideways scroll');
  });
  await c.step('nav-sits-where-a-thumb-or-mouse-expects', async () => {
    await page.setViewportSize(c.screen === 'phone' ? { width: 390, height: 844 } : { width: 1280, height: 900 });
    await c.open('/');
    const nav = page.locator('nav');
    const box = (await nav.boundingBox())!;
    if (c.screen === 'phone') {
      assert.ok(Math.abs(box.y + box.height - 844) <= 1, `nav ends at ${box.y + box.height}`);
      const button = (await nav.getByRole('link').first().boundingBox())!;
      assert.ok(button.height >= 44, `tap target ${button.height}px`);
    } else {
      assert.ok(box.y < 56, `nav at ${box.y}`);
    }
  });
  await c.step('nothing-hides-behind-the-bottom-nav', async () => {
    await page.evaluate('scrollTo(0, document.documentElement.scrollHeight)');
    const foot = page.getByText(s.footnote);
    await foot.waitFor();
    await page.waitForTimeout(100);
    const box = (await foot.boundingBox())!;
    const nav = (await page.locator('nav').boundingBox())!;
    if (c.screen === 'phone') {
      assert.ok(box.y + box.height <= nav.y, `footnote ends at ${box.y + box.height}, nav starts at ${nav.y}`);
    }
  });
}

export interface Journey {
  seed: 'ledger' | 'empty';
  run(c: Ctx): Promise<void>;
}

export const JOURNEYS: Record<string, Journey> = {
  overview: { seed: 'ledger', run: overview },
  'empty-ledger': { seed: 'empty', run: emptyLedger },
  'ranked-list': { seed: 'ledger', run: rankedList },
  chart: { seed: 'ledger', run: chartJourney },
  holdings: { seed: 'ledger', run: holdings },
  realized: { seed: 'ledger', run: realized },
  targets: { seed: 'ledger', run: targets },
  'entry-forms': { seed: 'ledger', run: entryForms },
  offline: { seed: 'ledger', run: offline },
  language: { seed: 'ledger', run: language },
  layout: { seed: 'ledger', run: layout },
};

export const LANGS: Lang[] = ['en', 'tr'];
export const SCREEN_NAMES: Screen[] = ['desktop', 'phone'];
