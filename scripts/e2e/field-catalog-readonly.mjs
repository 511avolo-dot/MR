/* تصفّح الكتالوج والسجل السعري لموظف الميدان — قراءة فقط، تحت CSP الإنتاج.
   ⚠️ يقرأ ما يُرسَم فعلاً (أزرار مرئيّة بصندوقها) لا وجود الدوال: علّة هذه الدفعة
   كانت أزرار كتابة ظاهرة بلا بوّابة، والفعل محروس فيرفض بعد النقر.

     node scripts/csp-preview-server.mjs &
     node scripts/e2e/field-catalog-readonly.mjs                               */
import { resolveChromiumExecutable } from './chromium-path.mjs';
const { chromium } = await import('../../node_modules/playwright/index.mjs');
import { blockSupabase, enterApp } from './app-boot.mjs';

const ORIGIN = 'http://127.0.0.1:8812';
const checks = [];
const ok = (n, p, d) => checks.push({ n, p: !!p, d });

const ep = resolveChromiumExecutable();
const browser = await chromium.launch(ep ? { headless: true, executablePath: ep } : { headless: true });

const FIELD = { can_receive_po:true, can_create_pr:true, can_upload_docs:true, can_comment:true, can_print_followup:true };
const USERS = {
  both:   { username:'m.elsobky', display_name:'م.محمد السبكي', role:'user', scopeSectors:['الصيانة والتشغيل'],
            permissions:{ ...FIELD, can_view_amounts:true, can_view_catalog:true } },
  nokey:  { username:'mostafa.kishk', display_name:'مصطفى كشك', role:'user', scopeSectors:['الصيانة والتشغيل'],
            permissions:{ ...FIELD, can_view_amounts:true } },
  pricing:{ username:'m.elsobky', display_name:'م.محمد السبكي', role:'user', scopeSectors:['الصيانة والتشغيل'],
            permissions:{ ...FIELD, can_view_amounts:true, can_view_catalog:true, can_use_pricing:true } },
  office: { username:'abdullah', display_name:'عبدالله', role:'admin', permissions:{} },
};

async function session(user, viewport = { width: 1440, height: 950 }) {
  const ctx = await browser.newContext({ viewport, locale: 'ar-SA' });
  const page = await ctx.newPage();
  const errors = [], csp = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  await blockSupabase(ctx);
  await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.itemsVisibleList === 'function', { timeout: 15000 });
  await enterApp(page);
  const seed = () => page.evaluate((u) => {
    STATE.currentUser = JSON.parse(JSON.stringify(u));
    try { hideLoginScreen(); } catch (e) {}
    try { hydSettle('ready'); } catch (e) {}
    CLOUD.enabled = false; CLOUD.client = null;
    STATE.items = [{ code:'A-1', name:'عربة قمامة', category:'أدوات', unit:'قطعة', last_price:50, avg_price:60,
                     min_price:40, max_price:80, offers:3, last_date:'2026-12-01', last_supplier:'مورد أ', _user:true }];
    // سجلّات السحابة تحمل _user:true — وهي ما أظهر أزرار التعديل والحذف لكل صفّ
    STATE.history = [
      { num:1, code:'A-1', name:'عربة قمامة', category:'أدوات', price:50, unit:'قطعة', supplier:'مورد أ', date:'2026-12-01', reference:'PO:1#1', _user:true, _cloud:true },
      { num:2, code:'A-1', name:'عربة قمامة', category:'أدوات', price:40, unit:'قطعة', supplier:'مورد ب', date:'2026-11-01', reference:'PO:2#1', _user:true, _cloud:true },
      { num:3, code:'NEW', name:'صنف منفصل', category:'أدوات', price:5, unit:'قطعة', supplier:'مورد أ', date:'2026-12-01', reference:'x', _user:true, _cloud:true }];
    STATE.suppliers = [];
  }, user);
  await seed(); await page.evaluate(() => { try { startApp(); } catch (_) {} }); await seed();
  await page.evaluate(() => { try { applyUserRoleToUI(); } catch (_) {} });
  return { ctx, page, errors, csp };
}
const visibleTexts = (page, root = 'body') => page.evaluate((sel) => {
  const r = document.querySelector(sel); if (!r) return [];
  return [...r.querySelectorAll('button, [data-action]')].filter((b) => {
    const x = b.getBoundingClientRect(), cs = getComputedStyle(b);
    return x.width > 0 && x.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  }).map((b) => ((b.textContent || '').trim().replace(/\s+/g, ' ') || b.title || b.dataset.action || b.id));
}, root);
const WRITE = /إضافة بند جديد|إضافة سعر جديد|^تعديل$|^حذف$|ربط بصنف|🔗|تصدير Excel|^تحديد$|edit-entry|delete-entry|link-entry/;

