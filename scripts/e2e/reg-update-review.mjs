/* فحص متصفّح تحت **CSP الإنتاج** لدورة «تحديث بيانات المورّد المعتمد» في شاشة المراجعة
 * (index.html) — 2026-12-12. النقرات حقيقية، والقاعدة مُقلَّدة بكعب يسجّل كل نداء:
 *   ① طلب معتمد ⇒ زرّ «طلب تحديث» ⇒ لوحة (وثائق + حقول + رسالة) ⇒ request_registration_update
 *      بالملاحظات + بريد update_requested + نسخ الرابط.
 *   ② تحديث مُرسَل ⇒ لوحة فروق بخانة قبول لكل تغيير ⇒ إلغاء أحدها ⇒ قبول (بإقرار بنكيّ)
 *      ⇒ apply_registration_update بالمحدَّد وحده ⇒ بطاقة المورّد تُحدَّث بأعمدتها، والاسم لا يُمسّ.
 *   ③ الرفض بلا سبب يُمنَع، وبسببه يمرّ.
 *   ④ الإعادة للتعديل تحمل الحقول بعينها المُحدَّدة من الفحوص الساقطة.
 * التشغيل: node scripts/csp-preview-server.mjs &  ثمّ  node scripts/e2e/reg-update-review.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveChromiumExecutable } from './chromium-path.mjs';
import { blockSupabase, enterApp } from './app-boot.mjs';
const { chromium } = await import('../../node_modules/playwright/index.mjs');

const BASE = process.env.BASE || 'http://127.0.0.1:8812';
const SHOTS = process.env.REGUPD_SHOTS || path.join(os.tmpdir(), 'aldeyabi-reg-update');
fs.mkdirSync(SHOTS, { recursive: true });
const results = []; const T = (n, ok, d) => { results.push([n, !!ok, d || '']); };

const ep = resolveChromiumExecutable();
const browser = await chromium.launch(ep ? { headless: true, executablePath: ep } : { headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errs = [], csp = [], notify = [], dialogs = [];
page.on('pageerror', e => errs.push(String(e)));
page.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
await blockSupabase(page);
await page.route('**/api/notify', r => { notify.push(r.request().postDataJSON()); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"sent":true}' }); });
await page.goto(`${BASE}/index.html`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof window.openRegDetail === 'function');
await enterApp(page);

const install = (row) => page.evaluate((row) => {
  window.__reg = row; window.__rpc = []; window.__supUpd = [];
  STATE.currentUser = { username: 'Abdullah', role: 'admin', permissions: {} };
  STATE.suppliers = [{ id: 'SUP-1', name: row.legal_name_ar, commercial_reg: row.commercial_reg }];
  const sup = { id: 'SUP-1', name: row.legal_name_ar, commercial_reg: row.commercial_reg, iban: row.iban };
  const q = (name) => {
    const o = { _eq: {}, _upd: null,
      select(){ return o; }, eq(c, v){ o._eq[c] = v; return o; }, limit(){ return o; }, order(){ return o; },
      update(p){ o._upd = p; return o; },
      maybeSingle(){ return Promise.resolve({ data: name === 'proc_supplier_registrations' ? window.__reg : null, error: null }); },
      then(res){
        if (o._upd && name === 'proc_suppliers') window.__supUpd.push({ id: o._eq.id, patch: o._upd });
        const data = name === 'proc_suppliers' ? [sup] : [];
        return Promise.resolve({ data, error: null }).then(res);
      } };
    return o;
  };
  CLOUD = { enabled: true, client: { from: q,
    rpc: (fn, args) => { window.__rpc.push({ fn, args });
      if (fn === 'request_registration_update') { window.__reg = Object.assign({}, window.__reg,
          { update_status: 'requested', update_token: 't'.repeat(64), update_notes: JSON.stringify(args.p_notes), update_requested_at: new Date().toISOString(), update_requested_by: 'Abdullah' });
        return Promise.resolve({ data: { ok: true, token: 't'.repeat(64) }, error: null }); }
      if (fn === 'apply_registration_update') { const vals = {}; args.p_keys.forEach(k => vals[k] = window.__reg.pending_update[k]);
        window.__reg = Object.assign({}, window.__reg, vals, { update_status: null, pending_update: null });
        return Promise.resolve({ data: { ok: true, applied: args.p_keys, values: vals }, error: null }); }
      if (fn === 'reject_registration_update') { window.__reg = Object.assign({}, window.__reg, { update_status: null, pending_update: null });
        return Promise.resolve({ data: null, error: null }); }
      return Promise.resolve({ data: null, error: null }); },
    auth: { getSession: () => Promise.resolve({ data: { session: { access_token: 'x' } } }) } } };
  openRegDetail(JSON.stringify(row));
}, row);

