/* فحص متصفّح تحت **CSP الإنتاج** لوضع «تحديث البيانات» للمورّد المعتمد، ولإبراز
 * الحقول المطلوبة بعينها في الإعادة للتعديل (نظام 1) — 2026-12-12.
 *
 *   ① register.html?update=…&t=… يقرأ بالـRPC الخاصّة بالتحديث، ويُعبّئ البيانات
 *      المعتمدة، ويُبرز الحقول المطلوبة، ويسمح باستبدال أي وثيقة، ويُرسل عبر
 *      submit_registration_update — لا resubmit ولا insert ولا بريد «استلام».
 *   ② ?resume=… (يحتاج تعديل) يُبرز الحقول المطلوبة بالاسم ويُعلّم خطوتها.
 *
 * ⚠️ لا شيء يلمس الإنتاج: مكتبة Supabase مُستبدَلة بكعب يسجّل كل نداء.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveChromiumExecutable } from './chromium-path.mjs';
const { chromium } = await import('../../node_modules/playwright/index.mjs');

const BASE = process.env.BASE || 'http://127.0.0.1:8812';
const SHOTS = process.env.REG_SHOTS || path.join(os.tmpdir(), 'aldeyabi-register-update');
fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const T = (n, ok, d) => { results.push([n, !!ok, d || '']); };

const ROW = {
  id: 'DG-UPD123', status: 'approved', legal_name_ar: 'مؤسسة الريان للتوريدات', city: 'الرياض', phone: '0112345678',
  commercial_reg: '1010987654', vat_number: '310987654300003', iban: 'SA0380000000608010167519',
  account_holder: 'مؤسسة الريان للتوريدات', bank_name: 'الراجحي', contact_name: 'محمد', contact_mobile: '0500000000',
  contact_email: 'm@rayan.sa', business_description: 'توريد', sectors: ['الكهرباء والإنارة'], rep_name: 'محمد',
  rep_title: 'مدير', rep_id_number: '1000000000',
  doc_paths: { cr: 'DG-UPD123/cr/a.pdf', vat: 'DG-UPD123/vat/a.pdf', gosi: 'DG-UPD123/gosi/a.pdf',
               chamber: 'DG-UPD123/chamber/a.pdf', natl_addr: 'DG-UPD123/natl_addr/a.pdf', iban_cert: 'DG-UPD123/iban_cert/a.pdf' },
};
const fakeSB = (mode) => `window.__rpc = [];
window.supabase = { createClient: () => {
  const q = { select(){return q}, eq(){return q}, limit(){return q}, order(){return q},
    maybeSingle(){return Promise.resolve({data:null,error:null})},
    then(res){return Promise.resolve({data:[],error:null}).then(res)} };
  const ROW = ${JSON.stringify(ROW)};
  return { from: () => ({ ...q, insert: (row) => { window.__rpc.push({fn:'INSERT', args: row}); return Promise.resolve({error:null}); } }),
    rpc: (fn, args) => { window.__rpc.push({fn, args});
      if (fn === 'get_registration_for_update') return Promise.resolve({ data: Object.assign({}, ROW,
          { update_notes: JSON.stringify({ general: 'نرجو تحديث الآيبان بعد تغيير البنك', keys: ['iban','bank_name','contact_mobile'], fields: ['iban_cert'] }) }), error: null });
      if (fn === 'get_registration_for_resume') return Promise.resolve({ data: Object.assign({}, ROW, { status: 'needs_revision',
          revision_token: 'tok-resume-1234', review_notes: JSON.stringify({ general: 'صحّحوا الجوال', keys: ['contact_mobile'] }) }), error: null });
      return Promise.resolve({ data: null, error: null }); },
    storage: { from: () => ({}) } };
} };`;

const ep = resolveChromiumExecutable();
const browser = await chromium.launch(ep ? { headless: true, executablePath: ep } : { headless: true });

async function open(url, mode, viewport) {
  const ctx = await browser.newContext({ viewport: viewport || { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errs = [], csp = [], notify = [];
  page.on('pageerror', e => errs.push(String(e)));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  await ctx.route(/supabase\.co|cdn\.jsdelivr\.net|unpkg\.com/, r => r.abort());
  await ctx.route('**/lib/supabase.min.js', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: fakeSB(mode) }));
  await ctx.route('**/api/ai', r => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"off"}' }));
  await ctx.route('**/api/reg-doc**', r => { const u = new URL(r.request().url());
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, path: `${u.searchParams.get('reg_id')}/${u.searchParams.get('doc')}/NEW.png` }) }); });
  await ctx.route('**/api/notify', r => { notify.push(r.request().postData()); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); });
  await page.goto(`${BASE}${url}`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!document.getElementById('resume-banner'), null, { timeout: 15000 });
  return { ctx, page, errs, csp, notify };
}

