/* فحص متصفّح تحت **CSP الإنتاج** لحزمة استيراد الأصناف والأسعار (2026-12-13):
 *   أصناف ملف ERP وأسعار أوامر الشراء وعروض الأسعار تدخل النظام من الإعدادات
 *   بملف JSON مُعدّ مسبقاً — بمعاينة قبل أي كتابة.
 *
 * ⚠️ المحكّ **ما يُرسَم ويُكتَب فعلاً**: الملف يُرفَع عبر حقل الملف الحقيقيّ،
 *    والمعاينة تُقرأ من الـDOM، والنقر على «استيراد» يذهب لعميل مُقلَّد يُسجِّل
 *    كل كتابة — فيُعَدّ ما كُتب، ويُتحقَّق أنّ لا صنف قائماً كُتب فوقه.
 *
 * التشغيل: node scripts/csp-preview-server.mjs &  ثمّ  node scripts/e2e/items-package-import.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveChromiumExecutable } from './chromium-path.mjs';
import { blockSupabase, enterApp } from './app-boot.mjs';
const { chromium } = await import('../../node_modules/playwright/index.mjs');

const BASE = process.env.BASE || 'http://127.0.0.1:8812';
const SHOTS = process.env.PKG_SHOTS || path.join(os.tmpdir(), 'aldeyabi-pkg');
fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const T = (n, ok, d) => { results.push([n, !!ok, d || '']); };

/* حزمة اختبار بشكل الحزمة الحقيقية: صنف قائم بكوده، وصنف قائم باسمه بكود آخر،
   وجديدان، وأسعار بينها مكرّر لسعرٍ في السجل. */
const PKG = { kind:'items-prices-package', version:1, tag:'ERP-TEST', items:[
    { code:'TST-EXIST', name:'اسم بديل لا يُكتب', category:'منظفات', unit:'حبة' },
    { code:'TST-NEWNAME', name:'صابون اختبار القائم 3 لتر', category:'منظفات', unit:'حبة' },
    { code:'TST-N1', name:'ملمع زجاج اختبار', category:'مواد التنظيف الكيماوية', unit:'علبة', notes:'الاسم بالإنجليزية: Glass Cleaner' },
    { code:'TST-N2', name:'قفازات نتريل اختبار', category:'مستهلكات', unit:'كرتون' } ],
  history:[
    { code:'TST-EXIST', name:'صابون', price:20, unit:'حبة', supplier:'مورد الاختبار', date:'2026-05-01', reference:'PO:P.O-T#0' },
    { code:'TST-NEWNAME', name:'صابون', price:21, unit:'حبة', supplier:'مورد الاختبار', date:'2026-06-01', reference:'QUOTE:T#1' },
    { code:'TST-N1', name:'ملمع', price:12.5, unit:'علبة', supplier:'مورد ب', date:'2026-06-02', reference:'PO:P.O-T2#0' },
    { code:'TST-N2', name:'قفازات', price:95, unit:'كرتون', supplier:'مورد ب', date:'2026-06-03', reference:'PO:P.O-T2#1' },
    { code:'TST-GHOST', name:'?', price:5, unit:'حبة', supplier:'مورد ب', date:'2026-06-03' } ],
  renames:[ { code:'TST-EXIST', old:'صابون الاختبار الأصلي', name:'صابون الاختبار المصحَّح 3 لتر' },
            { code:'TST-OLDCODE', old:'اسم لم يعد هو الحاليّ', name:'لا يُطبَّق' } ] };
const pkgFile = path.join(SHOTS, 'pkg.json');
fs.writeFileSync(pkgFile, JSON.stringify(PKG));

const ep = resolveChromiumExecutable();
const browser = await chromium.launch(ep ? { headless: true, executablePath: ep } : { headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const pageErrors = [], csp = [];
page.on('pageerror', e => pageErrors.push(String(e)));
page.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });

