/* ══════════════════════════════════════════════════════════════════════
   سرعة شاشة طلبات الشراء (بلاغ المالك 2026-12-19) — فحص متصفّح تحت CSP الإنتاج
   ----------------------------------------------------------------------
   «الشاشة تأخذ وقتاً طويلاً في التحميل، وإذا وافقت على طلب أخذ وقتاً حتى أدخل على
   طلب ثانٍ». عميل Supabase مُقلَّد بتأخير ثابت لكل طلب شبكة (DELAY) يسجّل كل استعلام،
   فيُقاس عدد **الموجات** لا الثواني المطلقة:
   ① التحميل الأوّل موجةٌ متوازية واحدة (كانت ثمانية جداول متسلسلة) ·
   ② بعد الاعتماد لا يُجلب إلا صفوف الطلب الذي تغيّر، والشاشة لا تُفرَغ ·
   ③ الأحداث اللحظية تُجمَّع وتحدّث طلبها وحده برسمٍ واحد ·
   ④ نداءات التحميل المتزامنة لا تتكرّر.
   الاستعمال: node scripts/csp-preview-server.mjs ثمّ node scripts/e2e/pr-load-speed.mjs
   ══════════════════════════════════════════════════════════════════════ */
import { resolveChromiumExecutable } from './chromium-path.mjs';
const { chromium } = await import('../../node_modules/playwright/index.mjs');
import { blockSupabase, enterApp } from './app-boot.mjs';

