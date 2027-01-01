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
      proc_access_roles: ROLE_PRESETS.filter(r => r.key !== 'none').map((r, i) => ({ key: r.key, name: r.label, hint: r.hint, scope: r.scope, profile: r.profile, sort: i, permissions: Object.fromEntries(r.on.map(k => [k, true])) })),
      proc_audit_log: [{ ts: '2026-12-30T10:00:00Z', username: 'Abdullah', display_name: 'عبدالله', action: 'edit', entity_type: 'user', entity_id: 'Mahmoud', old_value: { permissions: {} }, new_value: { permissions: { can_export: true } } }],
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
      const keep = ['permissions', 'pr_profile_key', 'pr_permission_overrides', 'department_id', 'pr_department_ids', 'scope_all', 'scope_sectors', 'notify_email', 'active', 'access_role', 'temp_access', 'access_until'];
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
    CLOUD.client = { from: q, rpc: async (fn, a) => {
      (window.__rpc = window.__rpc || []).push(fn);
      if (fn !== 'proc_role_save') return { data: null, error: null };
      const r = window.__db.proc_access_roles.find(x => x.key === a.p_key), members = [];
      if (r) window.__db.proc_users.filter(u => u.access_role === a.p_key).forEach(u => { Object.keys({ ...r.permissions, ...a.p_permissions }).forEach(k => { if (!!u.permissions[k] === !!r.permissions[k]) u.permissions[k] = !!a.p_permissions[k]; }); members.push(u.username); });
      if (r) { r.permissions = a.p_permissions; r.name = a.p_name; } else window.__db.proc_access_roles.push({ key: a.p_key, name: a.p_name, hint: a.p_hint, scope: a.p_scope, profile: a.p_profile, permissions: a.p_permissions, sort: 99 });
      return { data: { ok: true, members }, error: null }; }, removeChannel() {},
      auth: { getSession: async () => ({ data: { session: { access_token: 'jwt' } } }), signOut: async () => ({}) },
      channel: () => ({ on() { return this; }, subscribe() { return this; } }) };
    window.CLOUD = CLOUD;
    window.__as = async (username) => {
      STATE.currentUser = { username, role: 'user', permissions: {}, scopeSectors: [] };
      const u = (await fetchCloudUsers(true))[username];
      STATE.currentUser = { username: u.username, role: u.role, displayName: u.displayName, permissions: u.permissions, scopeSectors: u.scopeSectors, scopeAll: u.scopeAll, departmentId: u.departmentId, permV: PERM_MODEL_V };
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

/* ══ ١) الإنشاء من الشاشة بنقرٍ حقيقيّ ══ */
const nav = (p, pg) => p.click(`.nav-item[data-page="${pg}"]`);
const { page } = await open({ width: 1440, height: 950 }, 'Abdullah');
await nav(page, 'users'); await page.waitForSelector('#users-list .um-row');
await shot(page, '0-users');
await page.click('#btn-user-add'); await page.waitForSelector('#um-editor:not([hidden])');
ok('المحرّر يبدأ فارغاً: لا صلاحية ولا نطاق محدَّد', await page.evaluate(() =>
  document.querySelectorAll('#uf-perms-grid input:checked, #uf-scope-grid input:checked, input[name="uf-scope"]:checked').length === 0));
await page.fill('#uf-username', 'a.arafa'); await page.fill('#uf-display', 'عبد الرحمن عرفة');
await page.click('#um-genpass');
ok('وكلمة مرور قوية تُولَّد بضغطة', await page.evaluate(() => /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{12}$/.test(document.getElementById('uf-password').value)));
await page.click('#uf-save');
ok('والحفظ بلا شاشة يُمنَع برسالة واضحة ولا يُرسَل شيء', await page.evaluate(() => /شاشة/.test(document.getElementById('uf-error').textContent) && window.__posts.length === 0));
await page.click('#uf-perms-grid input[data-perm="can_view_po"]');
await page.click('#uf-save');
ok('⚠️ والحفظ بلا قطاع يُمنَع (كان يعني وصولاً كاملاً)', await page.evaluate(() => /نطاق/.test(document.getElementById('uf-error').textContent) && window.__posts.length === 0));
await page.click('#uf-perms-grid input[data-perm="can_create_po"]');
const deps = await page.isChecked('[data-perm="can_view_amounts"]');
await page.click('#uf-perms-grid input[data-perm="can_view_amounts"]');
ok('«إنشاء أمر» يجرّ رؤية المبالغ، وسحبها يسحبه', deps && !(await page.isChecked('#uf-perms-grid [data-perm="can_create_po"]')));
await page.click('[data-uf-preset="supervisor"]');
await page.click('#uf-scope-grid input[data-scope="النقليات"]');
await page.click('#uf-perms-grid input[data-perm="can_export"]');
const hint = await page.textContent('#uf-preset-hint');
ok('والاستثناء عن الدور يُقال بالاسم', /زيادة: تصدير/.test(hint), hint);
await page.click('#uf-preset-hint .um-link');
const sum = (await page.textContent('#uf-summary')).replace(/\s+/g, ' ');
ok('ويُعاد كدوره، والملخّص: شاشتان والنقليات', /أوامر الشراء\s*طلبات الشراء/.test(sum) && /النقليات/.test(sum) && !/لوحة التحكم/.test(sum), sum);
await page.selectOption('#um-tempkey', 'can_view_reports'); const until = await page.evaluate(() => umToday()); await page.fill('#um-tempdate', until); await page.click('#um-tempadd');
ok('وصول مؤقت يُضاف بتاريخه ويظهر أثره', /التقارير/.test(await page.textContent('#um-templist')) && /التقارير/.test(await page.textContent('#uf-summary')));
await page.evaluate(() => window.scrollTo(0, 0)); await shot(page, '1-new-user');
if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-new-user-full.png`, fullPage: true });

/* ══ ٢) المعاينة قبل الحفظ ══ */
await page.click('#um-preview'); await page.waitForSelector('.pv-bar');
const pv = await page.evaluate(async () => { const w = await CLOUD.client.from('proc_users').update({ role: 'admin' }).eq('username', 'x'); localStorage.setItem('zz', '1');
  const api = await fetch('/api/admin-users', { method: 'POST', body: '{}' });
  return { orders: STATE.purchaseOrders.map(o => o.po_number).join(), w: !!w.error, ls: localStorage.getItem('zz'), api: api.status, posts: window.__posts.length, edit: [...document.querySelectorAll('#page-purchase-orders button')].filter(b => b.offsetParent && /أمر شراء جديد|إضافة أمر/.test(b.textContent)).length }; });
ok('⚠️ المعاينة: شاشاته وقطاعه وحدهما', (await sidebar(page)).join() === 'pr,purchase-orders,reports' && pv.orders === 'P.O-DG26-3301' && !pv.edit, JSON.stringify([await sidebar(page), pv]));
ok('⚠️ ولا يُكتب فيها شيء: قاعدة وخادم وذاكرة متصفّح', pv.w && pv.ls === null && pv.api === 403 && pv.posts === 0, JSON.stringify(pv));
await shot(page, '2-preview');
const draft = await page.evaluate(() => JSON.parse(sessionStorage.getItem('um_draft')));
ok('والمسودّة محفوظة للعودة إليها بلا كلمة المرور', draft.form.displayName === 'عبد الرحمن عرفة' && !JSON.stringify(draft).includes('password'));
await page.context().close();

/* ══ ٣) الحفظ ثمّ الدخول بالحساب نفسه ══ */
const s1 = await open({ width: 1440, height: 950 }, 'Abdullah'); const p = s1.page;
await p.evaluate(d => { sessionStorage.setItem('um_draft', JSON.stringify(d)); return umRestoreDraft(); }, draft);
ok('والعودة من المعاينة تُعيد المحرّر كما كان', await p.evaluate(() => document.getElementById('uf-display').value === 'عبد الرحمن عرفة' && document.querySelector('[data-perm="can_view_sector_pr"]').checked && document.querySelector('[data-scope="النقليات"]').checked && UM.temp.can_view_reports));
await p.evaluate(() => umTempRemove('can_view_reports'));
await p.fill('#uf-password', 'Passw0rd!'); await p.click('#uf-save');
await p.waitForSelector('#um-created:not([hidden])');
const post = await p.evaluate(() => window.__posts.find(x => x.action === 'create'));
ok('⚠️ القطاع والدور يصلان الخادم (كان القطاع يسقط صامتاً)', JSON.stringify(post.scope_sectors) === '["النقليات"]' && post.scope_all === false && post.access_role === 'supervisor' && post.department_id === 'DEP-LOG', JSON.stringify(post));
ok('وبيانات الدخول تُعرَض مرّة للتسليم', /a\.arafa/.test(await p.textContent('#um-created')) && await p.isVisible('#um-copycreds'));
ok('والقائمة تقول دوره وقطاعه', /عبد الرحمن عرفة\s*مدير قطاع · النقليات/.test((await p.textContent('#users-list')).replace(/\s+/g, ' ')));
const silent = await p.evaluate(async () => { window.__dropScope = true;
  const r = await createUser({ username: 'b.silent', displayName: 'س', password: 'Passw0rd!', role: 'user', permissions: { can_view_po: true }, scopeSectors: ['النقليات'], scopeAll: false });
  window.__dropScope = false; window.__db.proc_users = window.__db.proc_users.filter(u => u.username !== 'b.silent'); return r; });
ok('وما لم يُحفَظ يُقال للمدير بالاسم', silent.ok === false && /نطاق القطاعات/.test(silent.error), JSON.stringify(silent));

await p.evaluate(() => window.__as('a.arafa')); await p.waitForTimeout(400);
ok('⚠️ مدير النقليات يرى شاشتين فقط', (await sidebar(p)).join() === 'pr,purchase-orders', (await sidebar(p)).join());
const orders = await p.evaluate(() => ({ n: STATE.purchaseOrders.map(o => o.po_number), body: document.getElementById('page-purchase-orders').innerText, home: STATE.page }));
ok('ويهبط على أوامر النقليات وحدها', orders.home === 'purchase-orders' && orders.n.join() === 'P.O-DG26-3301' && !/3302/.test(orders.body));
ok('ولا يُطلَب له ولا يبقى في ذاكرته أصناف ولا أسعار ولا موردون', await p.evaluate(() => !window.__reads.some(t => /^proc_(items|history|suppliers)$/.test(t)) && STATE.items.length + STATE.history.length + STATE.suppliers.length === 0));
const blocked = await p.evaluate(() => Object.keys(SCREEN_PERMS).filter(x => !['purchase-orders', 'pr'].includes(x)).filter(x => { navigate(x); return STATE.page === x; }));
ok('ولا تُفتَح له شاشة أخرى من شاشات النظام كلّها بنداء مباشر', blocked.length === 0, blocked.join());
await p.evaluate(() => { navigate('purchase-orders'); openCmdPalette('مورد'); }); await p.waitForTimeout(200);
ok('والبحث العامّ لا يعرض غير أوامره', !/سرّي|3302/.test(await p.textContent('#cmd-results')));
await p.evaluate(() => closeCmdPalette());

/* ══ ٤) كل فعل في السجلّ: بلا صلاحية مرفوض، وزرّه مخفيّ — في كل الشاشات ══ */
const sweep = await p.evaluate(() => {
  window.__sync = window.syncMyPermissions; window.syncMyPermissions = async () => false;   // الهويّة هنا مُركَّبة في الذاكرة — المزامنة تُعيد تحميل الصفحة بحقّ
  STATE.currentUser.permissions = Object.fromEntries(PERMISSION_DEFS.filter(d => d.screen || d.key === 'can_view_amounts').map(d => [d.key, true])); STATE.currentUser.scopeAll = true; STATE.currentUser.scopeSectors = [];
  const ran = []; const real = {};
  Object.keys(ACTION_PERMS).forEach(f => { if (window[f] && window[f].__guards) { real[f] = window[f]; } });
  const missing = Object.keys(ACTION_PERMS).filter(f => !real[f]);
  const open = Object.keys(real).filter(f => actionAllowed(f));
  return { missing, open, n: Object.keys(real).length, ran };
});
ok(`⚠️ الأفعال الـ${sweep.n} كلّها محروسة، ولا يعمل منها لمن يملك المشاهدة وحدها إلا المساعد`, sweep.missing.length === 0 && sweep.open.every(f => /AI|Agent/.test(f)), JSON.stringify(sweep));
const seen = await p.evaluate(async () => {
  Object.assign(STATE, { items: [{ code: 'A1', name: 'صنف', category: 'ف', unit: 'حبة' }], suppliers: [{ id: 'S1', name: 'مورد' }] }); applyUserRoleToUI(); const bad = [];
  for (const pg of Object.keys(SCREEN_LABELS)) { navigate(pg); if (STATE.page !== pg) continue; await new Promise(r => setTimeout(r, 250));
    document.querySelectorAll(`#page-${pg} [onclick], #page-${pg} [onchange]`).forEach(e => { if (!e.offsetParent) return;
      (((e.getAttribute('onclick') || '') + (e.getAttribute('onchange') || '')).match(/\w+(?=\()/g) || []).forEach(f => { if (f in ACTION_PERMS && !actionAllowed(f)) bad.push(pg + ':' + f); }); }); }
  return bad; });
