/* فحص متصفّح تحت **CSP الإنتاج** لصفحة تسجيل الموردين (نظام 1) — 2026-12-12.
 *
 * ثلاثة أسباب مقيسة لارتفاع متوسط دقائق التسجيل، وعلاج كلٍّ:
 *   ① 48 خطّاً مضمَّنة base64 (1.59MB مضغوطاً في كل فتح) ⇒ ملفّات مستقلّة مُكاشة.
 *   ② قراءة الوثائق بالذكاء **واحدةً تلو الأخرى** خلف شاشة انتظار عند «التالي»
 *      ⇒ تبدأ لحظة اختيار الملف، ثلاث قراءات معاً، والإلزامية فقط.
 *   ③ رفع الوثائق **متتابعاً** عند الإرسال ⇒ ثلاث وثائق معاً.
 *   ④ لا حفظ: إغلاق التبويب يُفقد كل شيء ⇒ مسودّة على الجهاز تُستعاد بنقرة.
 *
 * ⚠️ لا شيء هنا يلمس الإنتاج: مكتبة Supabase مُستبدَلة بكعب، و/api/ai و/api/reg-doc
 *    مُعترَضتان، وكل طلب لـsupabase.co مُجهَض.
 * التشغيل: node scripts/csp-preview-server.mjs &  ثمّ  node scripts/e2e/register-speed-draft.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveChromiumExecutable } from './chromium-path.mjs';
const { chromium } = await import('../../node_modules/playwright/index.mjs');

const BASE = process.env.BASE || 'http://127.0.0.1:8812';
const SHOTS = process.env.REG_SHOTS || path.join(os.tmpdir(), 'aldeyabi-register-speed');
fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const T = (n, ok, d) => { results.push([n, !!ok, d || '']); };
/* انهيارٌ لاحق لا يُخفي التأكيد الذي سبقه وفشل: النتائج تُطبع عند الخروج أيّاً كان سببه. */
let printed = false;
function report(){
  if (printed) return 0; printed = true;
  let fail = 0;
  for (const [n, ok, d] of results) { console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : '  — ' + d}`); if (!ok) fail++; }
  console.log(`\n${results.length - fail}/${results.length} — لقطات: ${SHOTS}`);
  return fail;
}
process.on('exit', () => { report(); });

// PNG صالح بأصغر حجم (التوقيع السحريّ يُفحَص قبل الرفع)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const FAKE_SB = `window.supabase = { createClient: () => {
  const q = { select(){return q}, eq(){return q}, limit(){return q}, order(){return q},
    maybeSingle(){return Promise.resolve({data:null,error:null})},
    then(res){return Promise.resolve({data:[],error:null}).then(res)} };
  return { from: () => ({ ...q, insert: (row) => { window.__inserted = row; return Promise.resolve({error:null}); } }),
           rpc: () => Promise.resolve({error:null}),
           storage: { from: () => ({}) } };
} };`;

const AI_DELAY = 600;
const UP_DELAY = 400;
const ep = resolveChromiumExecutable();
const browser = await chromium.launch(ep ? { headless: true, executablePath: ep } : { headless: true });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const pageErrors = [], csp = [];
page.on('pageerror', e => pageErrors.push(String(e)));
page.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });

let aiActive = 0, aiMax = 0, aiPosts = 0; const aiDocs = [];
let upActive = 0, upMax = 0, upPosts = 0;
const fontReqs = [];
page.on('response', r => { if (/\/assets\/fonts\/reg\//.test(r.url())) fontReqs.push(r.status()); });
await ctx.route(/supabase\.co/, r => r.abort());
await ctx.route(/cdn\.jsdelivr\.net|unpkg\.com/, r => r.abort());
await ctx.route('**/lib/supabase.min.js', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_SB }));
await ctx.route('**/api/ai', async r => {
  if (r.request().method() === 'GET')
    return r.fulfill({ status: 200, contentType: 'application/json', body: '{"models":[]}' });
  aiPosts++; aiActive++; aiMax = Math.max(aiMax, aiActive);
  const prompt = (r.request().postDataJSON()?.body?.contents?.[0]?.parts?.[0]?.text) || '';
  const m = prompt.match(/document type is "([^"]+)"/); aiDocs.push(m ? m[1] : '?');
  await new Promise(res => setTimeout(res, AI_DELAY));
  aiActive--;
  let out = {};
  if (/سجل|تجاري/.test(m?.[1] || '')) out = { legal_name_ar: 'شركة الاختبار للتجارة', commercial_reg: '1010123456', city: 'الرياض' };
  if (/ضريب|زكاة/.test(m?.[1] || '')) out = { vat_number: '310123456700003' };
  return r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }) });
});
await ctx.route('**/api/reg-doc**', async r => {
  upPosts++; upActive++; upMax = Math.max(upMax, upActive);
  await new Promise(res => setTimeout(res, UP_DELAY));
  upActive--;
  const u = new URL(r.request().url());
  return r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, path: `${u.searchParams.get('reg_id')}/${u.searchParams.get('doc')}/x.png` }) });
});

/* ═══ ① الوزن والخطوط ═══ */
const html = fs.readFileSync(new URL('../../register.html', import.meta.url), 'utf8');
T('لا خطّ مضمَّن base64 في صفحة التسجيل', !/data:font\//.test(html));
T('الصفحة دون 600KB (كانت 2.27MB)', Buffer.byteLength(html) < 600_000, Buffer.byteLength(html) + ' بايت');
await page.goto(`${BASE}/register.html`, { waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('main-form').classList.contains('hidden'), null, { timeout: 15000 });
await page.evaluate(() => document.fonts.ready);
T('ملفّات الخطوط تُجلَب من نفس الأصل بنجاح', fontReqs.length >= 1 && fontReqs.every(s => s === 200), JSON.stringify(fontReqs));
T('والخطّ الأساس (Neo Sans Arabic) مُحمَّل فعلاً لا سقوطاً صامتاً',
  await page.evaluate(() => [...document.fonts].some(f => /Neo Sans Arabic/.test(f.family) && f.status === 'loaded')));

/* ═══ ② القراءة الذكية في الخلفية ═══ */
const docIds = await page.evaluate(() => REQUIRED_DOCS.map(d => d.id));
const optId = await page.evaluate(() => OPTIONAL_DOCS[0]?.id);
for (const id of docIds) {
  await page.setInputFiles(`#fi-${id}`, { name: `${id}.png`, mimeType: 'image/png', buffer: PNG });
}
if (optId) await page.setInputFiles(`#fi-${optId}`, { name: `${optId}.png`, mimeType: 'image/png', buffer: PNG });
await page.waitForTimeout(150);
T('القراءة تبدأ لحظة اختيار الملفات (قبل ضغط «التالي»)', aiPosts >= 1, `طلبات قبل التالي=${aiPosts}`);
const t0 = Date.now();
await page.click('#step-1 button.btn-primary');
await page.waitForFunction(() => !document.getElementById('step-2').classList.contains('hidden'), null, { timeout: 20000 });
const waited = Date.now() - t0;
const serial = docIds.length * AI_DELAY;
T(`القراءة متوازية: حدّ أقصى ٣ معاً وبلغته (${aiMax})`, aiMax === 3, `max=${aiMax}`);
T('الوثائق الاختيارية لا تُقرأ (لا حقل لها في النموذج)', aiPosts === docIds.length, `posts=${aiPosts} required=${docIds.length}`);
T(`الانتظار بعد «التالي» أقلّ من نصف التتابعيّ (${waited}ms مقابل ${serial}ms)`, waited < serial / 2, `${waited}ms`);
const f = await page.evaluate(() => ({ ar: document.getElementById('f-legal-ar').value, vat: document.getElementById('f-vat').value }));
T('النتائج تُدمَج وتُعبّئ النموذج (السجل التجاري + الضريبة)', f.ar === 'شركة الاختبار للتجارة' && f.vat === '310123456700003', JSON.stringify(f));
await page.screenshot({ path: path.join(SHOTS, '1-step2-autofilled.png') });