await blockSupabase(page);
await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof window.pkgOpenFile === 'function' && typeof window.pkgRun === 'function');
await enterApp(page);
// الربط يقع في startApp — بلا تشغيله يمرّ أخضرَ حتى لو سقط مستمع حقل الملف
await page.evaluate(() => { if (typeof startApp === 'function' && !__APP_STARTED) startApp(); });

await page.evaluate(() => {
  STATE.items.unshift({ code:'TST-EXIST', name:'صابون الاختبار الأصلي', category:'منظفات', unit:'حبة' },
                      { code:'TST-OLDCODE', name:'صابون اختبار القائم 3 لتر', category:'منظفات', unit:'حبة' });
  STATE.history.unshift({ num:999001, code:'TST-EXIST', name:'صابون', price:20, unit:'حبة', supplier:'مورد الاختبار', date:'2026-05-01', reference:'PO:P.O-T#0' });
  window.__writes = []; window.__refreshed = 0;
  const tbl = (name) => {
    const q = { _sel:false, _ord:null, _upd:null,
      select(){ q._sel = true; return q; }, order(){ return q; }, limit(){ return q; },
      update(p){ q._upd = p; return q; },
      eq(c, v){ if(q._upd){ window.__writes.push({ table:name, op:'update', row:q._upd, eq:[c, v] }); return Promise.resolve({ error:null }); } return q; },
      upsert(rows, opt){ window.__writes.push({ table:name, op:'upsert', rows, opt }); return Promise.resolve({ error:null }); },
      insert(rows){ window.__writes.push({ table:name, op:'insert', rows }); return Promise.resolve({ error:null }); },
      then(res){ return Promise.resolve({ error:null, data: name === 'proc_history' ? [{ num: 1584 }] : name === 'proc_users' ? [{ username:'Abdullah', role:'admin', active:true, permissions:{} }] : [] }).then(res); } };
    return q;
  };
  window.CLOUD = CLOUD; CLOUD.enabled = true; CLOUD.client = { from: tbl };
  window.refreshFromCloud = async () => { window.__refreshed++; };
  STATE.currentUser = Object.assign({}, STATE.currentUser || {}, { username:'Abdullah', role:'admin' });
});

await page.evaluate(() => navigate('settings'));
const input = page.locator('#pkg-import-file');
T('حقل ملف الحزمة موجود في الإعدادات', await input.count() === 1);
await input.setInputFiles(pkgFile);
await page.waitForSelector('#modal-pkg-import', { timeout: 5000 }).catch(() => {});
const modalText = await page.locator('#modal-pkg-import').innerText().catch(() => '');
T('المعاينة تُفتح من حقل الملف الحقيقيّ', modalText.length > 0);
const cell = (label) => page.evaluate((label) => {
  const tr = [...document.querySelectorAll('#modal-pkg-import tr')].find(r => r.textContent.includes(label));
  return tr ? tr.querySelector('td.num').textContent.trim() : null;
}, label);
T('أصناف جديدة = 2', await cell('أصناف جديدة تُضاف') === '2');
T('أسعار جديدة = 3 (اثنان للجديدين + المنسوب للصنف القائم باسمه)', await cell('سجلات أسعار جديدة') === '3');
T('القائم بكوده يُتخطّى', await cell('موجودة بكودها') === '1');
T('القائم باسمه بكود آخر يُتخطّى', await cell('موجودة باسمها') === '1');
T('السعر الموجود في السجل لا يُكرَّر', await cell('موجودة في السجل مسبقاً') === '1');
T('الصفّ بلا صنف معروف مرفوض', await cell('صفوف مرفوضة') === '1');
T('تصحيح اسم واحد يُطبَّق', await cell('أسماء أصناف قائمة تُصحَّح') === '1');
T('والتصحيح الذي تغيّر اسمه منذ الإعداد لا يُطبَّق', await cell('تصحيحات أسماء لم تُطبَّق') === '1');
T('لم يُكتب شيء قبل الضغط على «استيراد»', await page.evaluate(() => window.__writes.length) === 0);
await page.screenshot({ path: path.join(SHOTS, 'preview.png') });

