/* ══════════════════════════════════════════════════════════════════════
   صلاحيات الميدان + الرابط العميق — معاينة على DOM حقيقيّ تحت CSP الإنتاج
   ----------------------------------------------------------------------
   بلاغا المالك (2026-09-13):
     ① «لا يوجد إدارة صلاحيات لموظفي الصيانة والتشغيل — لا صلاحيات تُعطى أو تُسحب»
     ② «بريد الإشعار يفتح بوابة الطلبات (النظام الآخر) ولا يفتح الطلب مباشرة»

   ⚠️ الفحص النصّيّ هو ما مرّت عليه عيوبٌ سابقة (قاعدة CSS على صنف غير موجود ·
   مدخل مخفيّ بـ`!important` لا يغلبه `style.display`). فهنا نُشغّل الصفحة فعلاً.

     node scripts/csp-preview-server.mjs &
     node scripts/e2e/field-permissions.mjs
   ══════════════════════════════════════════════════════════════════════ */
import { chromium } from 'playwright';
import { resolveChromiumExecutable } from './chromium-path.mjs';
import { blockSupabase, enterApp } from './app-boot.mjs';

const ORIGIN = 'http://127.0.0.1:8812';
const checks = [];
const ok = (n, p, d) => checks.push({ n, p, d });

const browser = await chromium.launch({ executablePath: resolveChromiumExecutable() });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 950 }, locale: 'ar-SA' });
const page = await ctx.newPage();
const errors = [], csp = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });

/* ── مُهيّئ: يُسجّل الدخول بصلاحيات مُعطاة ويُجهّز سحابة مُقلَّدة ── */
async function asUser(perms, sectors) {
  await page.evaluate(({ perms, sectors }) => {
    STATE.currentUser = { username:'saleh', display_name:'صالح', role:'user',
      permissions: Object.assign({ can_view_po:true, can_view_pr:true }, perms), scopeSectors: sectors, scopeAll: !sectors.length };
    try { hideLoginScreen(); } catch (e) {}
    try { hydSettle('ready'); } catch (e) {}
    CLOUD.enabled = true; CLOUD.dataLoaded = true;
    CLOUD.client = { auth:{ getSession: async () => ({ data:{ session:null } }) },
      from: () => ({ select: () => ({ order: async () => ({ data:[], error:null }) }) }),
      rpc: async () => ({ data:null, error:null }),
      channel: () => ({ on(){ return this; }, subscribe(){ return this; } }) };
    window.__prLoaded = true; try { __prLoaded = true; } catch (e) {}
    STATE.purchaseRequests = []; STATE.departments = []; STATE.prTemplates = [];
    try { applyUserRoleToUI(); } catch (e) {}
  }, { perms, sectors });
}

const FIELD_ALL = { can_create_pr:true, can_upload_docs:true, can_comment:true,
                    can_print_followup:true, can_receive_po:true, can_view_amounts:false };

/* ══════════ ١) الموظّف الممنوح كل قدرات الميدان ══════════ */
await blockSupabase(ctx);   // انظر app-boot.mjs — لا فحص يلمس الإنتاج
await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof window.renderPRPortal === 'function', { timeout: 15000 });
await enterApp(page);   // إقلاع حتميّ — انظر app-boot.mjs
await asUser(FIELD_ALL, ['الصيانة والتشغيل']);
await page.evaluate(() => { navigate('pr'); prGoView('list'); });
await page.waitForTimeout(400);

// زرّ «طلب جديد» صار زرّاً حقيقيّاً واضحاً (بدل أيقونة رمزيّة) ضمن تحسين
// الواجهة — يُكتشَف بفعله (prGoView('create')) لا بصنف أيقونة قديم.
const createAccess = () => page.evaluate(() => ({
  newButton: [...document.querySelectorAll('.pr-work-top-actions button, .pr-work-headbuttons button')]
    .some((button) => /prGoView\('create'\)/.test(button.getAttribute('onclick') || '')
                   && /طلب جديد/.test(button.textContent || '')),
  view: STATE.prView,
}));
let access = await createAccess();
await page.evaluate(() => prGoView('templates'));
await page.waitForTimeout(300);
access.templates = await page.evaluate(() => STATE.prView === 'templates' && !!document.querySelector('.pr-workspace'));
ok('الممنوح يرى إنشاء الطلب ويستطيع فتح القوالب',
  access.newButton && access.templates, JSON.stringify(access));

