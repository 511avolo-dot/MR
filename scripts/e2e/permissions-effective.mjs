#!/usr/bin/env node
/**
 * صلاحيات مؤثِّرة فعلاً — فحص متصفّح تحت CSP الإنتاج.
 *
 * يُعيد بلاغ المالك (2026-12-31) كما وقع: مدير النظام ينشئ «مدير النقليات» من النموذج
 * **بنقرٍ حقيقيّ**، فيُفحَص ما يُرسَل للخادم، ثمّ يُفتَح النظام بذلك الصفّ نفسه كما خزّنته
 * القاعدة ويُقاس ما يُرسَم فعلاً: أي شاشات، وأي أوامر، وأي طلبات شبكة.
 *
 *     node scripts/csp-preview-server.mjs & node scripts/e2e/permissions-effective.mjs [مجلّد-لقطات]
 */
import { chromium } from '../../node_modules/playwright/index.mjs';
import { resolveChromiumExecutable } from './chromium-path.mjs';
import { blockSupabase, enterApp } from './app-boot.mjs';

const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:8812';
const SHOTS = process.argv[2] || '';
let passed = 0, failed = 0;
const ok = (n, c, d = '') => { c ? passed++ : failed++; console.log(`  ${c ? '✓' : '✗'} ${n}${!c && d ? '  → ' + d : ''}`); };

const ep = resolveChromiumExecutable();
const browser = await chromium.launch(ep ? { headless: true, executablePath: ep } : { headless: true });
const errors = [], csp = [];

