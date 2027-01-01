/* فحص متصفّح تحت **CSP الإنتاج** لدليل الموردين الجديد (2026-12-12): وضع القائمة،
 * شريط التصفية (مدينة · تعامل · اكتمال · تسجيل)، شرائح المرشّحات النشطة، الفرز من رأس
 * العمود، لوحة المفاتيح، وتصفية الجوال خلف زرّ مع شريط تصنيفات يُمرَّر أفقياً.
 * النقرات والاختيارات حقيقية في العناصر المرسومة.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveChromiumExecutable } from './chromium-path.mjs';
import { blockSupabase, enterApp } from './app-boot.mjs';
const { chromium } = await import('../../node_modules/playwright/index.mjs');

const BASE = process.env.BASE || 'http://127.0.0.1:8812';
const SHOTS = process.env.SUPLIST_SHOTS || path.join(os.tmpdir(), 'aldeyabi-sup-list');
fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const T = (n, ok, d) => { results.push([n, !!ok, d || '']); };
const ep = resolveChromiumExecutable();
const browser = await chromium.launch(ep ? { headless: true, executablePath: ep } : { headless: true });

async function boot(viewport){
  const page = await browser.newPage({ viewport });
  const errs = [], csp = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  await blockSupabase(page);
  await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.renderSuppliers === 'function');
  await enterApp(page);
  await page.evaluate(() => {
    try { localStorage.removeItem('proc_sup_view'); } catch(e) {}
    STATE.currentUser = { username: 'qa', displayName: 'مدير', role: 'admin', permissions: {} };
    window.__opened = [];
    window.openSupplierDetail = (n) => window.__opened.push(n);
    STATE.history = [];
    STATE.suppliers = [
      { id:'S1', name:'شركة النخبة', city:'الرياض', specialty:'سباكة', mobile:'0501111111', commercial_reg:'1010101010', tax_id:'310000000000003', email:'n@x.sa', notes:'رقم الطلب: DG-AB12CD' },
      { id:'S2', name:'مؤسسة النور', city:'الرياض ', specialty:'إضاءة', mobile:'0502222222', commercial_reg:'1010202020', tax_id:'310000000000013' },
      { id:'S3', name:'مصنع البناء', city:'جدة', specialty:'دهانات', phone:'0112223333' },
      { id:'S4', name:'أدوات الخليج', city:'الدمام', specialty:'' },
    ];
    // العروض تُشتقّ من السجل السعريّ عند كل رسم — نبذر سجلاً حقيقياً لا رقماً على البطاقة
    STATE.history = [
      ...Array.from({ length: 12 }, (_, i) => ({ num: i + 1, code: 'C' + i, name: 'صنف ' + i, supplier: 'شركة النخبة', price: 10, date: '2026-10-01' })),
      ...Array.from({ length: 3 }, (_, i) => ({ num: 100 + i, code: 'D' + i, name: 'بند ' + i, supplier: 'مصنع البناء', price: 5, date: '2026-10-02' })),
    ];
    navigate('suppliers');
  });
  await page.waitForSelector('#supplier-grid > *', { state: 'attached' });
  return { page, errs, csp };
}
const names = (page) => page.evaluate(() => [...document.querySelectorAll('#supplier-grid .sup-row .sup-nm')].map(e => e.textContent.trim()));

/* ═══ سطح المكتب ═══ */
{
  const { page, errs, csp } = await boot({ width: 1440, height: 900 });
  T('القائمة هي العرض الافتراضيّ', await page.evaluate(() => document.getElementById('supplier-grid').classList.contains('sup-list-mode')
    && document.querySelector('[data-supview="list"]').getAttribute('aria-pressed') === 'true'));
  T('رأس أعمدة + صفّ لكل مورد', await page.locator('#supplier-grid .sup-head').count() === 1 && (await names(page)).length === 4);
  T('الأكثر عروضاً أوّلاً', (await names(page))[0] === 'شركة النخبة', JSON.stringify(await names(page)));
  T('شارة «البوابة» لمن سجّل عبرها وحده', await page.locator('.sup-row[data-supplier="شركة النخبة"] .sup-portal').count() === 1
    && await page.locator('.sup-row[data-supplier="مؤسسة النور"] .sup-portal').count() === 0);
  const cityOpts = await page.evaluate(() => [...document.querySelectorAll('#sup-city option')].map(o => o.textContent));
  T('خيارات المدينة بعددها (الرياض بكتابتين = 2)', cityOpts.some(t => /الرياض \(2\)/.test(t)), JSON.stringify(cityOpts));
  await page.selectOption('#sup-city', { label: 'الرياض (2)' });
  T('اختيار المدينة يُصفّي', (await names(page)).sort().join() === ['شركة النخبة','مؤسسة النور'].sort().join(), JSON.stringify(await names(page)));
  T('وتبقى بقيّة المدن خيارات (لا تختفي)', await page.locator('#sup-city option').count() === 4);
  await page.selectOption('#sup-activity', 'active');
  T('«له عروض» يُبقي من قدّم عروضاً', (await names(page)).join() === 'شركة النخبة', JSON.stringify(await names(page)));
  const chips = await page.evaluate(() => [...document.querySelectorAll('#sup-active .sup-chip')].map(c => c.textContent.replace('×', '').trim()));
  T('شريحة لكل مرشّح نشِط + «مسح الكل»', chips.length === 2 && /الرياض/.test(chips.join()) && await page.locator('#sup-active .sup-chip-clear').count() === 1, JSON.stringify(chips));
  await page.screenshot({ path: path.join(SHOTS, '1-desktop-filtered.png') });
  await page.click('#sup-active .sup-chip:has-text("له عروض") button');
  T('إزالة شريحة تُزيل مرشّحها وحده', await page.evaluate(() => document.getElementById('sup-activity').value === '' && !!document.getElementById('sup-city').value)
    && (await names(page)).length === 2);
  await page.click('#sup-active .sup-chip-clear').catch(() => {});
  await page.click('#sup-active .sup-chip button').catch(() => {});
  T('بلا مرشّحات تعود القائمة كاملة', (await names(page)).length === 4);
  await page.click('.sup-head .sup-th-sort:has-text("المورّد")');
  T('النقر على رأس «المورّد» يفرز أبجدياً ويعلن اتجاهه', (await names(page))[0] === 'أدوات الخليج'
    && await page.getAttribute('.sup-head .sup-th-sort:has-text("المورّد")', 'aria-sort') === 'ascending', JSON.stringify(await names(page)));
  await page.focus('.sup-row[data-supplier="مصنع البناء"]');
  await page.keyboard.press('Enter');
  T('Enter على الصفّ يفتح ملفّ المورد', (await page.evaluate(() => window.__opened)).includes('مصنع البناء'));
  await page.click('[data-supview="cards"]');
  T('التبديل للبطاقات يعمل ويُحفَظ', await page.locator('#supplier-grid .supplier-card').count() === 4
    && await page.evaluate(() => localStorage.getItem('proc_sup_view')) === 'cards');
  await page.click('[data-supview="list"]');
  T('لا انزلاق أفقيّ', await page.evaluate(() => { document.documentElement.style.overflowX = 'visible';
    const o = document.documentElement.scrollWidth <= document.documentElement.clientWidth; document.documentElement.style.overflowX = ''; return o; }));
  T('صفر خطأ صفحة · صفر CSP (سطح المكتب)', !errs.length && !csp.length, errs.concat(csp).join(' | ').slice(0, 200));
  await page.close();
}

