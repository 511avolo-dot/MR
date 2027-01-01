/* فحص متصفّح تحت **CSP الإنتاج** لملف المورد (2026-12-12): الأقسام الثلاثة بتبويبات
 * (لا يظهر إلا قسم واحد) · أزرار التواصل المباشر · «غير مُدخَل» للفارغ وزرّ «إكمال»
 * محكوم بالصلاحية · بحث الأسعار · حالة «لم يسجّل» · ولا «— ر.س» لمن لا يرى المبالغ.
 * النقرات والكتابة حقيقية في العناصر المرسومة.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveChromiumExecutable } from './chromium-path.mjs';
import { blockSupabase, enterApp } from './app-boot.mjs';
const { chromium } = await import('../../node_modules/playwright/index.mjs');

const BASE = process.env.BASE || 'http://127.0.0.1:8812';
const SHOTS = process.env.SUPPROF_SHOTS || path.join(os.tmpdir(), 'aldeyabi-sup-profile');
fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const T = (n, ok, d) => { results.push([n, !!ok, d || '']); };
/* انهيارٌ لاحق (نقرة على تبويب منطوٍ تنتظر حتى المهلة) لا يُخفي التأكيد الذي سبقه وفشل:
   النتائج تُطبع عند الخروج أيّاً كان سببه. */