// ═══ ① ميدانيّ بالمفتاحين: يتصفّح ويقرأ ولا يكتب ═══
{
  const { ctx, page, errors, csp } = await session(USERS.both);
  const nav = await page.evaluate(() => [...document.querySelectorAll('.nav-item')].filter((n) => n.offsetParent).map((n) => n.dataset.page));
  ok('① الشريط الجانبيّ يُظهر الأصناف والسجل التاريخيّ', nav.includes('items') && nav.includes('history'), nav.join(','));
  ok('① ولا يُظهر الإدخال ولا التسعير ولا الموردين', !nav.some((p) => ['entry','pricing','suppliers','dashboard','reports'].includes(p)), nav.join(','));

  await page.evaluate(() => navigate('items')); await page.waitForSelector('#items-tbody tr', { timeout: 8000 });
  ok('① يفتح شاشة الأصناف', (await page.evaluate(() => STATE.page)) === 'items');
  ok('① يرى الأسعار في الجدول', /50/.test(await page.locator('#items-tbody').innerText()));
  const it = (await visibleTexts(page, '#page-items')).filter((t) => WRITE.test(t));
  ok('① لا زرّ كتابة في شاشة الأصناف', it.length === 0, it.join(' | '));
  ok('① الطباعة باقية', (await visibleTexts(page, '#page-items')).some((t) => /طباعة/.test(t)));

  await page.evaluate(() => openItemDetail('A-1')); await page.waitForTimeout(400);
  const md = (await visibleTexts(page, '.modal-overlay.active')).filter((t) => WRITE.test(t));
  ok('① بطاقة الصنف تعرض سجلّه بلا «إضافة سعر» ولا «تعديل»', md.length === 0, md.join(' | '));
  ok('① بطاقة الصنف تعرض أسعاره', /50/.test(await page.locator('#md-history-tbody').innerText()));
  await page.evaluate(() => document.querySelectorAll('.modal-overlay.active').forEach((m) => m.classList.remove('active')));

  await page.evaluate(() => navigate('history')); await page.waitForSelector('#hist-tbody tr', { timeout: 8000 });
  ok('① يفتح السجل التاريخيّ', (await page.evaluate(() => STATE.page)) === 'history');
  const hs = (await visibleTexts(page, '#page-history')).filter((t) => WRITE.test(t));
  ok('① لا تعديل ولا حذف ولا ربط على صفوف السجل', hs.length === 0, hs.join(' | '));
  ok('① سطر «يحتاج مراجعة» لا يظهر لمن لا يملك إصلاحه',
     await page.evaluate(() => { const b = document.getElementById('hist-flag-note'); return !b || b.style.display === 'none'; }));
  ok('① مقارنة الأسعار (قراءة) باقية', await page.locator('#hist-tbody .cmp-cb').count() === 3);
  // دليل الموردين خارج المنح: اسم المورد نصٌّ لا رابط، ولا تُفتح بطاقته (كانت تعرض «تعديل» و«حذف»)
  ok('① اسم المورد في السجل نصٌّ لا رابط', await page.locator('#hist-tbody [data-action="open-supplier"]').count() === 0
     && /مورد أ/.test(await page.locator('#hist-tbody').innerText()));
  const supOpen = await page.evaluate(() => { try { openSupplierDetail('مورد أ'); } catch (_) {}
    return !!document.querySelector('#modal-supplier.active'); });
  ok('① بطاقة المورد لا تُفتح لموظّف الميدان', supOpen === false);

  // الدوالّ نفسها محروسة: النداء المباشر لا يفتح نافذة كتابة
  const direct = await page.evaluate(() => {
    const before = document.querySelectorAll('.modal-overlay.active').length;
    try { openEditEntry(1); } catch (_) {}
    try { openLinkEntry(3); } catch (_) {}
    return document.querySelectorAll('.modal-overlay.active').length - before;
  });
  ok('① openEditEntry/openLinkEntry محروستان (لا نافذة تفتح)', direct === 0, String(direct));

  for (const p of ['entry', 'pricing', 'suppliers']) {
    await page.evaluate((x) => navigate(x), p);
    ok(`① التنقّل إلى ${p} يُعاد`, (await page.evaluate(() => STATE.page)) !== p);
  }
  ok('① صفر خطأ صفحة', errors.length === 0, errors.join(' | '));
  ok('① صفر انتهاك CSP', csp.length === 0, csp.join(' | '));
  await ctx.close();
}