ok('وزرّ تقرير المتابعة ظاهر له',
  await page.evaluate(() => {
    const b = document.getElementById('po-followup-btn');
    return !!b && getComputedStyle(b).display !== 'none';
  }));

/* ══════════ ٢) المسحوبة منه القدرات — «متابعة فقط» ══════════ */
await asUser({ can_receive_po:true, can_view_amounts:false }, ['الصيانة والتشغيل']);
await page.evaluate(() => { STATE.prView='list'; renderPRPortal(); });
await page.waitForTimeout(400);
access = await createAccess();
await page.evaluate(() => prGoView('templates'));
await page.waitForTimeout(300);
access.templatesBlocked = await page.evaluate(() => STATE.prView === 'list');
ok('والمسحوبة منه لا يرى إنشاء الطلب ولا يستطيع فتح القوالب',
  !access.newButton && access.templatesBlocked, JSON.stringify(access));
ok('ولا تفتح له شاشة النموذج ولو بقيت الحالة قديمة',
  await page.evaluate(() => !document.getElementById('pr-title')));
ok('وزرّ تقرير المتابعة يختفي عنه (بوّابة الزرّ = بوّابة الفعل)',
  await page.evaluate(() => {
    const b = document.getElementById('po-followup-btn');
    return !b || getComputedStyle(b).display === 'none';
  }));

/* صندوق الردّ: يقرأ الحوار ولا يكتب */
const thread = await page.evaluate(() => {
  const pr = { id:'PR-9', requester:'saleh', messages:[
    {id:1, kind:'question', body:'هل الكمية 10 أم 100؟', author:'proc1',
     author_name:'أحمد', created_at:'2026-09-01T08:00:00Z'}]};
  return { off: prThreadHTML(pr) };
});
ok('ويقرأ حوار الاستفهام بلا مربّع كتابة',
  thread.off.includes('هل الكمية 10 أم 100؟')
  && !thread.off.includes('pr-msg-input') && !thread.off.includes('prPostMessage'));

/* ══════════ ٣) قوالب الأدوار في نافذة المستخدم ══════════ */
await asUser({ can_manage_users:true }, []);
const preset = await page.evaluate(async () => {
  UM.roles = ROLE_PRESETS.filter(r => r.key !== 'none'); await openUserForm('add');
  const btns = [...document.querySelectorAll('#uf-presets [data-uf-preset]')]
    .map(b => b.dataset.ufPreset);
  applyUserFormPreset('field');
  const on = [...document.querySelectorAll('#uf-perms-grid [data-perm]')]
    .filter(cb => cb.checked).map(cb => cb.dataset.perm).sort();
  applyUserFormPreset('viewer');
  const none = [...document.querySelectorAll('#uf-perms-grid [data-perm]')]
    .filter(cb => cb.checked).length;
  const hint = (document.getElementById('uf-preset-hint')||{}).textContent || '';
  return { btns, on, none, hint };
});
ok('أزرار القوالب في نافذة المستخدم',
  preset.btns.join(',') === 'field,supervisor,viewer,buyer,buyer_manager,none', preset.btns.join(','));
ok('و«موظّف ميدانيّ» يضبط شاشتيه وأفعاله الستة ويُصفّر المبالغ ومفاتيح المكتب',
  preset.on.join(',') === ['can_comment','can_create_pr','can_print','can_print_followup',
                           'can_receive_po','can_upload_docs','can_view_po','can_view_pr'].sort().join(','),
  preset.on.join(','));
ok('و«متابعة فقط» شاشتان بلا أي فعل', preset.none === 2, String(preset.none));
ok('ويُفصِح للمدير بما طُبِّق', /كدوره تماماً/.test(preset.hint), preset.hint.slice(0,60));

/* شبكة الصلاحيات تسِم القدرات الميدانية */
ok('والشبكة شاشةٌ شاشة، وأفعال كل شاشة بجانبها',
  await page.evaluate(() => {
    const g = document.getElementById('uf-perms-grid');
    return !!g && g.querySelectorAll('.um-g').length === PERM_GROUPS.length
      && !!g.querySelector('.um-g[data-group="po"] [data-perm="can_receive_po"]')
      && !!g.querySelector('[data-perm="can_upload_docs"]')
      && !!g.querySelector('[data-perm="can_print_followup"]');
  }));