/* سحابة مُقلَّدة تحفظ الصفوف وتُطبّق ما تُطبّقه القاعدة على القراءة: من بقطاع يرى صفّه. */
async function open(viewport, me) {
  const ctx = await browser.newContext({ viewport, locale: 'ar-SA', deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  await blockSupabase(ctx);
  await page.route('**/api/admin-users', async (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { ok: true } });
    const b = r.request().postDataJSON();
    const res = await page.evaluate((p) => window.__server(p), b);
    return r.fulfill({ status: res.status, json: res.body });
  });
  await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.openUserForm === 'function');
  await enterApp(page);
  await page.evaluate((who) => {
    window.__db = window.__db || {
      proc_users: [
        { username: 'Abdullah', display_name: 'عبدالله', role: 'admin', active: true, permissions: {}, pr_profile_key: 'module_admin' },
        { username: 'Mahmoud', display_name: 'محمود العامودي', role: 'user', active: true, scope_all: true, pr_profile_key: 'procurement_officer',
          pr_permission_overrides: { pr_view_financials: true }, department_id: 'DEP-OPS', permissions: Object.fromEntries(ROLE_PRESETS.find(p => p.key === 'buyer').on.map(k => [k, true])) },
      ],
      proc_departments: [{ id: 'DEP-OPS', name_ar: 'الصيانة والتشغيل', sector: 'الصيانة والتشغيل', active: true }, { id: 'DEP-LOG', name_ar: 'النقليات', sector: 'النقليات', active: true }],
      proc_pr_permission_profiles: [
        { profile_key: 'requester', active: true, permissions: { pr_create: true, pr_comment: true, pr_upload_attachments: true } },
        { profile_key: 'maintenance_manager', active: true, permissions: { pr_create: true, pr_view_department: true, pr_approve_maintenance: true } },
        { profile_key: 'procurement_officer', active: true, permissions: { pr_manage_pricing: true, pr_view_financials: true } }],
      proc_purchase_orders: [
        { po_number: 'P.O-DG26-3301', sector: 'النقليات', project: 'ورشة النقليات', supplier: 'مورد الإطارات', subtotal: 1000, status: 'قيد التوريد', issue_date: '2026-12-20', items: [{ desc: 'إطار', qty: 4, unit: 'حبة', price: 250 }] },
        { po_number: 'P.O-DG26-3302', sector: 'الصيانة والتشغيل', project: 'جامعة', supplier: 'مورد النظافة', subtotal: 2000, status: 'قيد المراجعة', issue_date: '2026-12-21', items: [{ desc: 'صابون', qty: 10, unit: 'حبة', price: 200 }] }],
      proc_items: [{ code: 'A1', name: 'صنف سرّي', category: 'فئة', unit: 'حبة' }],
      proc_history: [{ num: 1, code: 'A1', supplier: 'مورد', price: 5, date: '2026-12-01' }],
      proc_suppliers: [{ id: 'S1', name: 'مورد سرّي' }],
    };
    window.__reads = []; window.__posts = [];
    /* الخادم كما هو: النطاق الفارغ مرفوض، وما يصل يُخزَّن. */
    window.__server = (b) => {
      window.__posts.push(b);
      const row = window.__db.proc_users.find(u => u.username === b.username);
      if (b.action === 'create' || b.scope_all !== undefined) {
        if (b.role !== 'admin' && !(row && row.role === 'admin') && b.scope_all !== true && !(b.scope_sectors || []).length) return { status: 400, body: { error: 'حدّد نطاق المستخدم' } };
      }
      const keep = ['permissions', 'pr_profile_key', 'pr_permission_overrides', 'department_id', 'pr_department_ids', 'scope_all', 'scope_sectors', 'notify_email', 'active'];
      const patch = Object.fromEntries(keep.filter(k => k in b).map(k => [k, b[k]]));
      if (window.__dropScope) { delete patch.scope_all; delete patch.scope_sectors; }   // الخادم القديم
      if (b.action === 'create') window.__db.proc_users.push({ username: b.username, display_name: b.displayName, role: b.role, ...patch });
      else if (row) Object.assign(row, patch);
      return { status: 200, body: { ok: true } };
    };
    const q = (t) => {
      window.__reads.push(t);
      let rows = (window.__db[t === 'proc_po_visible' ? 'proc_purchase_orders' : t] || []).slice();
      const meRow = window.__db.proc_users.find(u => u.username === STATE.currentUser?.username);
      if (t === 'proc_users' && meRow && meRow.role !== 'admin' && !meRow.scope_all) rows = [meRow];
      if (/purchase_orders|po_visible/.test(t) && (meRow?.scope_sectors || []).length) rows = rows.filter(r => meRow.scope_sectors.includes(r.sector));
      const o = { data: rows, error: null, count: rows.length };
      const c = new Proxy(function () {}, { get: (_, k) => {
        if (k === 'then') return (f, g) => Promise.resolve(o).then(f, g);
        if (k === 'maybeSingle' || k === 'single') return async () => ({ data: rows[0] || null, error: null });
        if (k === 'range') return (a, b) => Promise.resolve({ data: rows.slice(a, b + 1), error: null });
        if (k === 'eq') return (col, v) => { rows = rows.filter(r => String(r[col]) === String(v)); o.data = rows; return c; };
        return () => c; } });
      return c;
    };
    CLOUD.enabled = true; CLOUD.dataLoaded = true; CLOUD.viaProxy = true;
    CLOUD.client = { from: q, rpc: async () => ({ data: null, error: null }), removeChannel() {},
      auth: { getSession: async () => ({ data: { session: { access_token: 'jwt' } } }), signOut: async () => ({}) },
      channel: () => ({ on() { return this; }, subscribe() { return this; } }) };
    window.CLOUD = CLOUD;
    window.__as = async (username) => {
      STATE.currentUser = { username, role: 'user', permissions: {}, scopeSectors: [] };
      const u = (await fetchCloudUsers(true))[username];
      STATE.currentUser = { username: u.username, role: u.role, displayName: u.displayName, permissions: u.permissions, scopeSectors: u.scopeSectors, scopeAll: u.scopeAll, permV: 2 };
      STATE.departments = []; window.__reads = [];
      applyUserRoleToUI(); await refreshFromCloud(); navigate(homePage());
    };
    /* `startApp` لازمة: مستمعات النموذج تُربَط فيها لا في الإقلاع. */
    return window.__as(who).then(() => { if (!__APP_STARTED) startApp(); return window.__as(who); });
  }, me);
  return { ctx, page };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const sidebar = (page) => page.evaluate(() => [...document.querySelectorAll('.nav-item[data-page]')].filter(n => getComputedStyle(n).display !== 'none').map(n => n.dataset.page));

/* ══ ١) الإنشاء من النموذج بنقرٍ حقيقيّ ══ */
const { page } = await open({ width: 1280, height: 950 }, 'Abdullah');
await page.evaluate(() => openUserForm('add'));
await page.waitForSelector('#modal-user-form.active');
ok('النموذج يبدأ فارغاً: لا صلاحية ولا نطاق محدَّد', await page.evaluate(() =>
  document.querySelectorAll('#uf-perms-grid input:checked, #uf-scope-grid input:checked, input[name="uf-scope"]:checked').length === 0));
await page.fill('#uf-username', 'a.arafa'); await page.fill('#uf-display', 'عبد الرحمن عرفة'); await page.fill('#uf-password', 'Passw0rd!');
await page.click('#uf-save');
ok('والحفظ بلا شاشة يُمنَع برسالة واضحة ولا يُرسَل شيء', await page.evaluate(() =>
  /شاشة/.test(document.getElementById('uf-error').textContent) && window.__posts.length === 0));