ok('ولا زرّ ممنوع ظاهر في أي شاشة', seen.length === 0, [...new Set(seen)].join());

/* ══ ٥) المنح والسحب على جلسة مفتوحة ══ */
await p.evaluate(() => { const u = window.__db.proc_users.find(x => x.username === 'a.arafa'); u.permissions = { ...u.permissions, can_view_suppliers: true }; window.syncMyPermissions = window.__sync; return window.__as('a.arafa'); });
ok('منح «دليل الموردين» يفتح شاشته وحدها', (await sidebar(p)).join() === 'suppliers,pr,purchase-orders', (await sidebar(p)).join());
const sync = await p.evaluate(async () => { const u = window.__db.proc_users.find(x => x.username === 'a.arafa'); u.permissions = { ...u.permissions, can_view_suppliers: false }; const changed = await syncMyPermissions(true); return { changed, open: pageAllowed('suppliers') }; });
ok('وسحبه يسري على جلسته المفتوحة بلا خروج', sync.changed && !sync.open, JSON.stringify(sync));

/* ══ ٦) الأدوار: تعديل الدور يغيّر أصحابه ══ */
const a = await open({ width: 1440, height: 950 }, 'Abdullah'); const q = a.page;
await q.evaluate(() => { window.__db.proc_users.push({ username: 'sup1', display_name: 'سالم القحطاني', role: 'user', active: true, scope_sectors: ['الإنشاءات'], access_role: 'supervisor', pr_profile_key: 'maintenance_manager', last_login: new Date().toISOString(), permissions: { ...window.__db.proc_access_roles.find(r => r.key === 'supervisor').permissions, can_export: true } },
  { username: 'noscope', display_name: 'بلا نطاق', role: 'user', active: true, permissions: { can_view_po: true }, last_login: new Date().toISOString() }); });