const ORIGIN = 'http://127.0.0.1:8812';
const DELAY = 150;
const checks = [];
const ok = (n, p, d) => checks.push({ n, p: !!p, d });
const ep = resolveChromiumExecutable();
const browser = await chromium.launch(ep ? { headless: true, executablePath: ep } : { headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [], csp = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
await blockSupabase(page);
await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof window.prLoadAll === 'function' && typeof window.prReloadOne === 'function', { timeout: 15000 });
await enterApp(page);

await page.evaluate((DELAY) => {
  try { hideLoginScreen(); } catch (e) {}
  STATE.currentUser = { username:'abdullah', displayName:'عبدالله', role:'admin', permissions:{} };
  /* قاعدة مصغّرة: 40 طلباً، نصفها ينتظر اعتماد المستخدم الحاليّ */
  const DB = { proc_purchase_requests:[], proc_pr_items:[], proc_departments:[{ id:'DEP-OPS', name_ar:'الصيانة والتشغيل', active:true }],
    proc_pr_messages:[], proc_pr_templates:[], proc_pr_approvals:[], proc_users:[{ username:'abdullah', display_name:'عبدالله', active:true, role:'admin' }],
    proc_pr_attachments:[], proc_pr_audit:[], proc_pr_po_links:[], proc_pr_item_allocations:[] };
  let iid = 1, aid = 1;
  for (let n = 1; n <= 40; n++) {
    const id = 'PR-DG2026-' + String(n).padStart(4, '0'), pend = n % 2 === 0;
    DB.proc_purchase_requests.push({ id, request_no:id, title:'طلب ' + n, requester:'mostafa.kishk', requester_name:'مصطفى كشك',
      department_id:'DEP-OPS', project:'أمانة الأحساء', created_at:new Date(Date.now() - n * 3600e3).toISOString(),
      status: pend ? 'in_review' : 'approved', workflow_state: pend ? 'maintenance_review' : 'pricing', current_seq: pend ? 1 : null, revision:1 });
    DB.proc_pr_items.push({ id:iid++, pr_id:id, seq:1, description:'صابون سائل', unit:'حبة', requested_qty:10 });
    if (pend) DB.proc_pr_approvals.push({ id:aid++, pr_id:id, seq:1, revision:1, decision:'pending', approver:'abdullah', approver_name:'عبدالله', stage_label:'اعتماد الحاجة' });
    for (let k = 0; k < 5; k++) DB.proc_pr_audit.push({ id:aid++, pr_id:id, action:'submit', actor:'mostafa.kishk', created_at:new Date().toISOString() });
  }
  const LOG = window.__qlog = [];
  let live = 0; window.__qmax = 0;
  const run = async (q) => {
    live++; window.__qmax = Math.max(window.__qmax, live);
    const rec = { table:q.t, filters:q.f.map(f => f[0] + ':' + f[1]), t0:performance.now() };
    LOG.push(rec);
    await new Promise(r => setTimeout(r, DELAY));
    live--; rec.t1 = performance.now();
    let rows = (DB[q.t] || []).filter(r => q.f.every(([op, col, v]) => op === 'eq' ? r[col] === v : op === 'in' ? v.includes(r[col]) : true));
    if (q.r) rows = rows.slice(q.r[0], q.r[1] + 1);
    return { data: rows.map(r => Object.assign({}, r)), error:null };
  };
  const builder = (t) => { const q = { t, f:[], r:null }; const b = {
    select(){ return b; }, order(){ return b; }, range(a, z){ q.r = [a, z]; return b; },
    eq(col, v){ q.f.push(['eq', col, v]); return b; }, in(col, v){ q.f.push(['in', col, v]); return b; },
    then(res, rej){ return run(q).then(res, rej); } }; return b; };
  CLOUD = window.CLOUD = { enabled:true, client:{
    auth:{ getSession: async () => ({ data:{ session:{ access_token:'jwt' } } }) },
    from: builder,
    rpc: async (fn, args) => {
      LOG.push({ table:'rpc:' + fn, filters:[], t0:performance.now() });
      await new Promise(r => setTimeout(r, DELAY));
      if (fn === 'pr_decide') {
        const a = DB.proc_pr_approvals.find(x => x.pr_id === args.p_pr_id && x.decision === 'pending');
        if (a) { a.decision = 'approved'; a.acted_at = new Date().toISOString(); }
        const pr = DB.proc_purchase_requests.find(x => x.id === args.p_pr_id);
        pr.workflow_state = 'procurement_review'; pr.current_seq = 2;
        return { data:{ workflow_state:'procurement_review' }, error:null };
      }
      return { data:null, error:null };
    } } };
  window.prNotifyPR = () => {};      // البريد خارج القياس
  STATE.prWorkspaceMode = 'action'; STATE.prView = 'list'; STATE.prTrackId = null;
  STATE.prBucket = 'live'; STATE.prLateOnly = false; STATE.prWorkspaceSearch = '';
  __prLoaded = false; STATE.purchaseRequests = [];
}, DELAY);

/* ① التحميل الأوّل */
const cold = await page.evaluate(async () => {
  __qlog.length = 0; window.__qmax = 0;
  const t = performance.now(); await prLoadAll(); const dt = performance.now() - t;
  return { dt, n: __qlog.length, max: window.__qmax, count: STATE.purchaseRequests.length };
});
ok(`① التحميل الأوّل موجةٌ واحدة: ${Math.round(cold.dt)}ms لـ${cold.n} استعلامات (كان ≈ تسع موجات = ${9 * DELAY}ms)`,
  cold.dt < 2.5 * DELAY && cold.max >= 9 && cold.count === 40, JSON.stringify(cold));
ok('  وسجلّ التدقيق ليس ضمن التحميل الجماعيّ', !(await page.evaluate(() => __qlog.some(q => q.table === 'proc_pr_audit'))));

/* شاشة «يحتاج إجرائي» مرسومة */
await page.evaluate(async () => { navigate('pr'); await renderPRPortal(); });
await page.waitForSelector('.pr-work-queue', { timeout: 10000 });

/* ② الاعتماد: لا تحميل كامل، ولا إفراغ للشاشة */
const after = await page.evaluate(async () => {
  const host = document.getElementById('pr-root');
  let blanked = false;
  const mo = new MutationObserver(() => { if (/يحمّل طلبات الشراء/.test(host.textContent)) blanked = true; });
  mo.observe(host, { childList:true, subtree:true, characterData:true });
  const first = STATE.purchaseRequests.find(p => p.workflow_state === 'maintenance_review');
  STATE.prTrackId = first.id; await renderPRPortal();
  __qlog.length = 0;
  const t = performance.now(); await prAct(first.id, 'approve', ''); const dt = performance.now() - t;
  const selectedNow = STATE.prTrackId, localState = (STATE.purchaseRequests.find(p => p.id === first.id) || {}).workflow_state;
  await new Promise(r => setTimeout(r, 4 * 150));   // التحديث في الخلفية
  mo.disconnect();
  const reads = __qlog.filter(q => !q.table.startsWith('rpc:'));
  const scans = reads.filter(q => !q.filters.length);
  const upd = STATE.purchaseRequests.find(p => p.id === first.id);
  return { id:first.id, dt, reads:reads.length, scans:scans.map(q => q.table), blanked, state:upd && upd.workflow_state,
           selected:selectedNow, localState, full: upd && upd._full, stillPending:STATE.purchaseRequests.filter(p => p.workflow_state === 'maintenance_review').length };
});
ok(`② بعد الاعتماد يُجلب الطلب الذي تغيّر وحده (صفر مسح كامل لأيّ جدول)`, after.scans.length === 0 && after.reads > 0, JSON.stringify(after));
ok(`  والزمن من النقر حتى الجاهزية ${Math.round(after.dt)}ms = رحلة القرار وحدها (لا ينتظر إعادة الجلب)`, after.dt < 1.8 * DELAY, String(Math.round(after.dt)));
ok('  والقرار يظهر في القائمة فوراً قبل إعادة الجلب', after.localState === 'procurement_review', after.localState);
ok('  ثمّ يُكمِل التحديث في الخلفية الطلبَ بسجلّه', after.state === 'procurement_review' && after.full === true, JSON.stringify(after));
ok('  والشاشة لم تُفرَغ لرسالة «يحمّل طلبات الشراء»', !after.blanked);
ok('  والطلب التالي المنتظر يصير المختار تلقائياً', after.selected && after.selected !== after.id && after.stillPending === 19, JSON.stringify(after));

/* ③ الأحداث اللحظية: تُجمَّع وتُحدّث طلبها وحده برسمٍ واحد */
const rt = await page.evaluate(async () => {
  __qlog.length = 0;
  let renders = 0; const orig = window.renderPRPortal;
  window.renderPRPortal = async (...a) => { renders++; return orig.apply(this, a); };
  const id = STATE.purchaseRequests[5].id;
  prRtEnqueue({ table:'proc_purchase_requests', new:{ id } });
  prRtEnqueue({ table:'proc_purchase_requests', new:{ id } });
  prRtEnqueue({ table:'proc_pr_messages', new:{ id:9, pr_id:id } });
  await new Promise(r => setTimeout(r, 400 + 3 * 150 + 300));
  window.renderPRPortal = orig;
  const reads = __qlog.filter(q => !q.table.startsWith('rpc:'));
  return { renders, scans: reads.filter(q => !q.filters.length).map(q => q.table), targeted: [...new Set(reads.map(q => q.filters.join(',')))] };
});
ok('③ ثلاثة أحداث لحظية للطلب نفسه ⇒ تحديثٌ موضعيّ واحد ورسمٌ واحد', rt.renders === 1 && rt.scans.length === 0 && rt.targeted.length <= 2, JSON.stringify(rt));

/* ④ نداءات التحميل المتزامنة لا تتكرّر */
const dedupe = await page.evaluate(async () => {
  __qlog.length = 0; __prLoaded = false;
  await Promise.all([prLoadAll(), prLoadAll(), prLoadAll()]);
  return __qlog.filter(q => q.table === 'proc_purchase_requests').length;
});
ok('④ ثلاثة نداءات تحميل متزامنة ⇒ تحميلٌ واحد', dedupe === 1, String(dedupe));

ok('لا أخطاء صفحة', errors.length === 0, errors.slice(0, 2).join(' | '));
ok('لا انتهاك CSP', csp.length === 0, csp.slice(0, 1).join(''));
await browser.close();
let fail = 0;
for (const c of checks) { console.log(`${c.p ? '✓' : '✗'} ${c.n}${!c.p && c.d ? '  — ' + c.d : ''}`); if (!c.p) fail++; }
console.log(`\n${checks.length - fail}/${checks.length}`);
process.exit(fail ? 1 : 0);
