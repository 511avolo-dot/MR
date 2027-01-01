/* ══════════════════════════════════════════════════════════════════════
   لوحات حسب الدور (تدقيق الواجهة — المرحلة 4) — فحص متصفّح تحت CSP الإنتاج
   ----------------------------------------------------------------------
   يقيس ما يُرسَم فعلاً: بطاقات «ما ينتظرك» في طلبات الشراء · سلّة الطلبات
   الشهرية المتكررة · حركة سعر صنف (بحث حقيقيّ ونقر) · مخاطر قاعدة الموردين،
   وأنّ ما لا يعني الدور يُخفى، وأنّ النقر يصل الشاشة المُصفّاة الصحيحة.
   الاستعمال: node scripts/csp-preview-server.mjs ثمّ node scripts/e2e/dashboard-role-boards.mjs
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
const ADMIN = { username:'abdullah', displayName:'عبدالله', role:'admin', permissions:{} };
/* موظّف مكتب بلا إدارة موردين ولا مشتريات: لا سلّة ولا مخاطر، وحركة الصنف تبقى. */
const VIEWER = { username:'viewer', displayName:'مطّلع', role:'user', scopeAll:true,
  permissions:{ can_view_dashboard:true, can_view_catalog:true, can_view_amounts:true, can_view_suppliers:true, can_view_po:true, can_manage_rfq:false, can_manage_items:false, can_manage_suppliers:false, can_review_registrations:false } };