const BASE_ROW = { id: 'DG-AP0001', status: 'approved', legal_name_ar: 'مؤسسة الريان للتوريدات', commercial_reg: '1010987654',
  vat_number: '310987654300003', iban: 'SA0380000000608010167519', account_holder: 'مؤسسة الريان للتوريدات', bank_name: 'الراجحي',
  city: 'الرياض', phone: '0112345678', contact_name: 'محمد', contact_mobile: '0500000000', business_description: 'توريد',
  sectors: ['الكهرباء والإنارة'], rep_name: 'محمد', cr_expiry_date: '2028-01-01',
  doc_paths: { cr: 'DG-AP0001/cr/a.pdf', vat: 'DG-AP0001/vat/a.pdf', gosi: 'DG-AP0001/gosi/a.pdf', chamber: 'DG-AP0001/chamber/a.pdf',
               natl_addr: 'DG-AP0001/natl_addr/a.pdf', iban_cert: 'DG-AP0001/iban_cert/a.pdf' } };

/* ═══ ① طلب التحديث ═══ */
await install(BASE_ROW);
const btn = page.locator('#reg-detail-actions button', { hasText: 'طلب تحديث بيانات من المورّد' });
T('زرّ «طلب تحديث» يظهر للطلب المعتمد', await btn.count() === 1);
await btn.click();
T('ولوحته تُفتح بنقرة', await page.locator('#update-panel').isVisible());
await page.check('#update-panel .upd-doc-cb[value="iban_cert"]');
await page.selectOption('#update-panel .reg-key-add', 'iban');
await page.selectOption('#update-panel .reg-key-add', 'bank_name');
await page.fill('#upd-note', 'غيّرنا البنك؟ نرجو التحديث');
await page.screenshot({ path: path.join(SHOTS, '1-request-panel.png') });
await page.click('#upd-send');
await page.waitForFunction(() => window.__rpc.some(x => x.fn === 'request_registration_update'));
await page.waitForTimeout(300);
const req = await page.evaluate(() => window.__rpc.find(x => x.fn === 'request_registration_update').args);
T('request_registration_update بالوثيقة والحقول والرسالة', req.p_id === 'DG-AP0001' && req.p_notes.fields.join() === 'iban_cert'
  && req.p_notes.keys.join() === 'iban,bank_name' && /غيّرنا البنك/.test(req.p_notes.general), JSON.stringify(req));
T('وبريد update_requested للمورّد', notify.some(n => n && n.event === 'update_requested' && n.id === 'DG-AP0001'), JSON.stringify(notify));
await page.waitForFunction(() => !!document.getElementById('reg-update-requested'), null, { timeout: 5000 }).catch(() => {});
const reqBanner = await page.evaluate(() => document.getElementById('reg-update-requested')?.textContent.replace(/\s+/g, ' ') || '');
T('بعد الإرسال: شريط «بانتظار المورّد» يسمّي المطلوب', /بانتظار المورّد/.test(reqBanner) && /شهادة الآيبان/.test(reqBanner) && /الآيبان/.test(reqBanner), reqBanner.slice(0, 200));

/* ═══ ② مراجعة تحديث مُرسَل ═══ */
await install(Object.assign({}, BASE_ROW, { update_status: 'submitted', update_submitted_at: '2026-12-12T09:00:00Z',
  pending_update: Object.assign({}, BASE_ROW, { iban: 'SA4420000001234567891234', bank_name: 'الأهلي', contact_mobile: '0555555555', legal_name_ar: 'اسم مختلف',
    doc_paths: Object.assign({}, BASE_ROW.doc_paths, { iban_cert: 'DG-AP0001/iban_cert/NEW.pdf' }) }) }));