/* ═══ ④ المسودّة ═══ */
await page.fill('#f-phone', '0112345678');   // كتابة حقيقية (isTrusted) — شرط الحفظ
await page.fill('#f-iban', 'SA0380000000608010167519');
await page.waitForTimeout(900);
const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('reg_draft_v1') || 'null'));
T('المسودّة تُحفَظ أثناء الكتابة', saved && saved.fields && saved.fields['f-phone'] === '0112345678', JSON.stringify(saved?.fields || {}).slice(0, 120));
T('ولا يُحفَظ الآيبان ولا رقم الهوية', saved && !('f-iban' in saved.fields) && !('f-rep-id' in saved.fields));

await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => !!document.getElementById('reg-draft-banner'), null, { timeout: 15000 });
T('عند العودة يظهر عرض الاستعادة', true);
await page.screenshot({ path: path.join(SHOTS, '2-draft-banner.png') });
await page.click('#reg-draft-restore');
const r = await page.evaluate(() => ({ ar: document.getElementById('f-legal-ar').value, phone: document.getElementById('f-phone').value,
  iban: document.getElementById('f-iban').value, banner: !!document.getElementById('reg-draft-banner') }));
T('«استعادة» تُعيد الحقول وتُخفي الشريط', r.ar === 'شركة الاختبار للتجارة' && r.phone === '0112345678' && !r.banner, JSON.stringify(r));
T('والآيبان لا يُستعاد (لم يُحفَظ أصلاً)', r.iban === '');

/* الاستعادة لا تكتب فوق حقل مملوء (رابط الدعوة قد عبّأه) */
const noOverwrite = await page.evaluate(() => {
  document.getElementById('f-city').value = 'جدة';
  regDraftApply({ v: 1, at: Date.now(), fields: { 'f-city': 'الدمام' }, sector: [], services: [] });
  return document.getElementById('f-city').value;
});
T('الاستعادة لا تكتب فوق حقل مملوء', noOverwrite === 'جدة', noOverwrite);

/* «البدء من جديد» يحذف المسودّة */
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => !!document.getElementById('reg-draft-banner'), null, { timeout: 15000 });
await page.click('#reg-draft-discard');
T('«البدء من جديد» يحذف المسودّة', await page.evaluate(() => localStorage.getItem('reg_draft_v1') === null));