async function session(viewport, user) {
  const ctx = await browser.newContext({ viewport, locale: 'ar-SA' });
  const page = await ctx.newPage();
  const errors = [], csp = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  await blockSupabase(ctx);
  await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.renderRoleBoards === 'function', { timeout: 15000 });
  await enterApp(page);
  await page.evaluate((u) => {
    STATE.currentUser = JSON.parse(JSON.stringify(u));
    try { hideLoginScreen(); } catch (e) {}
    try { hydSettle('ready'); } catch (e) {}
    CLOUD.enabled = false; CLOUD.client = null;
    const iso = (d) => new Date(Date.now() - d * 864e5).toISOString();
    const mon = (back) => { const d = new Date(); d.setUTCDate(5); d.setUTCMonth(d.getUTCMonth() - back); return d.toISOString(); };
    /* أصناف وأسعار معروفة فوق بذرة الملف */
    STATE.items.push(
      { code:'T-SOAP', name:'صابون سائل اختبار 5 لتر', category:'منظفات اختبار', unit:'حبة', last_price:30, last_date:'2026-12-01' },
      { code:'T-WIRE', name:'سلك اختبار 2.5 مم', category:'كهرباء اختبار', unit:'لفة', last_price:120, last_date:'2026-12-10' });
    STATE.history.push(
      { num:910001, code:'T-SOAP', name:'صابون سائل اختبار 5 لتر', unit:'حبة', price:25, supplier:'مورد ألف', date:'2026-08-01', reference:'R1' },
      { num:910002, code:'T-SOAP', name:'صابون سائل اختبار 5 لتر', unit:'حبة', price:30, supplier:'مورد باء', date:'2026-12-01', reference:'R2' },
      { num:910003, code:'T-WIRE', name:'سلك اختبار 2.5 مم', unit:'لفة', price:100, supplier:'مورد ألف', date:'2026-03-01', reference:'R3' },
      { num:910004, code:'T-WIRE', name:'سلك اختبار 2.5 مم', unit:'لفة', price:80, supplier:'مورد باء', date:'2026-06-01', reference:'R4' },
      { num:910005, code:'T-WIRE', name:'سلك اختبار 2.5 مم', unit:'لفة', price:120, supplier:'مورد ألف', date:'2026-12-10', reference:'R5' });
    STATE.suppliers.push({ name:'مورد بلا تواصل للاختبار' });
    /* طلبات شراء: قرار ينتظرني · متأخر لدى المشتريات · سلّة متكررة على شهرين */
    STATE.purchaseRequests = [
      { id:'PR-DG2026-0901', title:'طلب ينتظر قراري', status:'in_review', current_seq:1, requester:'f1', submitted_at:iso(1),
        approvals:[{ seq:1, decision:'pending', approver:'Abdullah' }], items:[] },
      { id:'PR-DG2026-0902', title:'متأخر لدى المشتريات', status:'approved', workflow_state:'pricing', requester:'f1',
        proc_status:'in_progress', proc_started_by:'p2', proc_started_at:iso(40), pricing_authorized_at:iso(41), items:[] },
      { id:'PR-DG2026-0903', title:'سلّة الشهر الماضي', status:'approved', workflow_state:'ordered', requester:'f1', submitted_at:mon(1),
        items:[{ item_code:'T-SOAP', description:'صابون', unit:'حبة', requested_qty:10 }] },
      { id:'PR-DG2026-0904', title:'سلّة هذا الشهر', status:'approved', workflow_state:'ordered', requester:'f1', submitted_at:mon(0),
        items:[{ item_code:'T-SOAP', description:'صابون', unit:'حبة', requested_qty:10 }] },
    ];
    TASKS.prWanted = true; TASKS.prLoaded = true; TASKS.loaded = true;
  }, user);
  await page.evaluate(() => { try { startApp(); } catch (_) {} });
  await page.evaluate((u) => { STATE.currentUser = u; try { hydSettle('ready'); } catch (_) {} try { applyUserRoleToUI(); } catch (_) {}
    TASKS.prWanted = true; TASKS.prLoaded = true; TASKS.loaded = true; STATE.dashTrackCode = 'T-WIRE'; }, user);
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
  const { ctx, page, errors, csp } = await session(vp, ADMIN);
  await page.evaluate(() => navigate('dashboard'));
  await page.waitForSelector('#tasks-panel .tp-card', { timeout: 8000 });

  // ① ما ينتظرك
  const cards = await page.$$eval('#tasks-panel .tp-card', (n) => n.map((x) => x.innerText.replace(/\s+/g, ' ')));
  ok(`[${label}] «طلبات شراء بانتظار قرارك» = 1`, cards.some((c) => /^1 طلبات شراء بانتظار قرارك/.test(c)), cards.join(' | '));
  ok(`[${label}] «طلبات متأخرة لدى المشتريات» = 1`, cards.some((c) => /^1 طلبات متأخرة لدى المشتريات/.test(c)));
  ok(`[${label}] لا بطاقة «لم يصدر لها أمر بعد»`, !cards.some((c) => /لم يصدر لها أمر بعد/.test(c)));

  // ② السلّة
  const basketVisible = await page.locator('#dash-basket-card').isVisible();
  ok(`[${label}] السلّة ظاهرة للمشتريات`, basketVisible);
  const basket = await page.locator('#dash-basket').innerText();
  ok(`[${label}] السلّة تسعّر المتكرر (300 ر.س شهرياً لصابون 10 × 30)`, /صابون سائل اختبار/.test(basket) && /300 ر\.س/.test(basket), basket.slice(0, 200));
  ok(`[${label}] وتقول اتّجاه التغيّر عن السعر السابق`, /أعلى بـ 50 ر\.س/.test(basket));

  // ③ حركة صنف
  const track = await page.locator('#dash-track').innerText();
  ok(`[${label}] حركة الصنف: آخر/أدنى/أعلى بمورّديها`, /سلك اختبار/.test(track) && /أدنى سعر/.test(track) && /مورد باء/.test(track), track.slice(0, 220));
  ok(`[${label}] والرسم مرسوم`, await page.locator('#dash-track-chart svg').count() === 1);
  await page.fill('#dash-track-q', 'صابون سائل اختبار');
  await page.waitForSelector('#dash-track-results button', { timeout: 4000 });
  await page.locator('#dash-track-results button').first().click();
  await page.waitForTimeout(150);
  const track2 = await page.locator('#dash-track').innerText();
  ok(`[${label}] البحث والنقر يبدّلان الصنف المعروض`, /صابون سائل اختبار/.test(track2) && await page.locator('#dash-track-results').isHidden(), track2.slice(0, 120));

  // ④ المخاطر
  const risks = await page.locator('#dash-risks').innerText();
  ok(`[${label}] المخاطر ظاهرة لمن يدير الموردين وتعُدّ من بلا تواصل`, await page.locator('#dash-risks-card').isVisible() && /بلا هاتف ولا جوال ولا بريد/.test(risks), risks.slice(0, 160));

  ok(`[${label}] لا انزلاق أفقيّ`, (await overflow(page)) <= 0, String(await overflow(page)));
  await shot(page, `role-${label}`);
  if (SHOTS) {
    await page.locator('#tasks-panel').screenshot({ path: `${SHOTS}/role-${label}-tasks.png` });
    await page.locator('#dash-role-row').screenshot({ path: `${SHOTS}/role-${label}-row.png` });
    await page.locator('#dash-risks-card').screenshot({ path: `${SHOTS}/role-${label}-risks.png` });
  }

  if (label === 'desktop') {
    // النقر يصل الشاشة المُصفّاة
    await page.locator('#tasks-panel .tp-card', { hasText: 'متأخرة لدى المشتريات' }).click();
    await page.waitForTimeout(400);
    const st = await page.evaluate(() => ({ page: STATE.page, b: STATE.prBucket, late: STATE.prLateOnly, mode: STATE.prWorkspaceMode }));
    ok('[desktop] «متأخرة لدى المشتريات» تفتح خانة المشتريات مُصفّاةً بالمتأخر', st.page === 'pr' && st.b === 'procurement' && st.late === true && st.mode === 'track', JSON.stringify(st));
    await page.evaluate(() => navigate('dashboard'));
    await page.locator('#dash-risks button', { hasText: 'عرضهم' }).first().click();
    await page.waitForTimeout(300);
    const sp = await page.evaluate(() => ({ page: STATE.page, gap: document.getElementById('sup-gaps')?.value }));
    ok('[desktop] «عرضهم» تفتح الموردين مُصفّين بالنقص', sp.page === 'suppliers' && sp.gap === 'contact', JSON.stringify(sp));
  }
  ok(`[${label}] صفر خطأ صفحة`, errors.length === 0, errors.join(' | '));
  ok(`[${label}] صفر انتهاك CSP`, csp.length === 0, csp.join(' | '));
  await ctx.close();
}

// الدور: موظّف مكتب بلا مشتريات ولا موردين
{
  const { ctx, page, errors } = await session({ width: 1280, height: 900 }, VIEWER);
  await page.evaluate(() => navigate('dashboard'));
  await page.waitForTimeout(300);
  ok('[viewer] السلّة مخفيّة عمّن لا يشتري', await page.locator('#dash-basket-card').isHidden());
  ok('[viewer] والمخاطر مخفيّة عمّن لا يدير الموردين', await page.locator('#dash-risks-card').isHidden());
  ok('[viewer] وحركة الصنف تبقى وتملأ الصفّ', await page.locator('#dash-track-card').isVisible()
     && await page.evaluate(() => document.getElementById('dash-role-row').classList.contains('single')));
  ok('[viewer] صفر خطأ صفحة', errors.length === 0, errors.join(' | '));
  await shot(page, 'role-viewer');
  await ctx.close();
}

await browser.close();
const failed = checks.filter((c) => !c.p);
for (const c of checks) console.log(`${c.p ? '✓' : '✗'} ${c.n}${!c.p && c.d ? '  — ' + c.d : ''}`);
console.log(`\n${checks.length - failed.length}/${checks.length}`);
process.exit(failed.length ? 1 : 0);
