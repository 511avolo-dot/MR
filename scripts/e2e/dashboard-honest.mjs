/* ══════════════════════════════════════════════════════════════════════
   لوحات صادقة (تدقيق الواجهة — المرحلة 2) — فحص متصفّح تحت CSP الإنتاج
   ----------------------------------------------------------------------
   يقيس ما يُرسَم فعلاً على بيانات بذرة الملف الحقيقية:
   لوحة التحكم (أربع بطاقات تنقل لشاشتها المُصفّاة + حركة الأسعار) ·
   التحليلات المتقدّمة (بلا مجاميع مالية مضلِّلة ولا درجة 100) ·
   لوحة أوامر الشراء والإنذارات (بلا تكرار للشريط ولا «مؤشر صحة»).
   الاستعمال: node scripts/csp-preview-server.mjs ثمّ node scripts/e2e/dashboard-honest.mjs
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

async function session(viewport) {
  const ctx = await browser.newContext({ viewport, locale: 'ar-SA' });
  const page = await ctx.newPage();
  const errors = [], csp = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  await blockSupabase(ctx);
  await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.dashPriceMoves === 'function', { timeout: 15000 });
  await enterApp(page);
  await page.evaluate((u) => {
    STATE.currentUser = JSON.parse(JSON.stringify(u));
    try { hideLoginScreen(); } catch (e) {}
    try { hydSettle('ready'); } catch (e) {}
    CLOUD.enabled = false; CLOUD.client = null;
    /* حركة سعر مؤكَّدة فوق بذرة الملف: صنفٌ ارتفع سعره وآخر انخفض. */
    const it = STATE.items.find((i) => i.last_price != null) || STATE.items[0];
    STATE.history.push(
      { num:900001, code:it.code, name:it.name, category:it.category, unit:it.unit, price:100, supplier:'مورد اختبار', date:'2026-12-01', reference:'T#1' },
      { num:900002, code:it.code, name:it.name, category:it.category, unit:it.unit, price:125, supplier:'مورد اختبار', date:'2026-12-15', reference:'T#2' });
  }, OFFICE);
  await page.evaluate(() => { try { startApp(); } catch (_) {} });
  await page.evaluate((u) => { STATE.currentUser = u; try { hydSettle('ready'); } catch (_) {} try { applyUserRoleToUI(); } catch (_) {} }, OFFICE);
  return { ctx, page, errors, csp };
}
const overflow = (page) => page.evaluate(() => {
  document.documentElement.style.overflowX = 'visible';
  const w = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  document.documentElement.style.overflowX = '';
  return w;
});
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }); };

for (const [label, vp] of [['desktop', { width: 1440, height: 950 }], ['mobile', { width: 393, height: 852 }]]) {
  const { ctx, page, errors, csp } = await session(vp);

  // ── لوحة التحكم ──
  await page.evaluate(() => navigate('dashboard'));
  await page.waitForSelector('#stats-grid .stat-card', { timeout: 8000 });
  const tiles = await page.$$eval('#stats-grid .stat-card .stat-label', (n) => n.map((x) => x.textContent.trim()));
  ok(`[${label}] أربع بطاقات لوحة التحكم`, tiles.length === 4, tiles.join(' · '));
  ok(`[${label}] لا «متوسط السعر»`, !tiles.some((t) => /متوسط/.test(t)), tiles.join(' · '));
  const dashText = await page.locator('#page-dashboard').innerText();
  ok(`[${label}] لا «تذبذب» ولا «إنفاق» على لوحة التحكم`, !/تذبذب|الإنفاق/.test(dashText));
  const moves = await page.$$eval('#dash-price-moves .pm-row', (n) => n.map((x) => x.innerText.replace(/\s+/g, ' ')));
  ok(`[${label}] حركة الأسعار تُرسَم (ارتفع 25%)`, moves.some((m) => /ارتفع 25%/.test(m)), moves.slice(0, 2).join(' | '));
  ok(`[${label}] لا انزلاق أفقيّ في لوحة التحكم`, (await overflow(page)) <= 0, String(await overflow(page)));
  await shot(page, `dash-${label}`);

  // البطاقة تنقل للشاشة المُصفّاة بما تَعِد به
  if (label === 'desktop') {
    await page.locator('#stats-grid .stat-card').nth(2).click();
    await page.waitForTimeout(300);
    const st = await page.evaluate(() => ({ page: STATE.page, flag: STATE.itemsFilter.flag, sel: document.getElementById('items-flag').value }));
    ok('[desktop] بطاقة «سعر مُقارَن» تفتح الأصناف مُصفّاةً', st.page === 'items' && st.flag === 'single' && st.sel === 'single', JSON.stringify(st));
  }

  // ── التحليلات المتقدّمة ──
  await page.evaluate(() => navigate('analytics'));
  await page.waitForSelector('#analytics-kpis .analytics-kpi', { timeout: 8000 });
  const an = await page.locator('#page-analytics').innerText();
  ok(`[${label}] التحليلات بلا «إجمالي قيمة الأسعار» ولا «فرصة التوفير المحتملة»`, !/إجمالي قيمة الأسعار|فرصة التوفير المحتملة|توزيع الإنفاق/.test(an));
  const scores = await page.$$eval('#supplier-scores .supplier-score-val', (n) => n.map((x) => x.textContent.trim()));
  ok(`[${label}] الموردون أرقامٌ تفرّق (لا 100 للجميع)`, scores.length > 1 && new Set(scores).size > 1, scores.join(','));
  ok(`[${label}] لا انزلاق في التحليلات`, (await overflow(page)) <= 0, String(await overflow(page)));
  await shot(page, `analytics-${label}`);

  // ── لوحة أوامر الشراء + الإنذارات ──
  await page.evaluate(() => { navigate('purchase-orders'); STATE.poView = 'analytics'; renderPurchaseOrders(); });
  await page.waitForSelector('#po-dashboard .po-card-box', { timeout: 8000 });
  ok(`[${label}] لوحة الأوامر لا تكرّر شريط المؤشّرات`, (await page.$$('#po-dashboard .po-hero-row')).length === 0);
  ok(`[${label}] لا انزلاق في لوحة الأوامر`, (await overflow(page)) <= 0, String(await overflow(page)));
  await shot(page, `po-analytics-${label}`);
  await page.evaluate(() => { STATE.poView = 'alerts'; renderPurchaseOrders(); });
  await page.waitForTimeout(300);
  ok(`[${label}] لا «مؤشر صحة» في الإنذارات`, !/مؤشر صحة/.test(await page.locator('#page-purchase-orders').innerText()));

  ok(`[${label}] لا أخطاء صفحة`, errors.length === 0, errors.slice(0, 2).join(' | '));
  ok(`[${label}] لا انتهاك CSP`, csp.length === 0, csp.slice(0, 1).join(''));
  await ctx.close();
}
await browser.close();

let fail = 0;
for (const c of checks) { console.log(`${c.p ? '✓' : '✗'} ${c.n}${!c.p && c.d ? '  — ' + c.d : ''}`); if (!c.p) fail++; }
console.log(`\n${checks.length - fail}/${checks.length}`);
process.exit(fail ? 1 : 0);