await page.click('#uf-perms-grid input[data-perm="can_view_po"]');
await page.click('#uf-perms-grid input[data-perm="can_view_pr"]');
await page.click('#uf-save');
ok('⚠️ والحفظ بلا قطاع يُمنَع (كان يعني وصولاً كاملاً)', await page.evaluate(() =>
  /نطاق/.test(document.getElementById('uf-error').textContent) && window.__posts.length === 0));
await page.click('#uf-scope-grid input[data-scope="النقليات"]');
ok('وتحديد قطاع يختار «قطاعات محدَّدة»', await page.isChecked('#uf-scope-sectors'));
await page.click('#uf-perms-grid input[data-perm="can_create_po"]');
const deps = await page.evaluate(() => document.querySelector('[data-perm="can_view_amounts"]').checked);
await page.click('#uf-perms-grid input[data-perm="can_view_amounts"]');
ok('«إنشاء أمر» يجرّ رؤية المبالغ، وسحبها يسحبه', deps && await page.evaluate(() => !document.querySelector('[data-perm="can_create_po"]').checked));
await page.click('[data-uf-preset="supervisor"]');
await page.click('#uf-scope-grid input[data-scope="النقليات"]', { trial: true });
const sum = await page.textContent('#uf-summary');
ok('والملخّص يقول ماذا سيرى: شاشتان والنقليات', /الشاشات \(2\)/.test(sum) && /أوامر الشراء، طلبات الشراء/.test(sum) && /النقليات/.test(sum), sum.replace(/\s+/g, ' '));
await page.evaluate(() => document.getElementById('uf-summary').scrollIntoView({ block: 'end' }));
await shot(page, '1-user-form-summary');
await page.evaluate(() => document.querySelector('#modal-user-form .modal-body').scrollTop = 0); await shot(page, '1-user-form');
await page.click('#uf-save');
await page.waitForFunction(() => !document.getElementById('modal-user-form').classList.contains('active'));
const post = await page.evaluate(() => window.__posts.find(p => p.action === 'create'));
ok('⚠️ القطاع المختار يصل الخادم (كان يسقط صامتاً)', JSON.stringify(post.scope_sectors) === '["النقليات"]' && post.scope_all === false, JSON.stringify(post));
ok('وإدارة الطلبات تتبع القطاع', post.department_id === 'DEP-LOG' && post.pr_department_ids.join() === 'DEP-LOG');
await page.waitForSelector('#modal-users.active .user-row');
const listTxt = await page.textContent('#users-list');
ok('وقائمة المستخدمين تقول لكلٍّ ما يراه وقطاعاته', /عبد الرحمن عرفة[\s\S]*يرى: أوامر الشراء، طلبات الشراء[\s\S]*القطاعات: النقليات/.test(listTxt.replace(/\s+/g, ' ')));
await shot(page, '2-users-list');

/* وخادمٌ لا يحفظ النطاق لا يمرّ صامتاً */
const silent = await page.evaluate(async () => { window.__dropScope = true;
  const r = await createUser({ username: 'b.silent', displayName: 'س', password: 'Passw0rd!', role: 'user', permissions: { can_view_po: true }, scopeSectors: ['النقليات'], scopeAll: false });
  window.__dropScope = false; return r; });
ok('وما لم يُحفَظ يُقال للمدير بالاسم', silent.ok === false && /نطاق القطاعات/.test(silent.error), JSON.stringify(silent));

/* ══ ٢) الدخول بالحساب نفسه ══ */
await page.evaluate(() => { closeModal('modal-users'); return window.__as('a.arafa'); });
await page.waitForTimeout(400);
ok('⚠️ مدير النقليات يرى شاشتين فقط في الشريط الجانبي', (await sidebar(page)).join() === 'pr,purchase-orders', (await sidebar(page)).join());
const orders = await page.evaluate(() => ({ n: STATE.purchaseOrders.map(o => o.po_number), body: document.getElementById('page-purchase-orders').innerText, home: STATE.page }));
ok('ويهبط على أوامر النقليات وحدها', orders.home === 'purchase-orders' && orders.n.join() === 'P.O-DG26-3301' && !/3302/.test(orders.body));
ok('ولا يُطلَب له أصناف ولا أسعار ولا موردون', await page.evaluate(() => !window.__reads.some(t => /^proc_(items|history|suppliers)$/.test(t))), JSON.stringify(await page.evaluate(() => window.__reads)));
ok('ولا شيء منها في ذاكرة صفحته', await page.evaluate(() => STATE.items.length + STATE.history.length + STATE.suppliers.length === 0));
const blocked = await page.evaluate(() => ['dashboard', 'items', 'suppliers', 'registrations', 'reports', 'ai', 'entry', 'history'].filter(p => { navigate(p); return STATE.page === p; }));
ok('ولا تُفتَح له شاشة أخرى بنداء مباشر', blocked.length === 0, blocked.join());
await page.evaluate(() => { navigate('purchase-orders'); openCmdPalette('مورد'); }); await page.waitForTimeout(200);
ok('والبحث العامّ لا يعرض غير أوامره', !/سرّي/.test(await page.textContent('#cmd-results')) && !/3302/.test(await page.textContent('#cmd-results')));
await page.evaluate(() => closeCmdPalette());
ok('ولا إعدادات ولا مساعد ولا إنشاء أوامر', await page.evaluate(() => ['btn-settings', 'ai-fab', 'po-add-btn', 'po-import-btn'].every(i => getComputedStyle(document.getElementById(i)).display === 'none')));
await shot(page, '3-arafa-orders');