/* ═══ الجوال ═══ */
{
  const { page, errs, csp } = await boot({ width: 393, height: 852 });
  T('الجوال: المرشّحات مطويّة خلف زرّ «تصفية»', await page.isVisible('#sup-filter-toggle') && !(await page.isVisible('#sup-city')));
  T('الجوال: أوّل مورد يظهر في الشاشة الأولى', await page.evaluate(() => document.querySelector('#supplier-grid .sup-row').getBoundingClientRect().top < innerHeight));
  T('الجوال: شريط التصنيفات صفّ واحد يُمرَّر أفقياً', await page.evaluate(() => { const c = document.getElementById('sup-cats');
    const tops = new Set([...c.querySelectorAll('.sup-cat-chip')].map(b => Math.round(b.getBoundingClientRect().top))); return tops.size === 1 && getComputedStyle(c).overflowX === 'auto'; }));
  await page.click('#sup-filter-toggle');
  T('الجوال: الزرّ يفتح المرشّحات ويعلن حالته', await page.isVisible('#sup-city') && await page.getAttribute('#sup-filter-toggle', 'aria-expanded') === 'true');
  await page.selectOption('#sup-reg', 'yes');
  T('الجوال: عدّاد المرشّحات النشطة على الزرّ', (await page.textContent('#sup-filter-n')).trim() === '1');
  T('الجوال: لا انزلاق أفقيّ', await page.evaluate(() => { document.documentElement.style.overflowX = 'visible';
    const o = document.documentElement.scrollWidth <= document.documentElement.clientWidth; document.documentElement.style.overflowX = ''; return o; }));
  await page.screenshot({ path: path.join(SHOTS, '2-mobile.png') });
  T('صفر خطأ صفحة · صفر CSP (الجوال)', !errs.length && !csp.length, errs.concat(csp).join(' | ').slice(0, 200));
  await page.close();
}

await browser.close();
let fail = 0;
for (const [n, ok, d] of results) { console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : '  — ' + d}`); if (!ok) fail++; }
console.log(`\n${results.length - fail}/${results.length} — لقطات: ${SHOTS}`);
process.exit(fail ? 1 : 0);