// ═══ ② ميدانيّ بالمبالغ وبلا مفتاح الكتالوج: الشاشتان مغلقتان كما كانتا ═══
{
  const { ctx, page, errors } = await session(USERS.nokey);
  const nav = await page.evaluate(() => [...document.querySelectorAll('.nav-item')].filter((n) => n.offsetParent).map((n) => n.dataset.page));
  ok('② بلا مفتاح الكتالوج: لا أصناف ولا سجل في الشريط', !nav.includes('items') && !nav.includes('history'), nav.join(','));
  await page.evaluate(() => navigate('items'));
  ok('② والتنقّل إلى الأصناف يُعاد', (await page.evaluate(() => STATE.page)) !== 'items');
  ok('② صفر خطأ صفحة', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// ═══ ③ صفر انحدار لموظّف المكتب: أزرار الكتابة كما هي ═══
{
  const { ctx, page, errors } = await session(USERS.office);
  await page.evaluate(() => navigate('items')); await page.waitForSelector('#items-tbody tr', { timeout: 8000 });
  const it = await visibleTexts(page, '#page-items');
  ok('③ المكتب: «إضافة بند جديد» و«تصدير» ظاهران', it.some((t) => /إضافة بند جديد/.test(t)) && it.some((t) => /تصدير/.test(t)), it.join(' | '));
  await page.evaluate(() => navigate('history')); await page.waitForSelector('#hist-tbody tr', { timeout: 8000 });
  ok('③ المكتب: تعديل وحذف على صفوف السجل', await page.locator('#hist-tbody [data-action="edit-entry"]').count() === 3
     && await page.locator('#hist-tbody [data-action="delete-entry"]').count() === 3);
  ok('③ المكتب: «ربط بصنف» على الصفّ المنفصل', await page.locator('#hist-tbody [data-action="link-entry"]').count() === 1);
  ok('③ المكتب: اسم المورد رابطٌ يفتح بطاقته بتعديل وحذف', await page.locator('#hist-tbody [data-action="open-supplier"]').count() === 3
     && await page.evaluate(() => { openSupplierDetail('مورد أ'); const m = document.querySelector('#modal-supplier.active');
          const vis = (id) => { const e = document.getElementById(id); return !!e && e.getBoundingClientRect().width > 0; };
          const r = !!m && vis('sd-edit') && vis('sd-delete'); try { closeModal('modal-supplier'); } catch (_) {} return r; }));
  ok('③ صفر خطأ صفحة', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// ═══ ⑤ التسعير الذكي بمفتاحه (قرار المالك 2026-12-16): يبني عرض تسعير ويطبعه — بلا استيراد ═══
{
  const { ctx, page, errors, csp } = await session(USERS.pricing);
  const nav = await page.evaluate(() => [...document.querySelectorAll('.nav-item[data-page]')]
    .filter((a) => a.getBoundingClientRect().width > 0).map((a) => a.dataset.page));
  ok('⑤ الشريط: الأصناف + السجل + التسعير الذكي', ['items','history','pricing'].every((p) => nav.includes(p)), nav.join(','));
  ok('⑤ ولا الإدخال ولا الموردين', !nav.some((p) => ['entry','suppliers','reference','ai'].includes(p)), nav.join(','));
  await page.evaluate(() => navigate('pricing')); await page.waitForTimeout(400);
  ok('⑤ تُفتح شاشة التسعير الذكي', (await page.evaluate(() => STATE.page)) === 'pricing');
  // متسامح: إن لم تُفتح الشاشة يسقط فحص الإضافة باسمه بدل استثناءٍ خامّ
  try {
    await page.fill('#sp-search', 'عربة', { timeout: 3000 }); await page.waitForTimeout(450);
    await page.locator('#sp-results [data-sp-add]').first().click({ timeout: 3000 }); await page.waitForTimeout(200);
  } catch (_) {}
  ok('⑤ البحث والإضافة إلى عرض التسعير يعملان', (await page.locator('#sp-count').innerText()).trim() === '1');
  ok('⑤ السعر ظاهر في العرض', /50/.test(await page.locator('#sp-selected-list').innerText()));
  const pt = await visibleTexts(page, '#page-pricing');
  ok('⑤ الطباعة والتصدير (مزايا التسعير) ظاهرتان', pt.some((t) => /طباعة عرض التسعير/.test(t)) && pt.some((t) => /تصدير/.test(t)), pt.join(' | '));
  await page.evaluate(() => navigate('entry')); await page.waitForTimeout(300);
  ok('⑤ الإدخال/الاستيراد يُعاد', (await page.evaluate(() => STATE.page)) !== 'entry');
  ok('⑤ صفر خطأ صفحة', errors.length === 0, errors.join(' | '));
  ok('⑤ صفر انتهاك CSP', csp.length === 0, csp.join(' | '));
  await ctx.close();
}

// ═══ ④ الجوال 393px: لا انزلاق أفقيّ على الشاشتين ═══
{
  const { ctx, page, errors } = await session(USERS.both, { width: 393, height: 852 });
  for (const p of ['items', 'history']) {
    await page.evaluate((x) => navigate(x), p); await page.waitForTimeout(400);
    const over = await page.evaluate(() => { document.documentElement.style.overflowX = 'visible';
      const d = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      document.documentElement.style.overflowX = ''; return d; });
    ok(`④ ${p} على 393px بلا انزلاق`, over <= 1, String(over));
    if (p === 'items') {
      // ⚠️ عمود التحديد المخفيّ (عرضه صفر) كان مرساة المحاذاة فيفتح الجدول على **نهايته** بلا اسم ولا سعر
      const vis = await page.evaluate(() => { const vw = innerWidth;
        return [...document.querySelectorAll('#page-items thead th')].filter((th) => { const r = th.getBoundingClientRect();
          return r.width > 0 && r.right > 0 && r.left < vw; }).map((th) => th.textContent.trim()); });
      ok('④ جدول الأصناف على الجوال يفتح على الكود والاسم', vis.some((t) => /الكود/.test(t)) && vis.some((t) => /الاسم/.test(t)), vis.join(','));
    }
  }
  ok('④ صفر خطأ صفحة', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

await browser.close();
let fail = 0;
for (const c of checks) { console.log(`${c.p ? '✓' : '✗'} ${c.n}${!c.p && c.d ? '  — ' + c.d : ''}`); if (!c.p) fail++; }
console.log(`\n${checks.length - fail}/${checks.length}`);
process.exit(fail ? 1 : 0);