await nav(q, 'users'); await q.click('[data-umtab="roles"]'); await q.click('#rl-list .um-row:has-text("مدير قطاع")');
await q.click('#rl-perms-grid input[data-perm="can_receive_po"]');
ok('شريط الحفظ يقول ما يُسحَب وعلى كم يسري', /يسري على مستخدم واحد/.test(await q.textContent('#um-diff')) && /يُسحَب:\s*استلام/.test(await q.textContent('#um-diff')), await q.textContent('#um-diff'));
await shot(q, '3-roles');
await q.click('#uf-save'); await q.waitForFunction(() => document.getElementById('um-savebar').hidden);
ok('⚠️ وتعديل الدور يغيّر صاحبه ويبقي استثناءه', await q.evaluate(() => { const u = UM.users.sup1.basePermissions; return u.can_receive_po === false && u.can_export === true; }));
await q.click('#rl-new'); await q.fill('#rl-name', 'محاسب المشتريات'); await q.click('#rl-perms-grid input[data-perm="can_view_reports"]'); await q.click('#uf-save'); await q.waitForFunction(() => UM.roles.length === 6);
ok('ودور جديد من صنعك يظهر بين الأدوار', /محاسب المشتريات/.test(await q.textContent('#rl-list')));

/* ══ ٧) من يملك ماذا · المراجعة · السجل ══ */
await q.click('[data-umtab="matrix"]'); await q.waitForSelector('.mx.grid'); await shot(q, '4-matrix');
ok('وعناوينها لا تتداخل ولا تُقصّ على الجهاز', await q.evaluate(() => { const w = document.querySelector('.mx-wrap'); return w.scrollWidth <= w.clientWidth + 1 && [...w.querySelectorAll('th')].every(t => t.scrollWidth <= t.clientWidth + 1); }));
ok('الخريطة بكل المستخدمين النشطين', (await q.locator('.mx.grid tbody tr').count()) === 4);
await q.selectOption('#mx-perm', 'can_export');
ok('ومن يملك صلاحية بعينها ومن أين جاءته', /سالم القحطاني[\s\S]*خاصة به/.test(await q.textContent('#mx-body')));
await q.click('[data-umtab="review"]'); await shot(q, '5-review');
ok('والمراجعة تسمّي من لا قطاع له', /بلا نطاق: بلا قطاع/.test(await q.textContent('#rv-body')));
await q.click('[data-umtab="log"]'); await q.waitForSelector('#lg-body .um-hist'); await shot(q, '6-log');
ok('والسجل يقول من مَنح ماذا', /محمود العامودي[\s\S]*مُنح: تصدير/.test(await q.textContent('#lg-body')));