/* ═══ ③ الرفع المتوازي + مسح المسودّة بعد الإرسال ═══ */
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => !document.getElementById('main-form').classList.contains('hidden'), null, { timeout: 15000 });
for (const id of docIds) await page.setInputFiles(`#fi-${id}`, { name: `${id}.png`, mimeType: 'image/png', buffer: PNG });
await page.evaluate(() => goStep(2));
await page.fill('#f-legal-ar', 'شركة الإرسال');
await page.waitForTimeout(900);
T('قبل الإرسال توجد مسودّة (فالمسح بعده ليس فراغيّاً)', await page.evaluate(() => !!localStorage.getItem('reg_draft_v1')));
const sub = await page.evaluate(async () => {
  document.querySelectorAll('.comp-chk').forEach(c => { c.checked = true; });
  document.getElementById('f-rep-name').value = 'ممثل';
  document.getElementById('f-rep-title').value = 'مدير';
  document.getElementById('f-rep-id').value = '1000000000';
  const t = Date.now(); await submitForm(); return { ms: Date.now() - t,
    success: getComputedStyle(document.getElementById('success-screen')).display !== 'none',
    paths: Object.keys(window.__inserted?.doc_paths || {}).length,
    draft: localStorage.getItem('reg_draft_v1'), m: window.__inserted?.metrics || null };
});
T(`الرفع متوازٍ: ٣ معاً (${upMax})`, upMax === 3, `max=${upMax} posts=${upPosts}`);
T('كل الوثائق رُفعت ومساراتها في الطلب', sub.paths === docIds.length, `paths=${sub.paths}`);
T('الإرسال اكتمل وظهرت شاشة النجاح', sub.success, JSON.stringify(sub));
T('والمسودّة مُسحت بعد الإرسال', sub.draft === null);
const mt = sub.m || {};
T('الطلب يحمل زمن العمل الفعليّ لكل خطوة (metrics_v 2)', mt.metrics_v === 2 && mt.step_min && ['1','2','3','4','5'].every(k => typeof mt.step_min[k] === 'number')
  && mt.active_ms > 0 && mt.active_ms <= mt.duration_ms, JSON.stringify(mt).slice(0, 220));
T('الوقت يُنسب لخطوته (الأولى والثانية فقط لهما زمن)', mt.step_min && (mt.step_min['1'] + mt.step_min['2']) > 0 && mt.step_min['4'] === 0, JSON.stringify(mt.step_min));
await page.waitForTimeout(1000);
T('ولا تُعاد كتابتها بعد النجاح', await page.evaluate(() => localStorage.getItem('reg_draft_v1') === null));

/* ═══ الجوال ═══ */
const mob = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 });
const mp = await mob.newPage();
await mob.route(/supabase\.co|cdn\.jsdelivr\.net|unpkg\.com/, r2 => r2.abort());
await mob.route('**/lib/supabase.min.js', r2 => r2.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_SB }));
await mob.route('**/api/ai', r2 => r2.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"x"}' }));
await mp.goto(`${BASE}/register.html`, { waitUntil: 'load' });
await mp.waitForFunction(() => !document.getElementById('main-form').classList.contains('hidden'), null, { timeout: 15000 });
await mp.evaluate(() => localStorage.setItem('reg_draft_v1', JSON.stringify({ v: 1, at: Date.now() - 3 * 3600e3, step: 2, fields: { 'f-legal-ar': 'س' }, sector: [], services: [] })));
await mp.reload({ waitUntil: 'load' });
await mp.waitForFunction(() => !!document.getElementById('reg-draft-banner'), null, { timeout: 15000 });
await mp.reload({ waitUntil: 'load' });   // مغادرة بلا كتابة: يجب ألّا تُستبدَل المسودّة بالقيم الافتراضية
await mp.waitForFunction(() => !!document.getElementById('reg-draft-banner'), null, { timeout: 15000 });
T('مغادرة الصفحة بلا كتابة لا تكتب فوق المسودّة المعروضة',
  await mp.evaluate(() => JSON.parse(localStorage.getItem('reg_draft_v1')).fields['f-legal-ar'] === 'س'));
const mv = await mp.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
  btn: Math.round(document.getElementById('reg-draft-restore').getBoundingClientRect().height),
  ago: document.querySelector('#reg-draft-banner strong').textContent }));
T('الجوال: شريط الاستعادة بلا انزلاق أفقيّ', mv.sw <= mv.cw, JSON.stringify(mv));
T('الجوال: زرّ الاستعادة هدف لمس ≥44px', mv.btn >= 44, `${mv.btn}px`);
T('صيغة الوقت عربية صحيحة («قبل 3 ساعات»)', /قبل 3 ساعات/.test(mv.ago), mv.ago);
await mp.screenshot({ path: path.join(SHOTS, '3-mobile-draft.png') });

/* ── الجوال: الخطوة الأولى كانت 3,600px (إحدى عشرة بلاطة 200px) و«التالي» في قاعها ── */
const ml = await mp.evaluate(async () => {
  const cards = [...document.querySelectorAll('#step-1 .doc-card')].map(c => Math.round(c.getBoundingClientRect().height));
  window.scrollTo(0, 900); await new Promise(r => setTimeout(r, 250));
  const nav = document.querySelector('#step-1 .step-nav').getBoundingClientRect();
  const btn = document.querySelector('#step-1 .step-nav .btn-primary').getBoundingClientRect();
  return { now: document.getElementById('step-now').textContent, maxCard: Math.max(...cards), n: cards.length,
    navBottom: Math.round(nav.bottom), vh: innerHeight, btnW: Math.round(btn.width), vw: innerWidth, btnH: Math.round(btn.height),
    page: document.documentElement.scrollHeight };
});
T('الجوال: اسم الخطوة الحالية ظاهر', ml.now === 'الخطوة 1 من 5 · الوثائق', ml.now);
T('الجوال: الوثائق صفوف مدمجة (≤110px)', ml.n >= 10 && ml.maxCard <= 110, JSON.stringify(ml));
T('الجوال: «التالي» مثبّت أسفل الشاشة أثناء التمرير', Math.abs(ml.navBottom - ml.vh) <= 2, JSON.stringify(ml));
T('الجوال: «التالي» بعرض الشريط وهدف لمس ≥44px', ml.btnW >= ml.vw * 0.7 && ml.btnH >= 44, JSON.stringify(ml));
T('الجوال: الخطوة الأولى أقصر من 2,400px', ml.page < 2400, String(ml.page));
T('نافذة ضيّقة بالفأرة (بلا لمس): لا زرّ كاميرا ولا عبارة اللمس', await mp.evaluate(() =>
  getComputedStyle(document.querySelector('#dc-cr .doc-cam')).display === 'none' && getComputedStyle(document.querySelector('#dcs-cr .up-touch')).display === 'none'));