/* ══ ٣) المنح والسحب ══ */
await page.evaluate(() => { const u = window.__db.proc_users.find(x => x.username === 'a.arafa'); u.permissions = { ...u.permissions, can_view_suppliers: true }; return window.__as('a.arafa'); });
ok('منح «دليل الموردين» يفتح شاشته وحدها', (await sidebar(page)).join() === 'suppliers,pr,purchase-orders', (await sidebar(page)).join());
const sync = await page.evaluate(async () => {
  const u = window.__db.proc_users.find(x => x.username === 'a.arafa'); u.permissions = { ...u.permissions, can_view_suppliers: false };
  const same = await (async () => { const k = permSignature(STATE.currentUser); return k; })();
  const changed = await syncMyPermissions(true);
  return { changed, diff: same !== permSignature(STATE.currentUser), open: pageAllowed('suppliers') };
});
ok('وسحبه يسري على جلسته المفتوحة بلا خروج', sync.changed && sync.diff && !sync.open, JSON.stringify(sync));

/* ══ ٤) صفر انحدار: موظّف المشتريات · والتعديل يسحب فعلاً ══ */
const b = await open({ width: 1280, height: 950 }, 'Mahmoud');
ok('موظّف المشتريات يرى كل شاشاته وكل القطاعات', await b.page.evaluate(() => ['dashboard', 'items', 'entry', 'pricing', 'history', 'suppliers', 'registrations', 'pr', 'purchase-orders', 'reports', 'analytics', 'ai'].every(p => pageAllowed(p)) && STATE.purchaseOrders.length >= 2));
const a2 = await open({ width: 1280, height: 950 }, 'Abdullah');
await a2.page.evaluate(() => openUserForm('edit', 'Mahmoud')); await a2.page.waitForSelector('#modal-user-form.active');
ok('ونموذجه يعرض نطاقه «كل القطاعات» وصلاحياته كما هي', await a2.page.evaluate(() => document.getElementById('uf-scope-all').checked && document.querySelector('[data-perm="can_edit_po"]').checked && !document.querySelector('[data-perm="can_approve_po"]').checked));
await a2.page.click('#uf-perms-grid input[data-perm="can_view_amounts"]');
await a2.page.click('#uf-save'); await a2.page.waitForFunction(() => !document.getElementById('modal-user-form').classList.contains('active'));
const after = await a2.page.evaluate(async () => { await window.__as('Mahmoud'); return { money: fmtPrice(10), edit: hasPermission('can_edit_po') }; });
ok('⚠️ وسحب المبالغ يسري ولو كان له تجاوز قديم', after.money === '—' && !after.edit, JSON.stringify(after));

/* ══ ٥) حساب بلا شاشات، والجوال ══ */
await a2.page.evaluate(() => { window.__db.proc_users.push({ username: 'empty', display_name: 'فارغ', role: 'user', active: true, permissions: {} }); return window.__as('empty'); });
ok('حساب بلا شاشات يُقال له ذلك', await a2.page.evaluate(() => getComputedStyle(document.getElementById('page-noaccess')).display !== 'none' && STATE.purchaseOrders.length === 0));
const m = await open({ width: 393, height: 852 }, 'Abdullah');
await m.page.evaluate(() => openUserForm('edit', 'Mahmoud')); await m.page.waitForSelector('#modal-user-form.active');
ok('والنموذج على الجوال بلا انزلاق أفقيّ', await m.page.evaluate(() => { document.documentElement.style.overflowX = 'visible'; const e = document.querySelector('#modal-user-form .modal-body'); return e.scrollWidth <= e.clientWidth + 1; }));
await shot(m.page, '4-mobile-form');

ok('صفر خطأ صفحة وصفر انتهاك CSP', errors.length === 0 && csp.length === 0, [...errors, ...csp].slice(0, 3).join(' | '));
await browser.close();
console.log(`\nصلاحيات مؤثِّرة: ${passed}/${passed + failed}`);
process.exit(failed ? 1 : 0);