const rows = await page.evaluate(() => [...document.querySelectorAll('#reg-pending-update .upd-accept-cb')].map(c => c.value));
T('لوحة الفروق: خانة لكل تغيير فعليّ', rows.sort().join() === ['bank_name','contact_mobile','doc_paths','iban','legal_name_ar'].sort().join(), rows.join());
T('ولا زرّ «طلب تحديث» فوق تحديث لم يُراجَع', await page.locator('#reg-detail-actions button', { hasText: 'طلب تحديث' }).count() === 0);
await page.screenshot({ path: path.join(SHOTS, '2-pending-diff.png') });
await page.uncheck('#reg-pending-update .upd-accept-cb[value="contact_mobile"]');
await page.click('#upd-apply');
await page.waitForFunction(() => window.__rpc.some(x => x.fn === 'apply_registration_update'));
await page.waitForTimeout(400);
const ap = await page.evaluate(() => ({ keys: window.__rpc.find(x => x.fn === 'apply_registration_update').args.p_keys, sup: window.__supUpd }));
T('قبول البيانات البنكية سبقه إقرار صريح', dialogs.some(m => /البيانات البنكية/.test(m)), JSON.stringify(dialogs));
T('apply بالمحدَّد وحده (الجوال المُلغى لا يُرسَل)', !ap.keys.includes('contact_mobile') && ap.keys.includes('iban') && ap.keys.includes('doc_paths'), ap.keys.join());
const patch = (ap.sup[0] || {}).patch || {};
T('بطاقة المورّد تُحدَّث بأعمدتها', ap.sup.length === 1 && ap.sup[0].id === 'SUP-1' && patch.iban === 'SA4420000001234567891234' && patch.bank_name === 'الأهلي', JSON.stringify(ap.sup));
T('والاسم لا يُمسّ على البطاقة ولو قُبل في الطلب', !('name' in patch) && !('legal_name_ar' in patch));
T('والجوال غير المقبول لا يصل البطاقة', !('mobile' in patch));

/* ═══ ③ الرفض ═══ */
await install(Object.assign({}, BASE_ROW, { update_status: 'submitted', pending_update: Object.assign({}, BASE_ROW, { city: 'تبوك' }) }));
await page.click('#reg-pending-update button:has-text("رفض التحديث")');
await page.waitForTimeout(200);
const rejectedEmpty = await page.evaluate(() => window.__rpc.some(x => x.fn === 'reject_registration_update'));
T('الرفض بلا سبب يُمنَع', !rejectedEmpty);
if (!rejectedEmpty) {
  await page.fill('#upd-reject-reason', 'المدينة لا تطابق العنوان الوطني');
  await page.click('#reg-pending-update button:has-text("رفض التحديث")');
  await page.waitForFunction(() => window.__rpc.some(x => x.fn === 'reject_registration_update'));
  T('وبسببه يمرّ', await page.evaluate(() => window.__rpc.find(x => x.fn === 'reject_registration_update').args.p_reason === 'المدينة لا تطابق العنوان الوطني'));
} else T('وبسببه يمرّ', false, 'تُخطّي: الرفض مرّ بلا سبب');

/* ═══ ④ الإعادة للتعديل بالحقول ═══ */
await install(Object.assign({}, BASE_ROW, { status: 'pending', iban: 'SA0380000000608010167591', contact_mobile: '' }));
await page.click('#reg-detail-actions button:has-text("إعادة للتعديل")');
const picked = await page.evaluate(() => [...document.querySelectorAll('#revision-panel .rev-key-cb:checked')].map(c => c.value));
T('الإعادة للتعديل: الحقول بعينها مُحدَّدة من الفحوص', picked.includes('iban') && picked.includes('contact_mobile'), picked.join());
await page.screenshot({ path: path.join(SHOTS, '3-revision-keys.png') });