const s2Now = await mp.evaluate(() => { goStep(2); const t = document.getElementById('step-now').textContent; goStep(1); return t; });
T('الجوال: الاسم يتبع الانتقال بين الخطوات', s2Now === 'الخطوة 2 من 5 · بيانات المنشأة', s2Now);
const enNow = await mp.evaluate(() => { applyLang('en'); const t = document.getElementById('step-now').textContent; applyLang('ar'); return t; });
T('اسم الخطوة يتبع لغة الواجهة', /^Step 1 of 5/.test(enNow), enNow);
await mp.setViewportSize({ width: 1280, height: 900 });
await mp.waitForTimeout(400);   // تبديل استعلام الوسائط بعد تغيير المقاس ليس فوريّاً في كل محرّك
const dk = await mp.evaluate(() => ({ now: getComputedStyle(document.getElementById('step-now')).display,
  card: Math.round(document.querySelector('#step-1 .doc-card').getBoundingClientRect().height) }));
T('سطح المكتب بلا تغيير (البلاطات كما هي والسطر مخفيّ)', dk.now === 'none' && dk.card >= 200, JSON.stringify(dk));
await mp.setViewportSize({ width: 393, height: 852 });

/* ═══ «منشأتكم مسجّلة مسبقاً» — السجل التجاري ═══ */
const dctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const dp = await dctx.newPage();
dp.on('pageerror', e => pageErrors.push(String(e)));
await dctx.route(/supabase\.co|cdn\.jsdelivr\.net|unpkg\.com/, r2 => r2.abort());
await dctx.route('**/lib/supabase.min.js', r2 => r2.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_SB }));
await dctx.route('**/api/ai', r2 => r2.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"x"}' }));
const recoverPosts = [];
await dctx.route('**/api/reg-recover', r2 => { recoverPosts.push(r2.request().postDataJSON()); return r2.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
await dp.goto(`${BASE}/register.html`, { waitUntil: 'load' });
await dp.waitForFunction(() => !document.getElementById('main-form').classList.contains('hidden'), null, { timeout: 15000 });
await dp.evaluate(() => {
  window.__crCalls = [];
  SB.rpc = async (fn, args) => { if (fn !== 'reg_cr_status') return { error: null };
    window.__crCalls.push(args.p_cr);
    return { data: args.p_cr === '1010555001' ? 'registered' : args.p_cr === '1010555002' ? 'in_review' : 'none', error: null }; };
  goStep(2);
});
const crState = async () => dp.evaluate(() => { const b = document.getElementById('cr-dup-note');
  return { shown: !b.hidden && b.getBoundingClientRect().height > 0, cls: b.className, txt: b.textContent.replace(/\s+/g, ' ').trim() }; });
await dp.fill('#f-cr', '1010-555-002'); await dp.waitForTimeout(800);
let cs = await crState();
T('سجلّ بطلب قيد المراجعة ⇒ تنبيه يوجّه لـ«تتبّع طلبي»', cs.shown && /قيد المراجعة/.test(cs.txt) && /تتبّع طلبي/.test(cs.txt), JSON.stringify(cs));
await dp.click('#cr-dup-note button:has-text("أرسل رقم الطلب إلى بريدي")'); await dp.waitForTimeout(300);
T('«أرسل رقم الطلب»: السجل والإجراء فقط إلى النقطة، ورسالة شرطيّة', recoverPosts.length === 1 && recoverPosts[0].action === 'resend' && recoverPosts[0].cr === '1010555002'
  && Object.keys(recoverPosts[0]).length === 2 && /إن وُجد طلب/.test(await dp.textContent('#cr-dup-note .cr-dup-out')), JSON.stringify(recoverPosts));
T('السجل يُطبَّع أرقاماً قبل السؤال', await dp.evaluate(() => window.__crCalls.includes('1010555002')));
await dp.fill('#f-cr', '1010555001'); await dp.waitForTimeout(800);
cs = await crState();
T('سجلّ معتمد ⇒ تنبيه «مسجّلة ومعتمدة» وزرّ «أرسل رابط التحديث»', cs.shown && /مسجّلة ومعتمدة/.test(cs.txt) && /أرسل رابط التحديث إلى بريدنا/.test(cs.txt), JSON.stringify(cs));
await dp.click('#cr-dup-note button:has-text("أرسل رابط التحديث إلى بريدنا")'); await dp.waitForTimeout(300);
T('«أرسل رابط التحديث» يرسل إجراء selfupdate للسجل ورسالة شرطيّة', recoverPosts.length === 2 && recoverPosts[1].action === 'selfupdate' && recoverPosts[1].cr === '1010555001'
  && /إن كان هذا السجل لمنشأة مسجّلة/.test(await dp.textContent('#cr-dup-note .cr-dup-out')), JSON.stringify(recoverPosts));
await dp.fill('#f-cr', '1010'); await dp.waitForTimeout(800);
T('أقلّ من 7 أرقام ⇒ لا سؤال ولا تنبيه', !(await crState()).shown && await dp.evaluate(() => !window.__crCalls.includes('1010')));
await dp.fill('#f-cr', '1010555001'); await dp.waitForTimeout(800);
await dp.evaluate(() => { document.getElementById('f-legal-ar').value = 'شركة'; document.getElementById('f-city').value = 'الرياض';
  document.getElementById('f-phone').value = '0110000000'; document.getElementById('f-email').value = 'a@b.sa';
  document.querySelector('input[name=entity]').checked = true; });
let dlg = 0;
dp.once('dialog', d => { dlg++; d.dismiss(); });
await dp.click('#step-2 .step-nav .btn-primary', { timeout: 3000 }); await dp.waitForTimeout(400);
T('«التالي» مع سجلّ معتمد يسأل، والرفض يُبقي في الخطوة', dlg === 1 && await dp.evaluate(() => currentStep === 2));
dp.once('dialog', d => { dlg++; d.accept(); });
await dp.click('#step-2 .step-nav .btn-primary', { timeout: 3000 }); await dp.waitForTimeout(400);
T('والموافقة تمضي — إرشادٌ لا منع', dlg === 2 && await dp.evaluate(() => currentStep === 3));
await dp.evaluate(() => goStep(2)); dp.once('dialog', d => { dlg++; d.accept(); });
await dp.click('#step-2 .step-nav .btn-primary', { timeout: 3000 }); await dp.waitForTimeout(400);
T('لا يُسأل مرّتين عن السجلّ نفسه', dlg === 2 && await dp.evaluate(() => currentStep === 3));
await dp.evaluate(() => openTracker());
await dp.click('#trk-forgot');
T('«نسيت رقم الطلب» بلا سجلّ: يطلب كتابته ولا يرسل', recoverPosts.length === 2 && /السجل التجاري/.test(await dp.textContent('#trk-forgot-out')));
await dp.fill('#trk-verify', '1010 555 002'); await dp.click('#trk-forgot'); await dp.waitForTimeout(300);
T('«نسيت رقم الطلب» بالسجل: إجراء resend ورسالة شرطيّة', recoverPosts.length === 3 && recoverPosts[2].action === 'resend' && recoverPosts[2].cr === '1010555002'
  && /إن وُجد طلب/.test(await dp.textContent('#trk-forgot-out')), JSON.stringify(recoverPosts));
await dctx.close();

/* ═══ «تحديث بياناتي» — المورّد المعتمد يطلب الرابط بنفسه (جوال) ═══ */
const sctx = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true });
const sp = await sctx.newPage();
sp.on('pageerror', e => pageErrors.push(String(e)));
sp.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
await sctx.route(/supabase\.co|cdn\.jsdelivr\.net|unpkg\.com/, r2 => r2.abort());
await sctx.route('**/lib/supabase.min.js', r2 => r2.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_SB }));
const suPosts = [];
await sctx.route('**/api/reg-recover', r2 => { suPosts.push(r2.request().postDataJSON()); return r2.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
await sp.goto(`${BASE}/register.html`, { waitUntil: 'load' });
await sp.waitForFunction(() => !document.getElementById('main-form').classList.contains('hidden'), null, { timeout: 15000 });
const bar = await sp.evaluate(() => { const r = [...document.querySelectorAll('.reg-topbar .topbar-btn')].map(b => b.getBoundingClientRect());
  return { n: r.length, inside: r.every(x => x.left >= 0 && x.right <= innerWidth), oneRow: new Set(r.map(x => Math.round(x.top))).size === 1,
           over: document.documentElement.scrollWidth - innerWidth }; });
T('الجوال: «تحديث بياناتي» في الشريط العلويّ، الأزرار الثلاثة داخل الشاشة', bar.n === 3 && bar.inside && bar.over <= 0, JSON.stringify(bar));
await sp.tap('#upd-open'); await sp.waitForTimeout(200);
const ov = await sp.evaluate(() => { const o = document.getElementById('selfupd-overlay'); const c = o.querySelector('.tracker-card').getBoundingClientRect();
  const b = document.getElementById('su-btn').getBoundingClientRect();
  return { shown: !o.classList.contains('hidden'), steps: o.querySelectorAll('.su-steps li').length, cardIn: c.left >= 0 && c.right <= innerWidth,
           btnH: Math.round(b.height), focus: document.activeElement && document.activeElement.id, emailField: !!o.querySelector('input[type=email]'),
           notice: document.getElementById('su-notice').textContent }; });
T('النافذة تفتح وتشرح أربع خطوات وتركّز حقل السجل', ov.shown && ov.steps === 4 && ov.focus === 'su-cr' && !ov.notice, JSON.stringify(ov));
T('لا حقل بريد — الرابط يذهب للبريد المسجّل وحده · زرّ ≥44px · البطاقة داخل الشاشة', !ov.emailField && ov.btnH >= 44 && ov.cardIn, JSON.stringify(ov));
await sp.screenshot({ path: path.join(SHOTS, '5-self-update-mobile.png') });
await sp.tap('#su-btn'); await sp.waitForTimeout(200);
T('بلا سجلّ: يطلب كتابته ولا يرسل شيئاً', suPosts.length === 0 && /السجل التجاري/.test(await sp.textContent('#su-out')));
await sp.fill('#su-cr', '1010-555-001'); await sp.tap('#su-btn'); await sp.waitForTimeout(300);
const outTxt = await sp.textContent('#su-out');
T('بالسجل: إجراء selfupdate بالسجل وحده، ورسالة شرطيّة تذكر البريد غير المرغوب', suPosts.length === 1 && suPosts[0].action === 'selfupdate' && suPosts[0].cr === '1010555001'
  && Object.keys(suPosts[0]).length === 2 && /إن كان هذا السجل/.test(outTxt) && /غير المرغوب/.test(outTxt), JSON.stringify(suPosts) + ' ' + outTxt);
T('الزرّ يُعطَّل بعد الإرسال (لا إغراق بالنقر المتكرّر)', await sp.evaluate(() => document.getElementById('su-btn').disabled));
await sp.tap('#su-help summary'); await sp.waitForTimeout(150);
await sp.tap('#su-help-btn'); await sp.waitForTimeout(300);
T('«لم يصلكم البريد؟» يطلب المساعدة (update) بالسجل نفسه', suPosts.length === 2 && suPosts[1].action === 'update' && suPosts[1].cr === '1010555001'
  && /سيتواصل معكم فريق المشتريات/.test(await sp.textContent('#su-help-out')), JSON.stringify(suPosts));
await sp.evaluate(() => toggleLang()); await sp.waitForTimeout(150);
const en = await sp.evaluate(() => ({ t: document.getElementById('su-title').textContent, b: document.getElementById('su-btn').textContent.trim(),
  open: document.querySelector('#upd-open span').textContent }));
T('الإنجليزية: النافذة والزرّ مترجمان', /Update a company/.test(en.t) && /Send the update link/.test(en.b) && /Update my details/.test(en.open), JSON.stringify(en));
await sp.evaluate(() => { toggleLang(); closeSelfUpdate(); });
await sctx.close();

/* ═══ «اطلبوا المساعدة» على شاشة قصيرة (آيفون مع شريط سفاري) — بلاغ المالك: الزرّ لا يُرى ═══ */
const hctx = await browser.newContext({ viewport: { width: 393, height: 660 }, hasTouch: true, isMobile: true });
const hp = await hctx.newPage();
hp.on('pageerror', e => pageErrors.push(String(e)));
hp.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
await hctx.route(/supabase\.co|cdn\.jsdelivr\.net|unpkg\.com/, r2 => r2.abort());
await hctx.route('**/lib/supabase.min.js', r2 => r2.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_SB }));
const hPosts = [];
await hctx.route('**/api/reg-recover', r2 => { hPosts.push(r2.request().postDataJSON()); return r2.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
await hp.goto(`${BASE}/register.html`, { waitUntil: 'load' });
await hp.waitForFunction(() => !document.getElementById('main-form').classList.contains('hidden'), null, { timeout: 15000 });
await hp.tap('#upd-open'); await hp.waitForTimeout(200);
await hp.tap('#su-help summary'); await hp.waitForTimeout(900);
const hv = await hp.evaluate(() => { const c = document.querySelector('#selfupd-overlay .tracker-card').getBoundingClientRect();
  const b = document.getElementById('su-help-btn').getBoundingClientRect();
  return { btnTop: Math.round(b.top), btnBottom: Math.round(b.bottom), cardTop: Math.round(c.top), cardBottom: Math.round(c.bottom), vh: innerHeight }; });
T('فتح «لم يصلكم البريد؟» يُظهر زرّ المساعدة داخل النافذة بلا تمرير يدويّ', hv.btnTop >= hv.cardTop && hv.btnBottom <= hv.cardBottom && hv.cardBottom <= hv.vh, JSON.stringify(hv));
T('الخطوة الثالثة تقول أين يُكتب السجل وأين يُضغط', /في الخانة أعلاه/.test(await hp.textContent('#su-help ul')) && /الزرّ أدناه/.test(await hp.textContent('#su-help ul')));
await hp.tap('#su-help-btn'); await hp.waitForTimeout(700);
const hv2 = await hp.evaluate(() => { const c = document.querySelector('#selfupd-overlay .tracker-card').getBoundingClientRect();
  const f = document.getElementById('su-cr').getBoundingClientRect();
  return { help: document.getElementById('su-help-out').textContent, crVisible: f.top >= c.top && f.bottom <= c.bottom }; });
T('المساعدة بلا سجلّ: لا إرسال، وشرح بجوار الزرّ، وتُعاد الخانة إلى النظر', hPosts.length === 0 && /في الخانة أعلاه أولاً/.test(hv2.help) && hv2.crVisible, JSON.stringify(hv2));
await hp.fill('#su-cr', '1010555001'); await hp.tap('#su-help-btn'); await hp.waitForTimeout(300);
T('ثمّ بالسجل: يصل طلب المساعدة (update) — وتعذّر فحص السجل لا يمنع الإرسال', hPosts.length === 1 && hPosts[0].action === 'update' && hPosts[0].cr === '1010555001', JSON.stringify(hPosts));
await hp.screenshot({ path: path.join(SHOTS, '8-self-update-help-short.png') });

/* ═══ سجلّ غير مسجّل / قيد المراجعة — بلاغ المالك: رقمٌ عشوائيّ قُبِل طلب مساعدته ═══ */
await hp.evaluate(() => { window.__suCr = [];
  SB.rpc = async (fn, args) => { if (fn !== 'reg_cr_status') return { error: null }; window.__suCr.push(args.p_cr);
    return { data: args.p_cr === '1010555001' ? 'registered' : args.p_cr === '1010555002' ? 'in_review' : 'none', error: null }; }; });
const suOutOf = id => hp.evaluate(i => { const o = document.getElementById(i);
  return { txt: o.textContent.replace(/\s+/g, ' ').trim(), btns: [...o.querySelectorAll('button')].map(b => b.textContent.trim()) }; }, id);
await hp.fill('#su-cr', '9999999999'); await hp.tap('#su-help-btn'); await hp.waitForTimeout(300);
let mo = await suOutOf('su-help-out');
T('مساعدة بسجلّ غير مسجّل: لا إرسال، و«لا توجد بيانات… قدّموا طلب تسجيل جديداً»', hPosts.length === 1 && /لا توجد بيانات/.test(mo.txt) && mo.btns.includes('تقديم طلب تسجيل جديد'), JSON.stringify(mo));
T('ورسالة الخطأ القديمة فوق تُمسَح (لا رسالتان متناقضتان)', (await hp.textContent('#su-out')) === '');
await hp.waitForTimeout(500);
const missIn = await hp.evaluate(() => { const c = document.querySelector('#selfupd-overlay .tracker-card').getBoundingClientRect();
  const b = document.querySelector('#su-help-out button').getBoundingClientRect(); return { b: Math.round(b.bottom), c: Math.round(c.bottom) }; });
T('الشرح وزرّه يظهران داخل النافذة بلا تمرير يدويّ', missIn.b <= missIn.c, JSON.stringify(missIn));
await hp.tap('#su-btn'); await hp.waitForTimeout(300);
mo = await suOutOf('su-out');
T('رابط التحديث بسجلّ غير مسجّل: لا إرسال، والشرح نفسه', hPosts.length === 1 && /لا توجد بيانات/.test(mo.txt) && (await hp.textContent('#su-help-out')) === '', JSON.stringify(mo));
await hp.tap('#su-out button'); await hp.waitForTimeout(500);
const toForm = await hp.evaluate(() => ({ closed: document.getElementById('selfupd-overlay').classList.contains('hidden'), cr: document.getElementById('f-cr').value }));
T('«تقديم طلب تسجيل جديد» يغلق النافذة ويضع السجل في النموذج', toForm.closed && toForm.cr.replace(/\D/g, '') === '9999999999', JSON.stringify(toForm));
await hp.evaluate(() => openSelfUpdate()); await hp.fill('#su-cr', '1010555002'); await hp.tap('#su-btn'); await hp.waitForTimeout(300);
mo = await suOutOf('su-out');
T('سجلّ قيد المراجعة: لا إرسال، وتتبّع الطلب أو إرسال رقمه', hPosts.length === 1 && /قيد المراجعة/.test(mo.txt) && mo.btns.includes('تتبّع طلبي') && mo.btns.includes('أرسل رقم الطلب إلى بريدي'), JSON.stringify(mo));
await hp.tap('#su-out button:nth-of-type(2)'); await hp.waitForTimeout(300);
T('«أرسل رقم الطلب» من هنا يرسل resend بالسجل', hPosts.length === 2 && hPosts[1].action === 'resend' && hPosts[1].cr === '1010555002', JSON.stringify(hPosts));
await hp.fill('#su-cr', '1010555001'); await hp.tap('#su-btn'); await hp.waitForTimeout(300);
T('سجلّ معتمد: يُرسَل رابط التحديث (selfupdate)', hPosts.length === 3 && hPosts[2].action === 'selfupdate' && hPosts[2].cr === '1010555001'
  && (await hp.evaluate(() => window.__suCr.length)) >= 4, JSON.stringify(hPosts));
await hp.evaluate(() => { document.getElementById('su-help').open = true; }); await hp.tap('#su-help-btn'); await hp.waitForTimeout(300);
T('طلب المساعدة بعد إرسال الرابط بالسجل نفسه: تبقى رسالة واحدة (الأحدث)', hPosts.length === 4 && hPosts[3].action === 'update'
  && (await hp.textContent('#su-out')) === '' && /استلمنا طلبكم/.test(await hp.textContent('#su-help-out')), JSON.stringify(hPosts));
await hp.screenshot({ path: path.join(SHOTS, '9-self-update-no-record.png') });
await hctx.close();

/* ═══ رابط تحديث منتهٍ / صالح ═══ */
const xctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
const xp = await xctx.newPage();
xp.on('pageerror', e => pageErrors.push(String(e)));
await xctx.route(/supabase\.co|cdn\.jsdelivr\.net|unpkg\.com/, r2 => r2.abort());
await xctx.route('**/lib/supabase.min.js', r2 => r2.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_SB }));
await xp.goto(`${BASE}/register.html?update=DG-OLD1&t=${'a'.repeat(64)}`, { waitUntil: 'load' });
await xp.waitForFunction(() => !document.getElementById('selfupd-overlay').classList.contains('hidden'), null, { timeout: 15000 }).catch(() => {});
const ex = await xp.evaluate(() => ({ shown: !document.getElementById('selfupd-overlay').classList.contains('hidden'),
  notice: document.getElementById('su-notice').textContent }));
