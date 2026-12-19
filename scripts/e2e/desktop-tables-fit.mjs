/* ══════════════════════════════════════════════════════════════════════
   الجهاز: الجداول تتّسع بلا قصّ (دفعة 2026-12-19) — فحص متصفّح تحت CSP الإنتاج
   ----------------------------------------------------------------------
   عند 1440px كان عمود الحالة في قائمة أوامر الشراء، والمرجع في السجل، و«الدرجة»
   في التحليلات تُقصّ عند الحافة اليسرى، وشارات الفئة والتواريخ تنكسر أسطراً.
   هذا الفحص يقيس **ما يُرسَم**: عرض كل جدول مقابل عرض حاويته، وارتفاع الصفّ،
   وموضع الجرس من الشريط الجانبي، وبنية مفتاح وضع الإدخال.
   الاستعمال: node scripts/csp-preview-server.mjs ثمّ node scripts/e2e/desktop-tables-fit.mjs
   ══════════════════════════════════════════════════════════════════════ */
import { resolveChromiumExecutable } from './chromium-path.mjs';
const { chromium } = await import('../../node_modules/playwright/index.mjs');
import { blockSupabase, enterApp } from './app-boot.mjs';

const ORIGIN = 'http://127.0.0.1:8812';
const SHOTS = process.env.SHOTS_DIR || '';
const checks = [];
const ok = (n, p, d) => checks.push({ n, p: !!p, d });
const ep = resolveChromiumExecutable();
const browser = await chromium.launch(ep ? { headless: true, executablePath: ep } : { headless: true });
const OFFICE = { username:'abdullah', display_name:'عبدالله', role:'admin', permissions:{} };

const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 }, locale: 'ar-SA' });
const page = await ctx.newPage();
const errors = [], csp = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
await blockSupabase(ctx);
await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof window.navigate === 'function', { timeout: 15000 });
await enterApp(page);
await page.evaluate((u) => {
  STATE.currentUser = JSON.parse(JSON.stringify(u));
  try { hideLoginScreen(); } catch (e) {}
  try { hydSettle('ready'); } catch (e) {}
  CLOUD.enabled = false; CLOUD.client = null;
}, OFFICE);
await page.evaluate(() => { try { startApp(); } catch (_) {} });
await page.evaluate((u) => { STATE.currentUser = u; try { hydSettle('ready'); } catch (_) {} try { applyUserRoleToUI(); } catch (_) {} }, OFFICE);

/* عرض الجدول مقابل أقرب حاوية تقصّ/تمرّر — جدولٌ أعرض منها يعني عموداً مقصوصاً */
const fit = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((t) => t.offsetParent).map((t) => {
  let sc = t.parentElement; while (sc && getComputedStyle(sc).overflowX === 'visible') sc = sc.parentElement;
  return { w: Math.round(t.scrollWidth), box: sc ? sc.clientWidth : 0 };
}), sel);
const go = async (p, view) => { await page.evaluate(([p, v]) => { if (v) STATE.poView = v; navigate(p); }, [p, view]); await page.waitForTimeout(500); };
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

for (const [p, view, sel, label] of [
  ['items', null, '#items-table', 'الأصناف'],
  ['history', null, '#hist-table', 'السجل التاريخي'],
  ['purchase-orders', 'list', '#po-table', 'قائمة أوامر الشراء'],
  ['analytics', null, '#variance-table', 'جدول الفرق السعري'],
  ['purchase-orders', 'analytics', '#po-dashboard .po-dash-table', 'جداول لوحة الأوامر'],
]) {
  await go(p, view);
  const r = await fit(sel);
  ok(`${label}: يتّسع لحاويته بلا عمود مقصوص (1440px)`, r.length && r.every((x) => x.w <= x.box + 1), JSON.stringify(r));
  await shot(`fit-${p}${view ? '-' + view : ''}`);
}

// الأصناف: صفّ عاديّ في سطر واحد (كانت الفئة ثلاثة أسطر والتاريخ سطرين ⇒ 87px)
await go('items');
const rowH = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('#items-tbody tr')].filter((r) => !r.classList.contains('row-stale-price') && !r.querySelector('svg'));
  return rows.slice(0, 5).map((r) => Math.round(r.getBoundingClientRect().height));
});
ok('الأصناف: الصفّ العاديّ ≤ 60px (لا شارة ولا تاريخ ينكسر)', rowH.length && rowH.every((h) => h <= 60), rowH.join(','));

// لوحة الأوامر: العمود النصّيّ بخطّ الواجهة لا بخطّ الأرقام
await go('purchase-orders', 'analytics');
const fonts = await page.evaluate(() => {
  const td = [...document.querySelectorAll('#po-dashboard .po-dash-table td.txt')][0];
  const th = [...document.querySelectorAll('#po-dashboard .po-dash-table th.num')][0];
  return { td: td ? getComputedStyle(td).fontFamily : '', th: th ? getComputedStyle(th).fontFamily : '' };
});
ok('لوحة الأوامر: نصّ «التفصيل» وعناوين الأعمدة ليست بخطّ الأرقام', fonts.td && !/Mono/.test(fonts.td) && fonts.th && !/Mono/.test(fonts.th), JSON.stringify(fonts));

// الجرس لا يغطّي الشريط الجانبي
const bell = await page.evaluate(() => {
  const b = document.getElementById('wf-bell'); const s = document.querySelector('.sidebar');
  if (!b || !s) return null;
  const br = b.getBoundingClientRect(), sr = s.getBoundingClientRect();
  return { overlap: br.right > sr.left && br.left < sr.right, left: Math.round(br.left) };
});
ok('الجرس خارج الشريط الجانبي على الجهاز', bell && !bell.overlap, JSON.stringify(bell));

// إدخال سعر: المفتاح وضعان فقط
await go('entry');
const modes = await page.evaluate(() => ({
  tabs: document.querySelectorAll('#page-entry .mode-toggle [type=button]').length,
  outside: !!document.querySelector('#page-entry .entry-file-actions #mode-import') && !!document.querySelector('#page-entry .entry-file-actions #mode-lookup'),
}));
ok('إدخال سعر: مفتاح الوضع «صنف موجود/بند جديد» وحدهما، والأداتان خارجه', modes.tabs === 2 && modes.outside, JSON.stringify(modes));
await shot('fit-entry');

ok('لا أخطاء صفحة', errors.length === 0, errors.slice(0, 2).join(' | '));
ok('لا انتهاك CSP', csp.length === 0, csp.slice(0, 1).join(''));
await browser.close();

let fail = 0;
for (const c of checks) { console.log(`${c.p ? '✓' : '✗'} ${c.n}${!c.p && c.d ? '  — ' + c.d : ''}`); if (!c.p) fail++; }
console.log(`\n${checks.length - fail}/${checks.length}`);
process.exit(fail ? 1 : 0);