/* ═══ ① وضع التحديث ═══ */
{
  const { ctx, page, errs, csp, notify } = await open('/register.html?update=DG-UPD123&t=' + 'a'.repeat(64), 'update');
  const s = await page.evaluate(() => ({
    rpc: window.__rpc.map(x => x.fn),
    banner: document.getElementById('resume-banner').textContent.replace(/\s+/g, ' '),
    iban: document.getElementById('f-iban').value, city: document.getElementById('f-city').value,
    flagged: [...document.querySelectorAll('.field-flag')].map(b => b.querySelector('input,select,textarea')?.id),
    stepFlag: [...document.querySelectorAll('.step-item.revision-flag')].length,
    locked: document.querySelectorAll('[data-locked]').length,
    ibanCard: document.getElementById('dc-iban_cert')?.classList.contains('revision-needed') }));
  T('يقرأ بدالّة التحديث لا الاستئناف', s.rpc.includes('get_registration_for_update') && !s.rpc.includes('get_registration_for_resume'), s.rpc.join(','));
  T('الشريط يقول إنّه تحديث وإنّ المعتمد سارٍ', /طلب تحديث بياناتكم المعتمدة/.test(s.banner) && /سارية كما هي/.test(s.banner), s.banner.slice(0, 160));
  T('الشريط يسمّي الحقول المطلوبة بأسمائها في النموذج', /الآيبان/.test(s.banner) && /الجوال|جوال/.test(s.banner), s.banner.slice(0, 260));
  T('البيانات المعتمدة مُعبّأة', s.iban === 'SA0380000000608010167519' && s.city === 'الرياض');
  T('الحقول المطلوبة الثلاثة مُبرَزة', ['f-iban','f-bank-name','f-con-mobile'].every(id => s.flagged.includes(id)) && s.flagged.length === 3, JSON.stringify(s.flagged));
  T('وخطوتاها معلَّمتان في شريط الخطوات', s.stepFlag >= 2, `${s.stepFlag}`);
  T('كل وثيقة قابلة للاستبدال في التحديث (لا قفل)', s.locked === 0, `locked=${s.locked}`);
  T('والوثيقة المطلوبة معلَّمة «يحتاج إعادة رفع»', s.ibanCard === true);

  await page.evaluate(() => goStep(2));
  await page.screenshot({ path: path.join(SHOTS, '1-update-mode-step2.png') });
  await page.fill('#f-iban', 'SA4420000001234567891234');
  const blocked = await page.evaluate(async () => {
    document.querySelectorAll('.comp-chk').forEach(c => { c.checked = true; });
    window.__toasts = []; const _t = window.toast; window.toast = (k, m) => { window.__toasts.push(k + ':' + m); return _t(k, m); };
    await submitForm(); window.toast = _t;
    return { fns: window.__rpc.map(x => x.fn), toasts: window.__toasts };
  });
  T('الوثيقة المطلوبة إلزامية قبل الإرسال', !blocked.fns.includes('submit_registration_update') && blocked.toasts.some(x => /شهادة الآيبان/.test(x)), JSON.stringify(blocked.toasts));
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await page.setInputFiles('#fi-iban_cert', { name: 'iban.png', mimeType: 'image/png', buffer: PNG });
  const sub = await page.evaluate(async () => {
    document.querySelectorAll('.comp-chk').forEach(c => { c.checked = true; });
    window.__toasts = []; const _t = window.toast; window.toast = (k, m) => { window.__toasts.push(k + ':' + m); return _t(k, m); };
    await submitForm();
    const call = window.__rpc.find(x => x.fn === 'submit_registration_update');
    return { fns: window.__rpc.map(x => x.fn), id: call?.args?.p_id, tok: call?.args?.p_token?.length,
      iban: call?.args?.p_data?.iban, docs: Object.keys(call?.args?.p_data?.doc_paths || {}).length, ibanDoc: call?.args?.p_data?.doc_paths?.iban_cert,
      success: getComputedStyle(document.getElementById('success-screen')).display !== 'none',
      sub: document.querySelector('#success-screen .success-sub')?.textContent || '', toasts: window.__toasts };
  });
  T('الإرسال عبر submit_registration_update', sub.fns.includes('submit_registration_update') && sub.id === 'DG-UPD123' && sub.tok === 64, JSON.stringify(sub.fns));
  T('ولا resubmit ولا إدراج طلب جديد', !sub.fns.includes('resubmit_registration') && !sub.fns.includes('INSERT'));
  T('القيمة الجديدة في الحمولة، والوثائق المعتمدة محفوظة فيها', sub.iban === 'SA4420000001234567891234' && sub.docs === 6, JSON.stringify(sub));
  T('والوثيقة الجديدة بمسار جديد (المعتمدة لا تُستبدَل قبل القبول)', sub.ibanDoc === 'DG-UPD123/iban_cert/NEW.png', sub.ibanDoc);
  T('لا بريد «تم الاستلام» لتحديث مورّد معتمد', notify.length === 0, `notify=${notify.length}`);
  T('رسالة النجاح تقول إنّ المعتمد سارٍ حتى المراجعة', sub.success && /سارية حتى يُعتمد/.test(sub.sub), sub.sub);
  T('صفر خطأ صفحة · صفر CSP (التحديث)', errs.length === 0 && csp.length === 0, errs.concat(csp).join(' | ').slice(0, 200));
  await ctx.close();
}

