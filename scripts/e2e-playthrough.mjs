import { createRequire } from 'node:module';

const require = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url);
const { chromium } = require('playwright');
const target = process.argv[2];
const pageErrors = [];
const consoleErrors = [];
let browser;

try {
  if (!target) throw new Error('Usage: node scripts/e2e-playthrough.mjs <url>');
  const url = new URL(target);
  url.searchParams.set('e2e', '1');
  const executablePath = process.env.CHROME_PATH;
  browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const context = await browser.newContext();
  await context.addInitScript(() => {
    if (localStorage.getItem('__lf_e2e_reset') === '1') return;
    localStorage.clear();
    localStorage.setItem('__lf_e2e_reset', '1');
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });

  await page.goto(url.toString(), { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(
    () => window.__lfE2E && document.querySelector('#start')?.textContent !== 'Growing the garden…',
    undefined,
    { timeout: 60000 },
  );
  await page.locator('#start').click();
  await page.evaluate(() => {
    window.__lfE2E.skipDialogue = true;
  });
  await page.waitForFunction(() => window.__lfE2E.state().mode === 'play', undefined, { timeout: 60000 });

  const state = () => page.evaluate(() => window.__lfE2E.state());
  let wingsChecked = false;
  let ended = false;

  for (let attempt = 0; attempt < 40; attempt++) {
    const current = await state();
    if (current.ended) {
      ended = true;
      break;
    }
    if (current.questId === null) {
      await page.waitForFunction(() => window.__lfE2E.state().ended, undefined, { timeout: 60000 });
      ended = true;
      break;
    }
    if (current.questId === 'moss-warden' && !wingsChecked) {
      for (const area of ['bellmead', 'saltglass', 'hush']) {
        const visited = await page.evaluate((id) => {
          const hook = window.__lfE2E;
          const needs = id === 'saltglass' ? ['sight'] : ['pounce', 'burrow'];
          for (const ability of needs) hook.grant(ability);
          hook.teleport(id);
          return hook.state();
        }, area);
        if (visited.area !== area) throw new Error(`Area teleport failed: expected ${area}, got ${visited.area}`);
        console.log(JSON.stringify({ type: 'area', area, questIndex: visited.questIndex }));
      }
      wingsChecked = true;
    }

    const before = current.questIndex;
    const started = Date.now();
    const transition = await page.evaluate(() => window.__lfE2E.autoStep());
    console.log(JSON.stringify({ type: 'step', questId: current.questId, before: transition.before, after: transition.after }));
    await page.waitForFunction(
      (index) => window.__lfE2E.state().questIndex > index || window.__lfE2E.state().ended,
      before,
      { timeout: 60000 },
    );
    if (Date.now() - started > 60000) throw new Error(`Quest step timed out: ${current.questId}`);
    const advanced = await state();
    if (advanced.questIndex <= before && !advanced.ended) throw new Error(`Quest step did not advance: ${current.questId}`);
    if (advanced.ended) {
      ended = true;
      break;
    }
  }

  const finalState = await state();
  ended ||= finalState.ended;
  if (!ended) throw new Error(`Ending not reached at quest ${finalState.questId ?? finalState.questIndex}`);
  if (pageErrors.length > 0 || consoleErrors.length > 0) {
    throw new Error(`Browser errors: ${[...pageErrors, ...consoleErrors].join(' | ')}`);
  }
  console.log(JSON.stringify({ type: 'done', ended, questIndex: finalState.questIndex, area: finalState.area }));
} catch (error) {
  console.error(JSON.stringify({
    type: 'error',
    message: error instanceof Error ? error.message : String(error),
    pageErrors,
    consoleErrors,
  }));
  process.exitCode = 1;
} finally {
  await browser?.close();
}