/* ══ ٨) التعديل: ما سيتغيّر قبل الحفظ، وصفر انحدار ══ */
await q.click('[data-umtab="users"]'); await q.click('#users-list .um-row:has-text("محمود العامودي")');
await q.waitForFunction(() => document.getElementById('uf-title').textContent === 'محمود العامودي');
ok('نموذج موظّف المشتريات كما هو: كل القطاعات وصلاحياته', await q.evaluate(() => document.getElementById('uf-scope-all').checked && document.querySelector('#uf-perms-grid [data-perm="can_edit_po"]').checked && !document.querySelector('#uf-perms-grid [data-perm="can_approve_po"]').checked && document.getElementById('um-savebar').hidden));
ok('ولمن لا دور له يُقترَح الأقرب', /الأقرب «موظّف مشتريات»/.test(await q.textContent('#uf-preset-hint')), await q.textContent('#uf-preset-hint'));
await q.evaluate(() => window.scrollTo(0, 0)); await shot(q, '7-edit');
await q.click('#uf-perms-grid input[data-perm="can_view_amounts"]');
ok('وشريط الحفظ يسمّي ما سيُسحَب', /يُسحَب:[\s\S]*المبالغ/.test(await q.textContent('#um-diff')));
await shot(q, '8-diff');
await q.click('#uf-save'); await q.waitForFunction(() => document.getElementById('um-savebar').hidden);
const after = await q.evaluate(async () => { await window.__as('Mahmoud'); return { money: fmtPrice(10), edit: hasPermission('can_edit_po') }; });
ok('⚠️ وسحب المبالغ يسري ولو كان له تجاوز قديم', after.money === '—' && !after.edit, JSON.stringify(after));
const b = await open({ width: 1280, height: 950 }, 'Mahmoud');
ok('موظّف المشتريات يرى كل شاشاته وكل القطاعات', await b.page.evaluate(() => Object.keys(SCREEN_LABELS).filter(x => x !== 'users').every(x => pageAllowed(x)) && STATE.purchaseOrders.length >= 2));
await b.page.evaluate(() => { window.__db.proc_users.push({ username: 'empty', display_name: 'فارغ', role: 'user', active: true, permissions: {} }); return window.__as('empty'); });
ok('وحساب بلا شاشات يُقال له ذلك', await b.page.evaluate(() => getComputedStyle(document.getElementById('page-noaccess')).display !== 'none' && STATE.purchaseOrders.length === 0));

/* ══ ٩) الجوال ══ */
const m = await open({ width: 393, height: 852 }, 'Abdullah');
const over = () => m.page.evaluate(() => { document.documentElement.style.overflowX = 'visible'; const w = document.documentElement; return w.scrollWidth - w.clientWidth; });
await m.page.evaluate(() => navigate('users')); await m.page.waitForSelector('#users-list .um-row'); const o1 = await over(); await shot(m.page, '9-mobile-list');
await m.page.click('#users-list .um-row:has-text("محمود")'); await m.page.waitForSelector('#um-editor:not([hidden])'); const o2 = await over(); await shot(m.page, '10-mobile-edit');
ok('الشاشة على الجوال بلا انزلاق أفقيّ: القائمة ثمّ المحرّر', o1 <= 0 && o2 <= 0 && !(await m.page.isVisible('.um-list')), `${o1}/${o2}`);

ok('صفر خطأ صفحة وصفر انتهاك CSP', errors.length === 0 && csp.length === 0, [...errors, ...csp].slice(0, 3).join(' | '));
await browser.close();
console.log(`\nصلاحيات مؤثِّرة: ${passed}/${passed + failed}`);
process.exit(failed ? 1 : 0);