T('رابط تحديث منتهٍ أو مستعمَل ⇒ نافذة طلب رابط جديد بشرح السبب', ex.shown && /انتهت صلاحية رابط التحديث/.test(ex.notice), JSON.stringify(ex));
await xp.screenshot({ path: path.join(SHOTS, '6-update-link-expired.png') });
await xctx.close();

const FAKE_SB_UPD = FAKE_SB.replace("rpc: () => Promise.resolve({error:null}),",
  "rpc: (fn) => Promise.resolve(fn === 'get_registration_for_update' ? { data: { id: 'DG-UPD1', status: 'approved', legal_name_ar: 'مؤسسة التحديث', commercial_reg: '1010555001', city: 'الرياض', doc_paths: {}, update_notes: '{\"self\":true}', update_expires_at: '2026-12-26T10:00:00Z' }, error: null } : { error: null }),");
const uctx = await browser.newContext({ viewport: { width: 393, height: 852 } });
const up = await uctx.newPage();
up.on('pageerror', e => pageErrors.push(String(e)));
await uctx.route(/supabase\.co|cdn\.jsdelivr\.net|unpkg\.com/, r2 => r2.abort());
await uctx.route('**/lib/supabase.min.js', r2 => r2.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_SB_UPD }));
await up.goto(`${BASE}/register.html?update=DG-UPD1&t=${'b'.repeat(64)}`, { waitUntil: 'load' });
await up.waitForSelector('#resume-banner', { timeout: 15000 }).catch(() => {});
const ub = await up.evaluate(() => ({ howto: document.querySelectorAll('#upd-howto li').length,
  exp: (document.getElementById('upd-expiry') || {}).textContent || '', city: document.getElementById('f-city').value,
  overlay: !document.getElementById('selfupd-overlay').classList.contains('hidden') }));