/* ══════════ ٤) الرابط العميق من البريد ══════════ */
{
  const p2 = await ctx.newPage();
  const errs2 = [], csp2 = [];
  p2.on('pageerror', (e) => errs2.push(String(e)));
  p2.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp2.push(m.text()); });
  await p2.goto(`${ORIGIN}/index.html?pr=PR-DG2026-0007`, { waitUntil: 'domcontentloaded' });
  await p2.waitForFunction(() => typeof window.openDeepLink === 'function', { timeout: 15000 });
  const deep = await p2.evaluate(() => {
    STATE.currentUser = { username:'saleh', display_name:'صالح', role:'user',
      permissions:{ can_view_po:true, can_view_pr:true, can_create_pr:true, can_upload_docs:true, can_comment:true,
                    can_print_followup:true, can_receive_po:true, can_view_amounts:false },
      scopeSectors:['الصيانة والتشغيل'] };
    try { hideLoginScreen(); } catch (e) {}
    try { hydSettle('ready'); } catch (e) {}
    CLOUD.enabled = true; CLOUD.dataLoaded = true;
    const rows = {
      proc_purchase_requests: [{
        id:'PR-DG2026-0007', title:'طلب اختبار الرابط', status:'in_review',
        workflow_state:'maintenance_review', requester:'saleh', requester_name:'صالح',
        department_id:'DEP-MAINT', department:'الصيانة والتشغيل', project:'مشروع اختبار',
        created_at:'2026-09-13T08:00:00Z',
      }],
      proc_pr_items: [], proc_departments: [], proc_pr_messages: [], proc_pr_templates: [],
      proc_pr_approvals: [], proc_pr_attachments: [], proc_pr_audit: [], proc_pr_po_links: [],
      proc_pr_item_allocations: [],
    };
    const query = (table) => ({
      select(){ return this; }, order(){ return this; },
      range(){ return Promise.resolve({ data:rows[table] || [], error:null }); },
    });
    CLOUD.client = { auth:{ getSession: async () => ({ data:{ session:null } }) },
      from: (table) => query(table),
      rpc: async () => ({ data:null, error:null }),
      channel: () => ({ on(){ return this; }, subscribe(){ return this; } }) };
    window.__prLoaded = false; try { __prLoaded = false; } catch (e) {}
    STATE.purchaseRequests = []; STATE.departments = []; STATE.prTemplates = [];
    const before = location.search;
    openDeepLink();
    return { before, afterSearch: location.search };
  });
  await p2.waitForFunction(() => STATE.prTrackId === 'PR-DG2026-0007'
    && (document.querySelector('.pr-work-breadcrumb')?.textContent || '').includes('PR-DG2026-0007'),
    { timeout:5000 });
  const landed = await p2.evaluate(() => ({
    page: STATE.page, view: STATE.prView, id: STATE.prTrackId,
    active: (document.querySelector('.page.active')||{}).id || '',
    detail: (document.querySelector('.pr-work-breadcrumb')?.textContent || '').trim(),
  }));
  ok('الرابط العميق يهبط على شاشة الطلبات لا القائمة العامّة',
    landed.page === 'pr' && landed.active === 'page-pr', JSON.stringify(landed));
  ok('ويفتح متابعة الطلب المقصود بعينه',
    landed.id === 'PR-DG2026-0007' && landed.detail.includes('PR-DG2026-0007'), JSON.stringify(landed));
  ok('ويُنظَّف المعامل من شريط العنوان فلا يُعاد فتحه',
    deep.before.includes('pr=') && deep.afterSearch === '', JSON.stringify(deep));
  ok('صفر خطأ صفحة على مسار الرابط العميق', errs2.length === 0, errs2[0]);
  ok('صفر انتهاك CSP على مسار الرابط العميق', csp2.length === 0, csp2[0]);
  await p2.close();
}

ok('صفر خطأ صفحة', errors.length === 0, errors[0]);
ok('صفر انتهاك CSP', csp.length === 0, csp[0]);

await browser.close();
let bad = 0;
for (const c of checks) { if (!c.p) bad++; console.log(`${c.p ? '✓' : '✗ FAIL'}  ${c.n}${c.d ? '  → ' + c.d : ''}`); }
if (bad) { console.error(`\n❌ ${bad} فحص فشل`); process.exit(1); }
console.log(`\n✅ ${checks.length}/${checks.length} فحصاً نجحت`);