const btn = page.locator('#pkg-run');
T('زرّ الاستيراد يسمّي العدد', /استيراد 2 صنف و3 سعر وتصحيح 1 اسم/.test(await btn.innerText()));
await btn.click();
await page.waitForFunction(() => window.__refreshed > 0, null, { timeout: 5000 }).catch(() => {});
const W = await page.evaluate(() => window.__writes);
const itemsW = W.filter(w => w.table === 'proc_items' && w.op !== 'update').flatMap(w => w.rows);
const histW = W.filter(w => w.table === 'proc_history').flatMap(w => w.rows);
T('كُتب صنفان جديدان فقط', itemsW.length === 2 && itemsW.every(r => /^TST-N[12]$/.test(r.code)), JSON.stringify(itemsW.map(r => r.code)));
T('لا كتابة فوق صنف قائم (بكوده أو باسمه)', !itemsW.some(r => r.code === 'TST-EXIST' || r.code === 'TST-NEWNAME'));
T('الأصناف بتجاهل التكرار لا بالكتابة فوقه', W.filter(w => w.table === 'proc_items' && w.op !== 'update').every(w => w.op === 'upsert' && w.opt && w.opt.ignoreDuplicates === true));
T('الأسعار insert لا upsert', W.filter(w => w.table === 'proc_history').every(w => w.op === 'insert'));
T('سعر الصنف القائم باسمه نُسب لكوده القائم', histW.some(r => r.code === 'TST-OLDCODE' && r.price === 21));
const nums = histW.map(r => r.num);
T('أرقام السجلات تبدأ بعد أعلى رقم (السحابة أو الذاكرة)', nums.length === 3 && Math.min(...nums) === 999002 && new Set(nums).size === 3, JSON.stringify(nums));
const upd = W.filter(w => w.table === 'proc_items' && w.op === 'update');
T('تصحيح الاسم update بكوده وحده ولا يمسّ غير الاسم', upd.length === 1 && upd[0].eq[0] === 'code' && upd[0].eq[1] === 'TST-EXIST'
  && upd[0].row.name === 'صابون الاختبار المصحَّح 3 لتر' && !('unit' in upd[0].row) && !('category' in upd[0].row) && !('notes' in upd[0].row));
T('والاسم القديم يُحفظ مرادفاً', W.some(w => w.table === 'proc_item_aliases' && w.op === 'insert' && [].concat(w.rows)[0].item_code === 'TST-EXIST'));
T('الكاتب موسوم بالحزمة', [...itemsW, ...histW].every(r => /ERP-TEST/.test(r.created_by)));
T('المعاينة أُغلقت وأُعيد التحميل من السحابة', await page.locator('#modal-pkg-import').count() === 0 && await page.evaluate(() => window.__refreshed) === 1);

// الجوال: المعاينة تُقرأ بلا انزلاق أفقيّ
await page.setViewportSize({ width: 393, height: 852 });
await input.setInputFiles(pkgFile);
await page.waitForSelector('#modal-pkg-import', { timeout: 5000 }).catch(() => {});
const overflow = await page.evaluate(() => { document.documentElement.style.overflowX = 'visible';
  const o = document.documentElement.scrollWidth - document.documentElement.clientWidth; document.documentElement.style.overflowX = ''; return o; });
T('المعاينة على الجوال بلا انزلاق أفقيّ', overflow <= 1, String(overflow));
await page.screenshot({ path: path.join(SHOTS, 'preview-mobile.png') });

T('صفر خطأ صفحة', pageErrors.length === 0, pageErrors.join(' | '));
T('صفر انتهاك CSP', csp.length === 0, csp.join(' | '));
await browser.close();

let bad = 0;
for (const [n, ok, d] of results) { console.log(`${ok ? '✓' : '✗'} ${n}${!ok && d ? '  — ' + d : ''}`); if (!ok) bad++; }
console.log(`\n${results.length - bad}/${results.length}`);
process.exit(bad ? 1 : 0);