let printed = false;
function report(){
  if (printed) return 0; printed = true;
  let fail = 0;
  for (const [n, ok, d] of results) { console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : '  — ' + d}`); if (!ok) fail++; }
  console.log(`\n${results.length - fail}/${results.length} — لقطات: ${SHOTS}`);
  return fail;
}
process.on('exit', () => { report(); });
const ep = resolveChromiumExecutable();
const browser = await chromium.launch(ep ? { headless: true, executablePath: ep } : { headless: true });

async function boot(viewport, opts = {}){
  const page = await browser.newPage({ viewport });
  const errs = [], csp = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  await blockSupabase(page);
  await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.openSupplierDetail === 'function');
  await enterApp(page);
  await page.evaluate(({ canManage, seeMoney }) => {
    STATE.currentUser = { username: 'qa', displayName: 'مدير', role: 'admin', permissions: {} };
    const real = window.hasPermission;
    window.hasPermission = (k) => k === 'can_manage_suppliers' ? canManage : k === 'can_view_amounts' ? seeMoney : real(k);
    STATE.suppliers = [
      { id:'S1', name:'شركة النخبة', city:'الرياض', specialty:'سباكة', mobile:'0501111111', phone:'0114066999',
        commercial_reg:'1010101010', tax_id:'310000000000003', email:'n@x.sa', iban:'SA0380000000608010167519', notes:'رقم الطلب: DG-AB12CD' },
      { id:'S2', name:'مؤسسة الصمت', city:'جدة', specialty:'', mobile:'—', email:'—' },
    ];
    STATE.history = [
      ...Array.from({ length: 6 }, (_, i) => ({ num: i + 1, code: 'C' + i, name: 'مفتاح كهرباء ' + i, supplier: 'شركة النخبة', price: 12.5, date: '2026-0' + (i + 1) + '-10', reference: 'Q-' + i })),
      ...Array.from({ length: 4 }, (_, i) => ({ num: 50 + i, code: 'P' + i, name: 'ماسورة ' + i, supplier: 'شركة النخبة', price: 7, date: '2026-09-1' + i })),
    ];
  }, { canManage: opts.canManage !== false, seeMoney: opts.seeMoney !== false });
  return { page, errs, csp };
}
/* الظهور يُقاس **بالرسم** لا بسمة hidden: قاعدة display على الصنف تغلب السمة فتبقى
   القسم مرسوماً وهي «مخفيّة» — وهذا بعينه العيب الذي يحرسه هذا الفحص. */
const vis = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) return false;
  const r = e.getBoundingClientRect(); return r.height > 0 && r.width > 0 && getComputedStyle(e).display !== 'none'; }, sel);

/* ── سطح المكتب: مورد ببيانات كاملة ── */
{
  const { page, errs, csp } = await boot({ width: 1280, height: 600 });   // ارتفاع يفيض به الجسم: الانطواء لا يقع إلا عند الفيض
  await page.evaluate(() => openSupplierDetail('شركة النخبة'));
  await page.waitForSelector('#modal-supplier.active');
  const tabsH = await page.evaluate(() => document.querySelector('.sd-tabs').getBoundingClientRect().height);
  T('شريط التبويبات مرسوم بارتفاعه (لا ينطوي إلى خطّ)', tabsH >= 36, String(tabsH));
  T('يُفتح على «البيانات» وحده', await vis(page, '#sd-pane-overview') && !(await vis(page, '#sd-pane-prices')) && !(await vis(page, '#sd-pane-reg')));
  T('أزرار التواصل: اتصال + واتساب + بريد', await page.evaluate(() => {
    const h = [...document.querySelectorAll('#sd-actions a')].map(a => a.getAttribute('href'));
    return h.includes('tel:0501111111') && h.includes('https://wa.me/966501111111') && h.includes('mailto:n@x.sa'); }));
  T('الآيبان مجمَّع للقراءة', (await page.textContent('#sd-iban')).includes('SA03 8000 0000 6080 1016 7519'));
  T('رقم الطلب يظهر تحت الاسم', /DG-AB12CD/.test(await page.textContent('#sd-specialty')));
  T('«أول تعامل» و«آخر نشاط» من السجل', /2026-01-10/.test(await page.textContent('#sd-first')) && /2026-09-13/.test(await page.textContent('#sd-last')));
  T('الفارغ يُعلَن «غير مُدخَل»', (await page.textContent('#sd-bank-name')).trim() === 'غير مُدخَل');
  T('مجموعة البنك ناقصة ⇒ زرّ «إكمال» لمن يملك إدارة الموردين', await vis(page, '#sd-fix-bank .sd-fix-btn') && !(await vis(page, '#sd-fix-identity .sd-fix-btn')));
  await page.screenshot({ path: path.join(SHOTS, '1-overview.png') });

  await page.click('.sd-tab[data-sdtab="prices"]', { timeout: 4000 });
  T('تبويب الأسعار: يظهر وحده ويعلن حالته', await vis(page, '#sd-pane-prices') && !(await vis(page, '#sd-pane-overview'))
    && await page.getAttribute('.sd-tab[data-sdtab="prices"]', 'aria-selected') === 'true');
  T('عدّاد الأسعار على التبويب', (await page.textContent('#sd-tab-prices-n')).trim() === '10');
  T('الأحدث أولاً', /2026-09-13/.test(await page.textContent('#sd-tbody tr:first-child td:first-child')));
  await page.fill('#sd-price-q', 'ماسوره');
  T('البحث يطبّع الكتابة (ماسوره ⇒ ماسورة) ويُصفّي', await page.locator('#sd-tbody tr').count() === 4 && /4 من 10/.test(await page.textContent('#sd-records')));
  await page.fill('#sd-price-q', 'zzz');
  T('بحث بلا نتيجة يقول ذلك', /لا سجلّ يطابق/.test(await page.textContent('#sd-tbody')));
  await page.fill('#sd-price-q', '');
  T('السعر بعملته لمن يرى المبالغ', /12\.5 ر\.س/.test(await page.textContent('#sd-tbody')));
  await page.screenshot({ path: path.join(SHOTS, '2-prices.png') });

  await page.click('.sd-tab[data-sdtab="reg"]');
  T('تبويب التسجيل: حالة معلنة لا قسم فارغ', await vis(page, '#sd-pane-reg') && /\S/.test(await page.textContent('#sd-reg-extra')));
  T('إعادة الفتح تعود لـ«البيانات» وتمسح البحث', await page.evaluate(() => { document.getElementById('sd-price-q').value = 'x'; openSupplierDetail('شركة النخبة');
    return !document.getElementById('sd-pane-overview').hidden && document.getElementById('sd-pane-prices').hidden && document.getElementById('sd-price-q').value === ''; }));
  T('صفر خطأ صفحة · صفر CSP (سطح المكتب)', !errs.length && !csp.length, errs.concat(csp).join(' | ').slice(0, 200));
  await page.close();
}

/* ── مورد بلا تواصل، ومستخدم بلا صلاحية الإدارة ولا المبالغ ── */
{
  const { page, errs } = await boot({ width: 1280, height: 860 }, { canManage: false, seeMoney: false });
  await page.evaluate(() => openSupplierDetail('مؤسسة الصمت'));
  await page.waitForSelector('#modal-supplier.active');
  T('بلا وسيلة تواصل ⇒ لا أزرار اتصال ميتة', await page.locator('#sd-actions a.sd-act').count() === 0 && /لا وسيلة تواصل/.test(await page.textContent('#sd-actions')));
  T('«—» المخزَّنة تُعرَض «غير مُدخَل»', (await page.textContent('#sd-mobile')).trim() === 'غير مُدخَل');
  T('بلا صلاحية الإدارة ⇒ لا زرّ «إكمال»', await page.locator('.sd-fix-btn').count() === 0);
  await page.evaluate(() => openSupplierDetail('شركة النخبة'));
  await page.click('.sd-tab[data-sdtab="prices"]', { timeout: 4000 });
  const cell = (await page.textContent('#sd-tbody tr:first-child .mini-price')).trim();
  T('من لا يرى المبالغ: «—» بلا «ر.س»', cell === '—', cell);
  T('صفر خطأ صفحة (بلا صلاحيات)', !errs.length, errs.join(' | ').slice(0, 200));
  await page.close();
}

/* ── الجوال ── */
{
  const { page, errs, csp } = await boot({ width: 393, height: 680 });
  await page.evaluate(() => openSupplierDetail('شركة النخبة'));
  await page.waitForSelector('#modal-supplier.active');
  T('الجوال: شريط التبويبات مرسوم بارتفاعه', await page.evaluate(() => document.querySelector('.sd-tabs').getBoundingClientRect().height >= 36));
  /* ⚠️ يُقرَّب القياس: الزرّ 44px تماماً (min-height)، لكنّ النافذة تُفتح بحركة translateY فيُقرأ ارتفاعه أثناءها
     43.99998px أحياناً — مقارنةٌ حرفيّة بـ44 كانت تُسقط الفحص عشوائيّاً (مُعاد إنتاجه: 2 من 15 تشغيلاً). */
  { const hs = await page.evaluate(() => [...document.querySelectorAll('#sd-actions a')].map(a => Math.round(a.getBoundingClientRect().height)));
    T('الجوال: أهداف التواصل ≥ 44px', hs.length > 0 && hs.every(h => h >= 44), JSON.stringify(hs)); }
  T('الجوال: الحقول عمود واحد', await page.evaluate(() => getComputedStyle(document.querySelector('.sd-fields')).gridTemplateColumns.split(' ').length === 1));
  await page.click('.sd-tab[data-sdtab="prices"]', { timeout: 4000 });
  T('الجوال: التبويب يعمل باللمس', await vis(page, '#sd-pane-prices') && !(await vis(page, '#sd-pane-overview')));
  T('الجوال: لا انزلاق أفقيّ', await page.evaluate(() => { document.documentElement.style.overflowX = 'visible';
    const o = document.documentElement.scrollWidth <= document.documentElement.clientWidth; document.documentElement.style.overflowX = ''; return o; }));
  await page.screenshot({ path: path.join(SHOTS, '3-mobile.png') });
  T('صفر خطأ صفحة · صفر CSP (الجوال)', !errs.length && !csp.length, errs.concat(csp).join(' | ').slice(0, 200));
  await page.close();
}

/* ── أرقام مشتركة بين موردين: الرابط في الدليل ونافذته ── */
{
  const { page, errs, csp } = await boot({ width: 1280, height: 860 });
  await page.evaluate(() => {
    STATE.suppliers.push({ id: 'S3', name: 'الراشد للإطارات', commercial_reg: '1010-101-010', mobile: '0503333333' });
    navigate('suppliers');
  });
  await page.waitForSelector('#sup-count a', { state: 'attached' });
  const link = page.locator('#sup-count a', { hasText: 'أرقام سجلّ/ضريبيّ مشتركة' });
  T('الدليل: رابط «أرقام مشتركة» بعددها', await link.count() === 1 && /: 1$/.test((await link.textContent()).trim()));
  await link.click();
  await page.waitForSelector('#modal-sup-idc');
  const rows = await page.locator('#modal-sup-idc .idc-row').count();
  T('النافذة تسرد الموردَين اللذين يحملان السجلّ نفسه', rows === 2 && /1010101010/.test(await page.textContent('#modal-sup-idc .idc-head')));
  T('ويُميَّز المسجّل عبر البوابة (رقمه من وثيقة رسمية)', await page.locator('#modal-sup-idc .sup-portal').count() === 1);
  await page.locator('#modal-sup-idc .idc-row', { hasText: 'الراشد' }).locator('button').click();
  await page.waitForSelector('#modal-supplier.active');
  T('«فتح الملف» يغلق النافذة ويفتح ملف المورد', (await page.textContent('#sd-name')).trim() === 'الراشد للإطارات' && await page.locator('#modal-sup-idc').count() === 0);
  T('صفر خطأ صفحة · صفر CSP (الأرقام المشتركة)', !errs.length && !csp.length, errs.concat(csp).join(' | ').slice(0, 200));
  await page.close();
}

await browser.close();
process.exit(report() ? 1 : 0);