T('رابط صالح: الشرح بثلاث خطوات وأجل الرابط، والبيانات معبّأة، بلا نافذة', ub.howto === 3 && /صالح حتى/.test(ub.exp) && /2026|٢٠٢٦/.test(ub.exp) && ub.city === 'الرياض' && !ub.overlay, JSON.stringify(ub));
await up.screenshot({ path: path.join(SHOTS, '7-update-mode-howto.png') });
await uctx.close();

/* ═══ جوال باللمس: تصوير الوثيقة بالكاميرا ═══ */
const touch = await browser.newContext({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true });
const tp = await touch.newPage();
tp.on('pageerror', e => pageErrors.push(String(e)));
await touch.route(/supabase\.co|cdn\.jsdelivr\.net|unpkg\.com/, r2 => r2.abort());
await touch.route('**/lib/supabase.min.js', r2 => r2.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_SB }));
await touch.route('**/api/ai', r2 => r2.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"x"}' }));
await tp.goto(`${BASE}/register.html`, { waitUntil: 'load' });
await tp.waitForFunction(() => !document.getElementById('main-form').classList.contains('hidden'), null, { timeout: 15000 });
const tc = await tp.evaluate(() => { const b = document.querySelector('#dc-cr .doc-cam'); const r = b.getBoundingClientRect();
  return { shown: getComputedStyle(b).display !== 'none', h: Math.round(r.height),
    hint: document.querySelector('#dcs-cr .up-touch').getBoundingClientRect().width > 0 && getComputedStyle(document.querySelector('#dcs-cr .up-desk')).display === 'none',
    cap: document.getElementById('fic-cr').getAttribute('capture'), acc: document.getElementById('fi-cr').getAttribute('accept') }; });