/* ═══ ② الإعادة للتعديل على مستوى الحقل ═══ */
{
  const { ctx, page, errs, csp } = await open('/register.html?resume=DG-UPD123&t=tok-resume-1234', 'resume', { width: 393, height: 852 });
  const s = await page.evaluate(() => ({
    rpc: window.__rpc.map(x => x.fn),
    flagged: [...document.querySelectorAll('.field-flag')].map(b => b.querySelector('input,select,textarea')?.id),
    banner: document.getElementById('resume-banner').textContent.replace(/\s+/g, ' '),
    locked: document.querySelectorAll('[data-locked]').length,
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  T('الإعادة للتعديل تقرأ بدالّة الاستئناف', s.rpc.includes('get_registration_for_resume') && !s.rpc.includes('get_registration_for_update'));
  T('الحقل المطلوب وحده مُبرَز', s.flagged.length === 1 && s.flagged[0] === 'f-con-mobile', JSON.stringify(s.flagged));
  T('والشريط يسمّيه', /الحقول المطلوبة/.test(s.banner), s.banner.slice(0, 200));
  T('وثائق الإعادة غير المطلوبة تبقى مقفلة (السلوك القائم)', s.locked === 6, `locked=${s.locked}`);
  await page.evaluate(() => goStep(3));
  await page.screenshot({ path: path.join(SHOTS, '2-resume-field-flag-mobile.png') });
  T('الجوال: بلا انزلاق أفقيّ', s.sw <= s.cw, `${s.sw}/${s.cw}`);
  T('صفر خطأ صفحة · صفر CSP (الإعادة)', errs.length === 0 && csp.length === 0, errs.concat(csp).join(' | ').slice(0, 200));
  await ctx.close();
}

await browser.close();
let fail = 0;
for (const [n, ok, d] of results) { console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : '  — ' + d}`); if (!ok) fail++; }
console.log(`\n${results.length - fail}/${results.length} — لقطات: ${SHOTS}`);
process.exit(fail ? 1 : 0);