/* ═══ ⑤ طابور المراجعة ═══ */
await page.setViewportSize({ width: 1280, height: 900 });
const q5 = await page.evaluate(async () => {
  closeRegDetail?.();
  const day = 86400000, now = Date.now();
  const rows = [
    { id:'DG-OLD001', legal_name_ar:'مورّد قديم', status:'pending', submitted_at:new Date(now - 9*day).toISOString(), doc_paths:{cr:1,vat:1,gosi:1,chamber:1,natl_addr:1,iban_cert:1} },
    { id:'DG-MID001', legal_name_ar:'مورّد بنقص', status:'pending', submitted_at:new Date(now - 4*day).toISOString(), doc_paths:{cr:1,vat:1} },
    { id:'DG-UPD001', legal_name_ar:'مورّد معتمد', status:'approved', submitted_at:'2026-01-01T00:00:00Z', update_status:'submitted', update_submitted_at:new Date(now - day).toISOString(), doc_paths:{cr:1} },
  ];
  window.__regQ = [];
  CLOUD = { enabled: true, client: { from: () => { const o = { _eq:{}, _ord:null, _cols:'',
    select(c, opt){ o._cols = c; o._head = opt && opt.head; return o; }, order(c, a){ o._ord = [c, a.ascending]; return o; }, range(){ return o; },
    eq(c, v){ o._eq[c] = v; return o; }, or(){ return o; }, limit(){ return o; },
    then(res){ window.__regQ.push({ eq:{...o._eq}, ord:o._ord, cols:o._cols });
      let d = rows.filter(r => Object.entries(o._eq).every(([k, v]) => r[k] === v));
      return Promise.resolve({ data: o._head ? null : d, count: d.length, error: null }).then(res); } }; return o; } } };
  document.getElementById('reg-filter').value = 'pending';
  await loadRegistrations(1);
  await new Promise(r => setTimeout(r, 300));
  const trs = [...document.querySelectorAll('#reg-tbody tr')];
  const ordP = window.__regQ.find(q => q.eq.status === 'pending' && q.ord)?.ord;
  document.getElementById('reg-filter').value = 'update_submitted';
  await loadRegistrations(1);
  await new Promise(r => setTimeout(r, 300));
  return { ordP, ages: trs.map(tr => tr.querySelector('.reg-age')?.textContent), short: trs.map(tr => !!tr.querySelector('.reg-docs-short')),
    upd: document.querySelectorAll('#reg-tbody .reg-upd-chip').length,
    updQ: window.__regQ.find(q => q.eq.update_status === 'submitted' && q.ord),
    badge: document.getElementById('count-regs')?.textContent };
});
T('الطابور المعلّق يُطلب بالأقدم أولاً', q5.ordP && q5.ordP[0] === 'submitted_at' && q5.ordP[1] === true, JSON.stringify(q5.ordP));
T('عمر الطلب في كل صفّ', q5.ages.every(Boolean) && /9 أيام/.test(q5.ages[0]), JSON.stringify(q5.ages));
T('نقص الوثائق الإلزامية معلَّم أحمر', q5.short[0] === false && q5.short[1] === true, JSON.stringify(q5.short));
T('مرشّح «تحديثات بانتظارك» يطلب update_status=submitted ويُظهر الشارة', !!q5.updQ && q5.upd === 1, JSON.stringify(q5.updQ));
T('شارة القائمة الجانبية = معلّق + تحديثات', q5.badge === '3', q5.badge);
await page.evaluate(() => { document.getElementById('reg-filter').value = 'pending'; return loadRegistrations(1); });
await page.waitForTimeout(300);
await page.evaluate(() => navigate && navigate('registrations'));
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(SHOTS, '5-queue.png') });

/* ═══ الجوال ═══ */
await page.setViewportSize({ width: 393, height: 852 });
await install(Object.assign({}, BASE_ROW, { update_status: 'submitted', pending_update: Object.assign({}, BASE_ROW, { iban: 'SA4420000001234567891234' }) }));
const mv = await page.evaluate(() => { const m = document.getElementById('modal-reg-detail'); return { over: m.scrollWidth - m.clientWidth,
  h: Math.round(document.getElementById('upd-apply').getBoundingClientRect().height) }; });
T('الجوال: لوحة الفروق بلا انزلاق وزرّ القبول هدف لمس', mv.over <= 0 && mv.h >= 40, JSON.stringify(mv));
await page.screenshot({ path: path.join(SHOTS, '4-mobile-diff.png') });

T('لا إشعار يطبع «undefined»', !(await page.evaluate(() => /undefined/.test(document.getElementById('toast-container')?.textContent || ''))));
T('صفر خطأ صفحة', errs.length === 0, errs.join(' | ').slice(0, 300));
T('صفر انتهاك CSP', csp.length === 0, csp.join(' | ').slice(0, 300));
await browser.close();
let fail = 0;
for (const [n, ok, d] of results) { console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : '  — ' + d}`); if (!ok) fail++; }
console.log(`\n${results.length - fail}/${results.length} — لقطات: ${SHOTS}`);
process.exit(fail ? 1 : 0);