T('اللمس: زرّ «صوِّر» ظاهر وهدف لمس ≥44px', tc.shown && tc.h >= 44, JSON.stringify(tc));
T('اللمس: العبارة «انقر للرفع» لا «اسحب»', tc.hint, JSON.stringify(tc));
T('الكاميرا مُدخَل مستقلّ (capture) والمنتقي الأصليّ يقبل PDF كما كان', tc.cap === 'environment' && /\.pdf/.test(tc.acc), JSON.stringify(tc));
const [chooser] = await Promise.all([tp.waitForEvent('filechooser'), tp.tap('#dc-cr .doc-cam')]);
const chId = await chooser.element().getAttribute('id');
T('«صوِّر» يفتح مُدخَل الكاميرا لا المنتقي العامّ', chId === 'fic-cr', String(chId));
await chooser.setFiles({ name: 'camera.jpg', mimeType: 'image/png', buffer: PNG });
await tp.waitForTimeout(300);
const after = await tp.evaluate(() => ({ up: document.getElementById('dc-cr').classList.contains('uploaded'),
  cam: getComputedStyle(document.querySelector('#dc-cr .doc-cam')).display, st: document.getElementById('dcs-cr').textContent }));
T('الصورة الملتقطة تُرفَق بالوثيقة ويُخفى الزرّ بعدها', after.up && after.cam === 'none' && /camera\.jpg/.test(after.st), JSON.stringify(after));
await tp.evaluate(() => removeDoc('cr'));
T('حذف الملف يعيد عبارة اللمس نفسها', await tp.evaluate(() => !!document.querySelector('#dcs-cr .up-touch')));
await tp.screenshot({ path: path.join(SHOTS, '4-touch-camera.png') });
await touch.close();
const deskCam = await page.evaluate(() => getComputedStyle(document.querySelector('#dc-cr .doc-cam')).display);
T('سطح المكتب: لا زرّ كاميرا', deskCam === 'none', deskCam);

T('صفر خطأ صفحة', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 300));
T('صفر انتهاك CSP', csp.length === 0, csp.join(' | ').slice(0, 300));

await browser.close();
process.exit(report() ? 1 : 0);
