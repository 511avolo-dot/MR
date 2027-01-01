/**
 * تأكيدات حارس الملفات المرفوعة (functions/api/_file-guard.js)
 * ════════════════════════════════════════════════════════════════════════════
 * يحمي مسار رفع المورّد الخارجي (/api/portal-supplier-doc) ومسارَي الموظّفين
 * (/api/portal-quote و/api/portal-doc)، ونقطة وثائق تسجيل الموردين في النظام 1
 * (/api/reg-doc). أي تراجع في الحارس يُفشِل الـCI.
 *
 * التشغيل:  node db/portal-tests/file-guard.test.mjs        (خروج غير صفري عند أي فشل)
 */
import { inspectUpload } from '../../functions/api/_file-guard.js';

const B = (...parts) => {
  const b = Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const pad = (n) => 'x'.repeat(n);

const cases = [
  // ── يجب أن تُقبَل: مستندات سليمة ──────────────────────────────────────────
  ['PDF سليم', true, B(
    '%PDF-1.7\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n',
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n',
    'stream\n' + pad(400) + '\nendstream\nxref\ntrailer<</Root 1 0 R>>\nstartxref\n0\n%%EOF\n')],
  ['JPEG سليم', true, B([0xff, 0xd8, 0xff, 0xe0], pad(500), [0xff, 0xd9])],
  ['PNG سليم', true, B([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13],
    'IHDR', pad(400), 'IEND', [0xae, 0x42, 0x60, 0x82])],

  // ── يجب أن تُرفَض: ناقلات هجوم ────────────────────────────────────────────
  ['PDF بجافاسكربت (OpenAction)', false,
    B('%PDF-1.7\n1 0 obj<</Type/Catalog/OpenAction<</S/JavaScript/JS(app.alert(1))>>>>endobj\n' + pad(300) + '\n%%EOF\n')],
  ['PDF بجافاسكربت مُخفّى بترميز #xx', false,
    B('%PDF-1.7\n1 0 obj<</Type/Catalog/Open#41ction<</S/#4Aava#53cript/JS(x)>>>>endobj\n' + pad(300) + '\n%%EOF\n')],
  ['PDF بمرفق مضمّن (EmbeddedFile)', false,
    B('%PDF-1.4\n1 0 obj<</Type/Filespec/EF<</F 2 0 R>>/EmbeddedFile>>endobj\n' + pad(300) + '\n%%EOF\n')],
  ['PDF بتشغيل خارجي (Launch)', false,
    B('%PDF-1.4\n1 0 obj<</A<</S/Launch/F(cmd.exe)>>>>endobj\n' + pad(300) + '\n%%EOF\n')],
  ['PDF مبتور (بلا %%EOF)', false, B('%PDF-1.4\n' + pad(400))],
  ['HTML متنكّر باسم PDF', false, B('<!DOCTYPE html><html><script>fetch("/x")</script></html>' + pad(200))],
  ['JPEG + PHP ملحق (polyglot)', false,
    B([0xff, 0xd8, 0xff, 0xe0], pad(300), [0xff, 0xd9], '<?php system($_GET["c"]); ?>')],
  ['JPEG ببيانات ملحقة بعد النهاية', false,
    B([0xff, 0xd8, 0xff, 0xe0], pad(300), [0xff, 0xd9], pad(500))],
  ['PNG ببيانات ملحقة بعد IEND', false,
    B([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13], 'IHDR', pad(200),
      'IEND', [0xae, 0x42, 0x60, 0x82], pad(500))],
  ['SVG (سكربت داخلي)', false, B('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>' + pad(200))],
  ['ZIP', false, B([0x50, 0x4b, 0x03, 0x04], pad(300))],
  ['تنفيذي Windows (MZ)', false, B([0x4d, 0x5a, 0x90, 0x00], pad(300))],
  ['ملف يتجاوز 10 ميجابايت', false, B('%PDF-1.4\n', pad(11 * 1024 * 1024), '%%EOF')],
  ['ملف صغير جداً', false, B('%PDF')],
  ['ملف فارغ', false, B('')],
];

let failed = 0;
for (const [name, expectOk, buf] of cases) {
  const r = inspectUpload(buf);
  const pass = r.ok === expectOk;
  if (!pass) failed++;
  console.log(`${pass ? '✓' : '✗ FAIL'}  ${name.padEnd(34)} ${r.ok ? 'قُبِل [' + r.ext + ']' : 'رُفض: ' + r.error.slice(0, 52)}`);
}

if (failed) {
  console.error(`\n❌ حارس الملفات: ${failed} حالة مخالفة للمتوقّع`);
  process.exit(1);
}
console.log(`\n✅ حارس الملفات: ${cases.length}/${cases.length} PASS`);

/* ── تأكيدات نقطة رفع وثائق تسجيل الموردين (نظام 1) ─────────────────────────
   لا تُلامس الشبكة: كل هذه الحالات تُرفض قبل أي اتصال بالتخزين. */
const { onRequestPost: regDocPost } = await import('../../functions/api/reg-doc.js');

const REQ = (qs, body, headers = {}) => new Request(`https://suppliers.aldeyabi.com/api/reg-doc${qs}`, {
  method: 'POST', body,
  headers: { origin: 'https://suppliers.aldeyabi.com', host: 'suppliers.aldeyabi.com', ...headers },
});
const ENV_OK  = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' };
const ENV_OFF = { SUPABASE_URL: 'https://x.supabase.co' };
const goodPdfBuf = Buffer.from('%PDF-1.4\n' + pad(300) + '\n%%EOF\n', 'latin1');
const evilPdfBuf = Buffer.from('%PDF-1.4\n/OpenAction<</S/JavaScript/JS(x)>>\n' + pad(300) + '\n%%EOF\n', 'latin1');

const epCases = [
  ['أصل مختلف (cross-origin) يُرفض', 403, ENV_OK, '?reg_id=DG-ABC123&doc=cr', goodPdfBuf,
    { origin: 'https://evil.example', host: 'suppliers.aldeyabi.com' }],
  ['بلا إعداد خادم ⇒ 503', 503, ENV_OFF, '?reg_id=DG-ABC123&doc=cr', goodPdfBuf, {}],
  ['رقم تسجيل غير صالح', 400, ENV_OK, '?reg_id=../../etc&doc=cr', goodPdfBuf, {}],
  ['نوع وثيقة غير صالح (اجتياز مسار)', 400, ENV_OK, '?reg_id=DG-ABC123&doc=../x', goodPdfBuf, {}],
  // SEC-06: نوع سليم الصيغة لكنه خارج القائمة البيضاء المغلقة ⇒ يُرفض (يختبر الـallowlist لا الـregex)
  ['نوع وثيقة خارج القائمة البيضاء (passport)', 400, ENV_OK, '?reg_id=DG-ABC123&doc=passport', goodPdfBuf, {}],
  ['PDF بمحتوى نشِط يُرفض', 400, ENV_OK, '?reg_id=DG-ABC123&doc=cr', evilPdfBuf, {}],
];
for (const [name, expect, env, qs, body, hdr] of epCases) {
  const res = await regDocPost({ request: REQ(qs, body, hdr), env });
  const pass = res.status === expect;
  if (!pass) failed++;
  console.log(`${pass ? '✓' : '✗ FAIL'}  ${name.padEnd(34)} HTTP ${res.status} (المتوقّع ${expect})`);
}
// ── مسار الرفع الناجح: تأكيد أنّه POST واحد لكائن عشوائي بلا list/DELETE (SEC-06: لا حذف مُتلِف) ──
{
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), method: (opts.method || 'GET').toUpperCase() });
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  let ok = true;
  try {
    const res = await regDocPost({ request: REQ('?reg_id=DG-ABC123&doc=cr', goodPdfBuf, {}), env: ENV_OK });
    const body = await res.json().catch(() => ({}));
    const posts = calls.filter(c => c.method === 'POST');
    const listCalls = calls.filter(c => /\/storage\/v1\/object\/list\//.test(c.url));
    const deleteCalls = calls.filter(c => c.method === 'DELETE');
    const uploadOk = res.status === 200 && body.path && posts.length === 1;
    const noDestruct = listCalls.length === 0 && deleteCalls.length === 0;
    ok = uploadOk && noDestruct;
    console.log(`${ok ? '✓' : '✗ FAIL'}  رفع ناجح = POST واحد بلا list/DELETE      status ${res.status}, posts ${posts.length}, list ${listCalls.length}, del ${deleteCalls.length}`);
  } finally {
    globalThis.fetch = realFetch;
  }
  if (!ok) failed++;
}

if (failed) { console.error('\n❌ فشل في تأكيدات نقطة الرفع'); process.exit(1); }
const epTotal = epCases.length + 1;   // +1 = تأكيد مسار الرفع الناجح
console.log(`\n✅ نقطة /api/reg-doc: ${epTotal}/${epTotal} PASS`);

/* ── تأكيدات نقطة تجديد وثائق المورّد (/api/doc-renew) ──────────────────────
   قرار المالك (2026-09-07): المستند المنتهي يُتابَع ببريد فيه رابط رفع خاصّ،
   والنسخة الجديدة **تستبدل** القديمة بتاريخها الجديد. الحرّاس المُختبَرة هنا:
   صلاحية الموظّف · توقيع الرمز · نطاق الوثائق داخل الرمز · إلزام التاريخ
   وصلاحيته · حارس الملفات · وأن الاستبدال **منطقيّ بلا أي حذف**. */
const dr = await import('../../functions/api/doc-renew.js');

const DR_ENV = {
  SUPABASE_URL: 'https://x.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
  SUPABASE_ANON_KEY: 'anon-key',
  RESEND_API_KEY: 're_test',
  DOC_RENEW_SECRET: 'unit-test-secret',
  PUBLIC_ORIGIN: 'https://suppliers.aldeyabi.com',
  SUPPLIER_DOCS: null,   // يُضبط في اختبار الرفع
};
const DR_ROW = {
  id: 'DG-ABC123', legal_name_ar: 'شركة الاختبار', legal_name_en: 'Test Co',
  contact_email: 'buyer@example.com', email: 'info@example.com', status: 'approved',
  cr_expiry_date: '2020-01-01', chamber_expiry: '2030-01-01',
  doc_paths: { cr: 'DG-ABC123/cr/old.pdf', vat: 'DG-ABC123/vat/v.pdf' },
};
const DR_REQ = (qs, init = {}, headers = {}) => new Request(
  `https://suppliers.aldeyabi.com/api/doc-renew${qs}`,
  { headers: { origin: 'https://suppliers.aldeyabi.com', host: 'suppliers.aldeyabi.com', ...headers }, ...init });

/* شبكة مُقلَّدة: تصادق الموظّف · تُعيد الصفّ · تقبل Resend/PATCH/التدقيق وتسجّلها */
function drNet(opts = {}) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url), m = (o.method || 'GET').toUpperCase();
    calls.push({ url: u, method: m, body: o.body });
    if (u.includes('/auth/v1/user')) {
      const auth = (o.headers && (o.headers.Authorization || o.headers.authorization)) || '';
      return auth.includes('good-jwt')
        ? new Response(JSON.stringify({ email: 'staff@aldeyabi.com' }), { status: 200 })
        : new Response('{}', { status: 401 });
    }
    if (u.includes('/rpc/proc_has_perm')) return new Response(JSON.stringify(opts.noPerm !== true), { status: 200 });
    if (u.includes('/rest/v1/proc_supplier_registrations') && m === 'GET') {
      return new Response(JSON.stringify(opts.noRow ? [] : [opts.row || DR_ROW]), { status: 200 });
    }
    if (u.includes('api.resend.com')) {
      return new Response(JSON.stringify({ id: 'e1' }), { status: opts.mailFail ? 500 : 200 });
    }
    return new Response('{}', { status: 200 });
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}
const STAFF = { Authorization: 'Bearer good-jwt' };
let drFailed = 0, drTotal = 0;
const drT = (name, cond, extra = '') => {
  drTotal++; if (!cond) drFailed++;
  console.log(`${cond ? '✓' : '✗ FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
};

/* (أ) حرّاس إرسال الطلب */
{
  const net = drNet();
  try {
    let r = await dr.onRequestPost({ request: DR_REQ('', { method: 'POST', body: '{}' }, { origin: 'https://evil.example' }), env: DR_ENV });
    drT('أصل مختلف يُرفض عند طلب الإرسال', r.status === 403, 'HTTP ' + r.status);

    r = await dr.onRequestPost({ request: DR_REQ('', { method: 'POST', body: JSON.stringify({ reg_id: 'DG-ABC123', docs: ['cr'] }) }), env: DR_ENV });
    drT('بلا رمز جلسة موظّف ⇒ 401 (فشل مغلق)', r.status === 401, 'HTTP ' + r.status);

    r = await dr.onRequestPost({ request: DR_REQ('', { method: 'POST', body: JSON.stringify({ reg_id: '../etc', docs: ['cr'] }) }, STAFF), env: DR_ENV });
    drT('رقم تسجيل غير صالح يُرفض', r.status === 400, 'HTTP ' + r.status);

    r = await dr.onRequestPost({ request: DR_REQ('', { method: 'POST', body: JSON.stringify({ reg_id: 'DG-ABC123', docs: ['passport'] }) }, STAFF), env: DR_ENV });
    drT('نوع وثيقة خارج القائمة البيضاء يُرفض', r.status === 400, 'HTTP ' + r.status);
  } finally { net.restore(); }
}

/* موظّف بجلسة صالحة بلا صلاحية مراجعة التسجيلات: لا يراسل مورّداً */
{
  const net = drNet({ noPerm: true });
  try {
    const r = await dr.onRequestPost({ request: DR_REQ('', { method: 'POST', body: JSON.stringify({ reg_id: 'DG-ABC123', docs: ['cr'] }) }, STAFF), env: DR_ENV });
    drT('جلسة صالحة بلا صلاحية المراجعة ⇒ 403 ولا بريد', r.status === 403 && !net.calls.some(c => c.url.includes('api.resend.com')), 'HTTP ' + r.status);
  } finally { net.restore(); }
}

/* (ب) المسار الناجح: بريد واحد + رابط يحمل رمزاً موقَّعاً */
let DR_TOKEN = '';
{
  const net = drNet();
  try {
    const r = await dr.onRequestPost({
      request: DR_REQ('', { method: 'POST', body: JSON.stringify({ reg_id: 'DG-ABC123', docs: ['cr', 'chamber'] }) }, STAFF),
      env: DR_ENV });
    const body = await r.json().catch(() => ({}));
    const mail = net.calls.find(c => c.url.includes('api.resend.com'));
    const payload = mail ? JSON.parse(mail.body) : {};
    const m = /renew-doc\.html\?t=([^"<\s]+)/.exec(payload.html || '');
    DR_TOKEN = m ? decodeURIComponent(m[1]) : '';
    drT('إرسال ناجح: بريد واحد إلى بريد مسؤول التواصل',
      r.status === 200 && body.ok && body.sent_to === 'buyer@example.com' && !!mail,
      'HTTP ' + r.status);
    drT('الرابط يشير لصفحة التجديد ويحمل رمزاً موقَّعاً', !!DR_TOKEN && DR_TOKEN.split('.').length === 2);
    drT('الرابط مبنيّ على PUBLIC_ORIGIN لا على ترويسة الطلب',
      (payload.html || '').includes('https://suppliers.aldeyabi.com/renew-doc.html'));
    drT('لا حذف ولا إفراغ لأي مسار عند الإرسال',
      net.calls.every(c => c.method !== 'DELETE'));
  } finally { net.restore(); }
}

/* (ج) قراءة الرمز */
{
  const net = drNet();
  try {
    let r = await dr.onRequestGet({ request: DR_REQ('?t=' + encodeURIComponent(DR_TOKEN)), env: DR_ENV });
    const body = await r.json().catch(() => ({}));
    drT('رمز صالح يفتح البيانات المطلوبة فقط',
      r.status === 200 && body.ok && body.company === 'شركة الاختبار' && body.docs.length === 2 &&
      body.docs[0].key === 'cr' && body.docs[0].has_expiry === true &&
      !('email' in body) && !('contact_email' in body));

    const tampered = DR_TOKEN.slice(0, -3) + 'AAA';
    r = await dr.onRequestGet({ request: DR_REQ('?t=' + encodeURIComponent(tampered)), env: DR_ENV });
    drT('رمز معبوث به يُرفض (توقيع HMAC)', r.status === 403, 'HTTP ' + r.status);

    r = await dr.onRequestGet({ request: DR_REQ('?t=' + encodeURIComponent(DR_TOKEN)), env: { ...DR_ENV, DOC_RENEW_SECRET: 'other-secret' } });
    drT('رمز موقَّع بمفتاح آخر يُرفض', r.status === 403, 'HTTP ' + r.status);
  } finally { net.restore(); }
}

/* (د) الرفع: الحرّاس ثم الاستبدال المنطقيّ */
{
  const puts = [];
  const bucket = { put: async (k, b, o) => { puts.push({ key: k, ct: o && o.httpMetadata && o.httpMetadata.contentType }); } };
  const ENV_R2 = { ...DR_ENV, SUPPLIER_DOCS: bucket };
  const UP = (qs, body) => DR_REQ(qs, { method: 'POST', body });
  const tk = encodeURIComponent(DR_TOKEN);
  const net = drNet();
  try {
    let r = await dr.onRequestPost({ request: UP(`?t=${tk}&doc=vat&expiry=2030-01-01`, goodPdfBuf), env: ENV_R2 });
    drT('وثيقة خارج نطاق الرمز تُرفض', r.status === 400, 'HTTP ' + r.status);

    r = await dr.onRequestPost({ request: UP(`?t=${tk}&doc=cr`, goodPdfBuf), env: ENV_R2 });
    drT('السجل التجاري بلا تاريخ انتهاء يُرفض', r.status === 400, 'HTTP ' + r.status);

    r = await dr.onRequestPost({ request: UP(`?t=${tk}&doc=cr&expiry=2020-01-01`, goodPdfBuf), env: ENV_R2 });
    drT('تاريخ انتهاء ماضٍ يُرفض', r.status === 400, 'HTTP ' + r.status);

    r = await dr.onRequestPost({ request: UP(`?t=${tk}&doc=cr&expiry=2030-01-01`, evilPdfBuf), env: ENV_R2 });
    drT('PDF بمحتوى نشِط يُرفض عند التجديد', r.status === 400, 'HTTP ' + r.status);

    const before = net.calls.length;
    r = await dr.onRequestPost({ request: UP(`?t=${tk}&doc=cr&expiry=2030-06-30`, goodPdfBuf), env: ENV_R2 });
    const body = await r.json().catch(() => ({}));
    const after = net.calls.slice(before);
    const patch = after.find(c => c.method === 'PATCH');
    const patched = patch ? JSON.parse(patch.body) : {};
    // ⚠️ يوجد الآن نداءان لسجلّ التدقيق: عدّ السقف (GET) ثمّ القيد نفسه (POST)
    const auditCall = after.find(c => c.url.includes('proc_audit_log') && c.method === 'POST');
    const audited = auditCall ? JSON.parse(auditCall.body)[0] : {};

    drT('رفع ناجح ⇒ كائن جديد في R2 بمسار المورّد',
      r.status === 200 && body.ok && puts.length === 1 && /^DG-ABC123\/cr\//.test(puts[0].key), 'HTTP ' + r.status);
    drT('المؤشّر يُستبدل بالجديد مع بقاء بقيّة الوثائق',
      patched.doc_paths && patched.doc_paths.cr === puts[0].key && patched.doc_paths.vat === 'DG-ABC123/vat/v.pdf');
    drT('تاريخ الانتهاء الجديد يُكتب في عموده الصحيح', patched.cr_expiry_date === '2030-06-30');
    drT('لا حذف للنسخة القديمة (استبدال منطقيّ لا تدميريّ)',
      after.every(c => c.method !== 'DELETE') && puts.length === 1);
    drT('مسار النسخة القديمة محفوظ في التدقيق',
      audited && audited.old_value && audited.old_value.path === 'DG-ABC123/cr/old.pdf');
  } finally { net.restore(); }
}

/* (هـ) سقف الإغراق + إشعار المراجعين + عدم كسر الحقول الأخرى */
{
  const puts = [];
  const bucket = { put: async (k) => { puts.push(k); } };
  const ENV_R2 = { ...DR_ENV, SUPPLIER_DOCS: bucket };
  const tk = encodeURIComponent(DR_TOKEN);

  // سقف 20 رفعاً/24س: نُقلّد عدّاداً بلغ الحدّ
  {
    const real = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('proc_audit_log') && u.includes('select=id'))
        return new Response('[]', { status: 200, headers: { 'content-range': '0-0/25' } });
      if (u.includes('/rest/v1/proc_supplier_registrations')) return new Response(JSON.stringify([DR_ROW]), { status: 200 });
      return new Response('{}', { status: 200 });
    };
    try {
      const r = await dr.onRequestPost({
        request: DR_REQ(`?t=${tk}&doc=cr&expiry=2031-01-01`, { method: 'POST', body: goodPdfBuf }), env: ENV_R2 });
      const b = await r.json().catch(() => ({}));
      drT('تجاوز سقف الرفع اليوميّ يُرفض قبل لمس التخزين',
        r.status === 429 && b.reason === 'rate_limited' && puts.length === 0, 'HTTP ' + r.status);
    } finally { globalThis.fetch = real; }
  }

  // إشعار داخليّ للمراجعين بعد رفع ناجح
  {
    const net = drNet();
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, o = {}) => {
      const u = String(url);
      if (u.includes('proc_audit_log') && u.includes('select=id'))
        return new Response('[]', { status: 200, headers: { 'content-range': '0-0/0' } });
      if (u.includes('/rest/v1/proc_users'))
        return new Response(JSON.stringify([
          { username: 'admin', role: 'admin', active: true, permissions: {} },
          { username: 'buyer', role: 'user', active: true, permissions: { can_review_registrations: true } },
          { username: 'store', role: 'user', active: true, permissions: { can_review_registrations: false } },
        ]), { status: 200 });
      return realFetch(url, o);
    };
    try {
      const r = await dr.onRequestPost({
        request: DR_REQ(`?t=${tk}&doc=chamber&expiry=2032-02-02`, { method: 'POST', body: goodPdfBuf }), env: ENV_R2 });
      const notif = net.calls.find(c => c.url.includes('proc_notifications'));
      const rows = notif ? JSON.parse(notif.body) : [];
      drT('رفع المورّد يُشعِر المراجعين داخل النظام',
        r.status === 200 && rows.length === 2 &&
        rows.every(x => x.link === 'registrations' && /شركة الاختبار/.test(x.body)) &&
        !rows.some(x => x.recipient === 'store'), 'مستلمون: ' + rows.map(x => x.recipient).join('،'));
      const patch = net.calls.filter(c => c.method === 'PATCH').pop();
      const patched = patch ? JSON.parse(patch.body) : {};
      drT('تجديد الغرفة يكتب عمودها ولا يمسّ عمود السجل',
        patched.chamber_expiry === '2032-02-02' && !('cr_expiry_date' in patched));
    } finally { globalThis.fetch = realFetch; net.restore(); }
  }
}

/* (و) شهادة المحتوى المحلي: مقبولة، وتاريخها عمود ترقية يسقط بهدوء قبل تشغيلها */
{
  const puts = [];
  const ENV_R2 = { ...DR_ENV, SUPPLIER_DOCS: { put: async (k) => { puts.push(k); } } };
  const exp = Math.floor(Date.now()/1000) + 86400;
  // رمز يغطّي شهادة المحتوى المحلي (نوقّعه بنفس مفتاح البيئة عبر نقطة الإرسال)
  let lcToken = '';
  {
    const net = drNet();
    try {
      const r = await dr.onRequestPost({
        request: DR_REQ('', { method:'POST', body: JSON.stringify({ reg_id:'DG-ABC123', docs:['local_content'] }) }, STAFF),
        env: DR_ENV });
      const mail = net.calls.find(c => c.url.includes('api.resend.com'));
      const m = /renew-doc\.html\?t=([^"<\s]+)/.exec(mail ? JSON.parse(mail.body).html : '');
      lcToken = m ? decodeURIComponent(m[1]) : '';
      drT('شهادة المحتوى المحلي نوع صالح لطلب التجديد', r.status === 200 && !!lcToken, 'HTTP ' + r.status);
    } finally { net.restore(); }
  }
  // العمود موجود ⇒ يُكتب التاريخ
  {
    const net = drNet();
    try {
      const r = await dr.onRequestPost({
        request: DR_REQ(`?t=${encodeURIComponent(lcToken)}&doc=local_content&expiry=2031-05-05&cert_no=M207667&pct=61`,
          { method:'POST', body: goodPdfBuf }), env: ENV_R2 });
      const b = await r.json().catch(()=>({}));
      const patch = net.calls.filter(c => c.method === 'PATCH').pop();
      const patched = patch ? JSON.parse(patch.body) : {};
      drT('مع الترقية: يُكتب local_content_expiry ويُبلَّغ بالحفظ',
        r.status === 200 && patched.local_content_expiry === '2031-05-05' && b.expiry_saved === true);
    } finally { net.restore(); }
  }
  // العمود غير موجود ⇒ يُحفَظ المستند ويُتخطّى التاريخ (لا يضيع الرفع)
  {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = async (url, o = {}) => {
      const u = String(url), m = (o.method || 'GET').toUpperCase();
      calls.push({ url: u, method: m, body: o.body });
      if (u.includes('proc_audit_log') && u.includes('select=id'))
        return new Response('[]', { status:200, headers:{ 'content-range':'0-0/0' } });
      if (u.includes('/rest/v1/proc_supplier_registrations') && m === 'GET')
        return new Response(JSON.stringify([DR_ROW]), { status:200 });
      if (m === 'PATCH' && String(o.body).includes('local_content_expiry'))
        return new Response('{"code":"42703","message":"column \\"local_content_expiry\\" does not exist"}', { status:400 });
      return new Response('{}', { status:200 });
    };
    try {
      const r = await dr.onRequestPost({
        request: DR_REQ(`?t=${encodeURIComponent(lcToken)}&doc=local_content&expiry=2031-05-05&cert_no=M207667&pct=61`,
          { method:'POST', body: goodPdfBuf }), env: ENV_R2 });
      const b = await r.json().catch(()=>({}));
      const patches = calls.filter(c => c.method === 'PATCH').map(c => JSON.parse(c.body));
      const last = patches[patches.length-1] || {};
      drT('بلا الترقية: المستند يُحفَظ والتاريخ يُتخطّى بهدوء (لا خسارة رفع)',
        r.status === 200 && b.ok && b.expiry_saved === false &&
        !!last.doc_paths.local_content && !('local_content_expiry' in last), 'HTTP ' + r.status);
    } finally { globalThis.fetch = real; }
  }

  /* ── حملة شهادة المحتوى المحلي (طلب المالك 2026-09-07) ────────────────────
     الشهادة بلا رقمها ونسبتها لا تُفيد التقييم، ورفعُها يُثبِت الامتلاك.
     وزرّ «لا توجد» يُنهي السؤال بدل أن يختلط الصمت بعدم الامتلاك. */
  {
    const net = drNet();
    let campToken = '';
    try {
      const r = await dr.onRequestPost({
        request: DR_REQ('', { method:'POST', body: JSON.stringify({
          reg_id:'DG-ABC123', docs:['local_content'], purpose:'local_content' }) }, STAFF),
        env: DR_ENV });
      const b = await r.json().catch(()=>({}));
      const mail = net.calls.find(c => c.url.includes('api.resend.com'));
      const body = mail ? JSON.parse(mail.body) : {};
      const m = /renew-doc\.html\?t=([^"&<\s]+)/.exec(body.html || '');
      campToken = m ? decodeURIComponent(m[1]) : '';
      drT('الحملة تستعمل قالباً مستقلّاً بنبرة دعوة لا مطالبة بمتأخّر',
        r.status===200 && b.purpose==='local_content' &&
        /شهادة المحتوى المحلي —/.test(body.subject||'') && !/منتهية منذ/.test(body.html||''),
        body.subject||'');
      drT('البريد يحمل زرَّي «لدينا شهادة» و«لا توجد لدينا شهادة»',
        /لدينا شهادة — رفعها الآن/.test(body.html||'') &&
        /لا توجد لدينا شهادة محتوى محلي/.test(body.html||'') && /&a=none/.test(body.html||''));
      drT('البريد يذكر البيانات المطلوبة الأربع',
        /رقم الشهادة/.test(body.html||'') && /نسبة المحتوى المحلي/.test(body.html||'') &&
        /تاريخ الانتهاء/.test(body.html||''));
      const aud = net.calls.filter(c => c.url.includes('proc_audit_log') && c.method==='POST').pop();
      drT('التدقيق يميّز الحملة عن التجديد (فلا تختلط في المتابعة)',
        !!aud && JSON.parse(aud.body)[0].meta.kind === 'local_content_campaign');
    } finally { net.restore(); }

    // الرفع بلا رقم الشهادة أو بنسبة خارج المدى يُرفض قبل لمس التخزين
    {
      const net = drNet();
      try {
        const noCert = await dr.onRequestPost({ request: DR_REQ(
          `?t=${encodeURIComponent(campToken)}&doc=local_content&expiry=2031-01-01&pct=61`,
          { method:'POST', body: goodPdfBuf }), env: ENV_R2 });
        const badPct = await dr.onRequestPost({ request: DR_REQ(
          `?t=${encodeURIComponent(campToken)}&doc=local_content&expiry=2031-01-01&cert_no=M1&pct=180`,
          { method:'POST', body: goodPdfBuf }), env: ENV_R2 });
        drT('رفع الشهادة بلا رقمها يُرفض', noCert.status === 400, 'HTTP ' + noCert.status);
        drT('نسبة خارج 0–100 تُرفض', badPct.status === 400, 'HTTP ' + badPct.status);
        drT('الرفض قبل لمس التخزين', net.calls.filter(c=>/r2|put/i.test(c.url)).length === 0);
      } finally { net.restore(); }
    }
    // الرفع الكامل يكتب الرقم والنسبة ويُثبِت الامتلاك
    {
      const net = drNet();
      try {
        const r = await dr.onRequestPost({ request: DR_REQ(
          `?t=${encodeURIComponent(campToken)}&doc=local_content&expiry=2031-01-01&cert_no=M307458&pct=70.09`,
          { method:'POST', body: goodPdfBuf }), env: ENV_R2 });
        const patch = net.calls.filter(c => c.method === 'PATCH').pop();
        const p = patch ? JSON.parse(patch.body) : {};
        drT('الرفع يحفظ الرقم والنسبة ويُثبِت `local_content_has`',
          r.status===200 && p.local_content_cert_no==='M307458' &&
          p.local_content_percentage==='70.09' && p.local_content_has === true, JSON.stringify(p));
      } finally { net.restore(); }
    }
    // إفادة «لا توجد شهادة»
    {
      const net = drNet();
      try {
        const r = await dr.onRequestPost({ request: DR_REQ(
          `?declare=none&t=${encodeURIComponent(campToken)}`, { method:'POST' }), env: DR_ENV });
        const b = await r.json().catch(()=>({}));
        const patch = net.calls.filter(c => c.method === 'PATCH').pop();
        const p = patch ? JSON.parse(patch.body) : {};
        drT('إفادة «لا توجد شهادة» تُثبَت في السجلّ بوقتها',
          r.status===200 && b.ok && p.local_content_has === false && !!p.local_content_none_at,
          JSON.stringify(p));
        const aud = net.calls.filter(c => c.url.includes('proc_audit_log') && c.method==='POST').pop();
        drT('الإفادة تُقيَّد في التدقيق',
          !!aud && JSON.parse(aud.body)[0].meta.kind === 'local_content_none');
      } finally { net.restore(); }
    }
    // مَن رفع الشهادة فعلاً لا يُلغيها بضغطة — الدليل أقوى من الإفادة
    {
      const net = drNet({ row: { ...DR_ROW, doc_paths: { local_content: 'p.pdf' } } });
      try {
        const r = await dr.onRequestPost({ request: DR_REQ(
          `?declare=none&t=${encodeURIComponent(campToken)}`, { method:'POST' }), env: DR_ENV });
        drT('من لديه شهادة مرفوعة لا يُلغيها بزرّ «لا توجد»', r.status === 409, 'HTTP ' + r.status);
      } finally { net.restore(); }
    }
    // رمز تجديد عاديّ (بلا local_content) لا يُستعمَل للإفادة
    {
      const net = drNet();
      try {
        const mk = await dr.onRequestPost({ request: DR_REQ('', { method:'POST',
          body: JSON.stringify({ reg_id:'DG-ABC123', docs:['cr'] }) }, STAFF), env: DR_ENV });
        const mail = net.calls.find(c => c.url.includes('api.resend.com'));
        const m = /renew-doc\.html\?t=([^"&<\s]+)/.exec(mail ? JSON.parse(mail.body).html : '');
        const crToken = m ? decodeURIComponent(m[1]) : '';
        const r = await dr.onRequestPost({ request: DR_REQ(
          `?declare=none&t=${encodeURIComponent(crToken)}`, { method:'POST' }), env: DR_ENV });
        drT('رمز لا يشمل شهادة المحتوى المحلي لا يُفيد بعدمها',
          mk.status===200 && r.status === 400, 'HTTP ' + r.status);
      } finally { net.restore(); }
    }
  }
}

/* (ز) التذكير المجدوَل: صلاحية الكرون · اختيار المستحقّين · منع التكرار بالمرحلة · الخانق */
{
  const iso = (d) => new Date(Date.now() + d*86400000).toISOString().slice(0,10);
  const REGS = [
    { id:'DG-EXPIRED', legal_name_ar:'منتهية', contact_email:'a@b.com', doc_paths:{},
      cr_expiry_date: iso(-9), chamber_expiry: iso(500) },
    { id:'DG-SOON7',   legal_name_ar:'خلال أسبوع', contact_email:'c@d.com', doc_paths:{},
      cr_expiry_date: iso(5), chamber_expiry: iso(500) },
    { id:'DG-SOON30',  legal_name_ar:'خلال شهر', contact_email:'e@f.com', doc_paths:{},
      cr_expiry_date: iso(25), chamber_expiry: iso(500) },
    { id:'DG-FAR',     legal_name_ar:'بعيدة', contact_email:'g@h.com', doc_paths:{},
      cr_expiry_date: iso(200), chamber_expiry: iso(500) },
    { id:'DG-NOMAIL',  legal_name_ar:'بلا بريد', contact_email:null, email:null, doc_paths:{},
      cr_expiry_date: iso(-3), chamber_expiry: iso(500) },
    { id:'DG-LCGAP',   legal_name_ar:'شهادة محتوى ناقصة', contact_email:'i@j.com', doc_paths:{},
      cr_expiry_date: iso(400), chamber_expiry: iso(400), local_content_has:true },
  ];
  const ENV_CRON = { ...DR_ENV, CRON_SECRET: 'cron-secret' };
  const net = (opts={}) => {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = async (url, o={}) => {
      const u = String(url), m = (o.method||'GET').toUpperCase();
      calls.push({ url:u, method:m, body:o.body });
      if (u.includes('/auth/v1/user')) {
        const auth = (o.headers && (o.headers.Authorization || o.headers.authorization)) || '';
        return auth.includes('good-jwt')
          ? new Response(JSON.stringify({ email:'staff@aldeyabi.com' }), {status:200})
          : new Response('{}', {status:401});
      }
      if (u.includes('action=eq.sweep')) return new Response(JSON.stringify(opts.throttled ? [{id:1}] : []), {status:200});
      if (u.includes('action=eq.notify')) return new Response(JSON.stringify(opts.alreadySent || []), {status:200});
      if (u.includes('/rest/v1/proc_supplier_registrations')) return new Response(JSON.stringify(REGS), {status:200});
      if (u.includes('api.resend.com')) return new Response('{"id":"e"}', {status:200});
      return new Response('{}', {status:200});
    };
    return { calls, restore: () => { globalThis.fetch = real; } };
  };
  const REQ_SWEEP = (hdr={}, qs='?sweep=1') => new Request('https://suppliers.aldeyabi.com/api/doc-renew'+qs,
    { headers: { host:'suppliers.aldeyabi.com', ...hdr } });

  // صلاحية
  {
    const n = net();
    try {
      let r = await dr.onRequestGet({ request: REQ_SWEEP(), env: ENV_CRON });
      drT('التذكير المجدوَل بلا سرّ الكرون ⇒ 401', r.status === 401, 'HTTP ' + r.status);
      r = await dr.onRequestGet({ request: REQ_SWEEP({ Authorization:'Bearer wrong-secret' }), env: ENV_CRON });
      drT('سرّ خاطئ ⇒ 401 (مقارنة ثابتة الزمن)', r.status === 401, 'HTTP ' + r.status);
      r = await dr.onRequestGet({ request: REQ_SWEEP({ Authorization:'Bearer cron-secret' }), env: DR_ENV });
      drT('بلا CRON_SECRET مضبوط: السرّ نفسه لا يُصرَّح ⇒ 401 لا إرسال', r.status === 401, 'HTTP ' + r.status);
      const mails = n.calls.filter(c => c.url.includes('api.resend.com'));
      drT('لا بريد يُرسَل في أيٍّ من حالات المنع الثلاث', mails.length === 0, mails.length + ' رسالة');
    } finally { n.restore(); }
  }
  /* النبضة الكسولة: جلسة موظّف مُصادَقة same-origin تُغني عن مُشغِّل الكرون */
  {
    const SO = { host:'suppliers.aldeyabi.com', origin:'https://suppliers.aldeyabi.com' };
    const n = net();
    try {
      let r = await dr.onRequestPost({ request: new Request('https://suppliers.aldeyabi.com/api/doc-renew?sweep=1',
        { method:'POST', headers:{ ...SO, Authorization:'Bearer good-jwt' } }), env: DR_ENV });
      let b = await r.json();
      drT('نبضة موظّف مُصادَق (بلا CRON_SECRET إطلاقاً) تُشغّل الكنسة',
        r.status===200 && b.ok && b.by==='staff' && b.sent===4, 'HTTP '+r.status+' — '+JSON.stringify(b));

      r = await dr.onRequestPost({ request: new Request('https://suppliers.aldeyabi.com/api/doc-renew?sweep=1',
        { method:'POST', headers:{ ...SO, Authorization:'Bearer bad-jwt' } }), env: DR_ENV });
      drT('رمز جلسة غير صالح ⇒ 401 (فشل مغلق)', r.status === 401, 'HTTP ' + r.status);

      r = await dr.onRequestPost({ request: new Request('https://suppliers.aldeyabi.com/api/doc-renew?sweep=1',
        { method:'POST', headers:{ host:'suppliers.aldeyabi.com', Authorization:'Bearer good-jwt' } }), env: DR_ENV });
      drT('رمز صالح لكن من أصل مختلف ⇒ 401 (same-origin شرط)', r.status === 401, 'HTTP ' + r.status);
    } finally { n.restore(); }
  }
  /* الموظّف لا يتجاوز الخانق — `force=1` للكرون وحده */
  {
    const SO = { host:'suppliers.aldeyabi.com', origin:'https://suppliers.aldeyabi.com' };
    const n = net({ throttled: true });
    try {
      let r = await dr.onRequestPost({ request: new Request('https://suppliers.aldeyabi.com/api/doc-renew?sweep=1&force=1',
        { method:'POST', headers:{ ...SO, Authorization:'Bearer good-jwt' } }), env: ENV_CRON });
      let b = await r.json();
      drT('نبضة الموظّف تحترم الخانق ولو مرّرت force=1',
        b.skipped === 'throttled' && n.calls.filter(c=>c.url.includes('api.resend.com')).length===0, JSON.stringify(b));

      r = await dr.onRequestGet({ request: REQ_SWEEP({ Authorization:'Bearer cron-secret' }, '?sweep=1&force=1'), env: ENV_CRON });
      b = await r.json();
      drT('الكرون وحده يتجاوز الخانق بـforce=1', b.ok === true && b.by === 'cron' && b.sent === 4, JSON.stringify(b));
    } finally { n.restore(); }
  }
  // الاختيار الصحيح
  {
    const n = net();
    try {
      const r = await dr.onRequestGet({ request: REQ_SWEEP({ Authorization:'Bearer cron-secret' }), env: ENV_CRON });
      const b = await r.json();
      const mails = n.calls.filter(c => c.url.includes('api.resend.com')).map(c => JSON.parse(c.body).to[0]);
      drT('يرسل للمنتهي وللمقارب (7 و30) وللنقص فقط',
        r.status===200 && b.sent===4 &&
        mails.includes('a@b.com') && mails.includes('c@d.com') &&
        mails.includes('e@f.com') && mails.includes('i@j.com'), 'أُرسل: ' + mails.join('،'));
      drT('لا يُزعج البعيد ولا من بلا بريد صالح',
        !mails.includes('g@h.com') && !mails.includes(undefined) && mails.length === 4);
      const stages = n.calls.filter(c => c.url.includes('proc_audit_log') && c.method==='POST')
        .map(c => { try { return JSON.parse(c.body)[0].new_value.stage; } catch(_) { return null; } }).filter(Boolean);
      drT('كل إرسال يُقيَّد بوسم مرحلته (أساس منع التكرار)',
        stages.some(s => s.startsWith('exp')) && stages.includes('d7') && stages.includes('d30') &&
        stages.some(s => s.startsWith('gap')), stages.join('،'));
    } finally { n.restore(); }
  }
  // منع التكرار
  {
    const n = net({ alreadySent: [
      { entity_id:'DG-SOON7',  new_value:{ stage:'d7'  } },
      { entity_id:'DG-SOON30', new_value:{ stage:'d30' } },
    ]});
    try {
      const r = await dr.onRequestGet({ request: REQ_SWEEP({ Authorization:'Bearer cron-secret' }), env: ENV_CRON });
      const b = await r.json();
      const mails = n.calls.filter(c => c.url.includes('api.resend.com')).map(c => JSON.parse(c.body).to[0]);
      drT('من أُرسِل له في هذه المرحلة لا يُرسَل له ثانيةً',
        b.sent === 2 && !mails.includes('c@d.com') && !mails.includes('e@f.com'), 'أُرسل: ' + mails.join('،'));
    } finally { n.restore(); }
  }
  // الخانق
  {
    const n = net({ throttled: true });
    try {
      const r = await dr.onRequestGet({ request: REQ_SWEEP({ Authorization:'Bearer cron-secret' }), env: ENV_CRON });
      const b = await r.json();
      const mails = n.calls.filter(c => c.url.includes('api.resend.com'));
      drT('تشغيلة خلال 20 ساعة ⇒ تخطٍّ بلا أي بريد',
        r.status===200 && b.skipped==='throttled' && mails.length===0);
    } finally { n.restore(); }
  }
}

if (drFailed) { console.error(`\n❌ نقطة /api/doc-renew: ${drFailed} فشل`); process.exit(1); }
console.log(`\n✅ نقطة /api/doc-renew: ${drTotal}/${drTotal} PASS`);

/* ── تأكيدات نقطة دعوة الموظّف الشخصية (/api/staff-invite) ──────────────────
   قرار المالك (2026-09-13): المدير يُدخل الاسم والبريد والإدارة وملف الصلاحيات والمسمّى، ويصل
   الموظّف **بريد دعوة** يضبط منه كلمة مروره ويدخل مباشرةً. الرابط المشترك حُذِف.

   ⚠️ المبدأ الحاكم المُختبَر هنا: **الرمز صار الاعتماد**، فالهويّة كلّها من
   داخله — البريد والإدارة وملف الصلاحيات والاسم والمسمّى. لو قرأ الخادم أيّاً منها من جسم
   الطلب لاستطاع حاملُ الرابط انتحال بريد غيره أو منح نفسه إدارة أو ملف صلاحيات آخر. */
const si = await import('../../functions/api/staff-invite.js');

const SI_ENV = {
  SUPABASE_URL: 'https://x.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
  SUPABASE_ANON_KEY: 'anon-key',
  RESEND_API_KEY: 're_test',
  STAFF_INVITE_SECRET: 'invite-unit-secret',
  PUBLIC_ORIGIN: 'https://suppliers.aldeyabi.com',
};
const SI_REQ = (qs, init = {}, headers = {}) => new Request(
  `https://suppliers.aldeyabi.com/api/staff-invite${qs}`,
  { headers: { origin: 'https://suppliers.aldeyabi.com', host: 'suppliers.aldeyabi.com',
               'Content-Type': 'application/json', ...headers }, ...init });

/* شبكة مُقلَّدة: تصادق الأدمن · تُعيد صفوف proc_users/settings · تلتقط الكتابات */
const ROWS_ALL = {
  abdullah: [
    { username:'abdullah', role:'user',  active:false, email:'abdullah@aldeyabi.com', display_name:'عبدالله' },
    { username:'Abdullah', role:'admin', active:true,  email:'abdullah@aldeyabi.com', display_name:'عبدالله' },
  ],
  mostafa:  [{ username:'Mostafa', role:'admin', active:true, email:null, display_name:'مصطفى' }],
  mahmoud:  [{ username:'Mahmoud', role:'user',  active:true, email:null, display_name:'محمود' }],
};
/* ⚠️ `saleh` **غير موجود عمداً** — هو المدعوّ في المسار السعيد. أي صفّ باسمه هنا
   يجعل فحص «بريد له حساب» يُرجِع 409 فيسقط كل ما بعده. */
function siNet(opts = {}) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url), m = (o.method || 'GET').toUpperCase();
    calls.push({ url: u, method: m, body: o.body, headers: o.headers });
    if (u.includes('/auth/v1/user')) {
      const a = (o.headers && (o.headers.Authorization || o.headers.authorization)) || '';
      if (a.includes('admin-jwt')) return new Response(JSON.stringify({ email: 'abdullah@aldeyabi.com' }), { status: 200 });
      /* موظّف **قائم فعلاً** (نشط، غير أدمن) — أقوى من هويّة مجهولة: يُثبِت أنّ
         الرفض جاء من فحص الرتبة لا من تعذّر العثور على الصفّ. */
      if (a.includes('user-jwt'))  return new Response(JSON.stringify({ email: 'mahmoud@aldeyabi.com' }), { status: 200 });
      return new Response('{}', { status: 401 });
    }
    if (u.includes('/rest/v1/proc_settings') && m === 'GET') {
      return new Response(JSON.stringify([{ value: { epoch: opts.epoch || 0 } }]), { status: 200 });
    }
    if (u.includes('/rest/v1/proc_departments') && m === 'GET') {
      return new Response(JSON.stringify([{ id:'DEP-MAINT', name_ar:'إدارة الصيانة والتشغيل', sector:'الصيانة والتشغيل' }]), { status: 200 });
    }
    if (u.includes('/rest/v1/proc_users') && m === 'GET') {
      if (u.includes('or=(')) {
        if (opts.existingFail) return new Response('{}', { status: 500 });
        if (opts.existing) return new Response(JSON.stringify(opts.existing), { status: 200 });
        /* نُحاكي `or=(username.ilike.X,email.eq.Y)` كما تفعل القاعدة: مطابقة
           الاسم **غير حسّاسة لحالة الأحرف**، ومطابقة البريد تامّة. */
        const dec = decodeURIComponent(u);
        const un = (/username\.i?like\.([^,)]*)/.exec(dec) || [, ''])[1].replace(/\\(.)/g, '$1').toLowerCase();
        const em = (/email\.eq\.([^,)]*)/.exec(dec) || [, ''])[1].toLowerCase();
        const all = Object.values(ROWS_ALL).flat();
        const hit = all.filter((x) => String(x.username).toLowerCase() === un
                                   || (x.email && String(x.email).toLowerCase() === em));
        return new Response(JSON.stringify(hit), { status: 200 });
      }
      if (u.includes('role=eq.admin')) return new Response(JSON.stringify([{ username:'admin', email:'abdullah@aldeyabi.com' }]), { status: 200 });
      /* ⚠️ **مطابق لصفوف الإنتاج حرفيّاً** (مُتحقَّق على yofcaxvstjcrmbgciwym):
         صفّان يختلفان بحالة الأحرف فقط — `abdullah` مستخدم **موقوف** و`Abdullah`
         أدمن نشط — والموقوف **أوّلاً** عمداً. الكعب السابق كان يتخيّل صفّاً واحداً
         (`abdullah` أدمن نشط) فمرّ عيب `eq.` الذي يرفض المالك نفسه بـ403.
         ⚠️ والمطابقة هنا **غير حسّاسة لحالة الأحرف** كدلالة `ilike` في القاعدة:
         كعبٌ يطابق النصّ الصغير وحده يُخفق على استعلام `ilike.Abdullah` الحقيقيّ
         (وهو ما يقع فعلاً حين يُشتقّ الاسم من صفّ الأدمن `Abdullah`). */
      const mName = /username=i?like\.([^&]*)/.exec(u) || /username=eq\.([^&]*)/.exec(u);
      const want = mName ? decodeURIComponent(mName[1]).replace(/\\(.)/g, '$1').toLowerCase() : '';
      /* ⚠️ صفوف الإنتاج الحقيقية (مقيسة على yofcaxvstjcrmbgciwym 2026-09-13):
         `Mostafa` و`Mahmoud` بحرف كبير و**بلا بريد** — وهما ما جعل `eq.` تُخفق
         وتسمح بدعوة بريدٍ له حساب. و`supply@aldeyabi.com` اسمه `mostafa` عبر
         AUTH_EMAIL_MAP لا `supply`. */
      const ROWS = ROWS_ALL;
      let rows = ROWS[want] || [];
      if (u.includes('active=eq.true')) rows = rows.filter((x) => x.active !== false);
      return new Response(JSON.stringify(rows), { status: 200 });
    }
    if (u.includes('/auth/v1/admin/users') && m === 'POST') {
      /* ردّ GoTrue الحقيقيّ حين يكون البريد مسجَّلاً في Auth أصلاً. */
      if (opts.authAlready) return new Response(
        JSON.stringify({ code: 422, msg: 'A user with this email address has already been registered' }), { status: 422 });
      return new Response(JSON.stringify({ id: 'auth-uid-1' }), { status: opts.authFail ? 500 : 200 });
    }
    if (u.includes('/rest/v1/proc_users') && m === 'POST') {
      return new Response('', { status: opts.profileFail ? 400 : 201 });
    }
    if (u.includes('api.resend.com')) {
      return new Response(opts.mailFail ? 'blocked' : JSON.stringify({ id: 'e1' }), { status: opts.mailFail ? 422 : 200 });
    }
    return new Response('{}', { status: 200 });
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}
const ADMIN = { Authorization: 'Bearer admin-jwt' };
let siFailed = 0, siTotal = 0;
const siT = (name, cond, extra = '') => {
  siTotal++; if (!cond) siFailed++;
  console.log(`${cond ? '✓' : '✗ FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
};
const INVITE = { action:'invite', display_name:'صالح الصيانة', email:'saleh@aldeyabi.com',
                 department_id:'DEP-MAINT', profile_key:'requester', job_title:'فنّي صيانة' };
const invite = async (env = SI_ENV, headers = ADMIN, body = INVITE) => {
  const r = await si.onRequestPost({ request: SI_REQ('', { method:'POST', body: JSON.stringify(body) }, headers), env });
  return { status: r.status, j: await r.json() };
};
const tokenOf = (u) => new URL(u).searchParams.get('t');

/* (أ) إصدار الدعوة: أدمن فقط، ومن نفس الأصل، وبتحقّق المدخلات */
{
  const n = siNet();
  try {
    let r = await si.onRequestPost({ request: SI_REQ('', { method:'POST', body:'{}' }, { origin:'https://evil.example' }), env: SI_ENV });
    siT('إصدار الدعوة يُرفض من أصل مختلف', r.status === 403);

    r = await si.onRequestPost({ request: SI_REQ('', { method:'POST', body: JSON.stringify(INVITE) }), env: SI_ENV });
    siT('وبلا رمز جلسة يُرفض', r.status === 403);

    const asUser = await invite(SI_ENV, { Authorization: 'Bearer user-jwt' });
    siT('وموظّف عاديّ لا يدعو أحداً', asUser.status === 403);

    siT('وبريد خارج نطاق الشركة يُرفض (وإلّا لم يصله شيء أصلاً)',
      (await invite(SI_ENV, ADMIN, { ...INVITE, email:'saleh@gmail.com' })).status === 400);
    siT('واسم ناقص يُرفض', (await invite(SI_ENV, ADMIN, { ...INVITE, display_name:'ا' })).status === 400);
    siT('وإدارة فارغة تُرفض', (await invite(SI_ENV, ADMIN, { ...INVITE, department_id:'' })).status === 400);

    const ok = await invite();
    siT('والأدمن يُصدرها برابط الصفحة العامّة',
      ok.status === 200 && ok.j.ok && ok.j.url.includes('/staff-register.html?t='),
      ok.status !== 200 ? `status=${ok.status} ${JSON.stringify(ok.j)}` : '');
    /* ⚠️ العيب الحقيقيّ الذي أوقف المالك سابقاً: صفّان يختلفان بحالة الأحرف،
       والموقوف أوّلاً. فمطابقة `eq.` أو أخذ «أوّل صفّ» تُرجِعان الصفّ الخاطئ. */
    siT('ولا يوقفه صفٌّ موقوف يطابق اسمه بحالة أحرف مختلفة',
      n.calls.some(c => c.url.includes('username=ilike.')) &&
      !n.calls.some(c => c.url.includes('proc_users?username=eq.')));
  } finally { n.restore(); }
}

/* (ب) بريد الدعوة: يُرسَل للمدعوّ وحده، وفيه الرابط، وبلا كلمة مرور */
{
  const n = siNet();
  try {
    const ok = await invite();
    const mail = n.calls.find(c => c.url.includes('api.resend.com'));
    const body = mail ? JSON.parse(mail.body) : null;
    siT('الدعوة تُرسَل عبر Resend', !!mail && ok.j.sent === true);
    siT('وإلى المدعوّ وحده لا إلى غيره',
      !!body && JSON.stringify(body.to) === JSON.stringify(['saleh@aldeyabi.com']));
    siT('والرسالة تحمل رابط الدعوة نفسه',
      !!body && body.html.includes(ok.j.url.replace(/&/g, '&amp;')));
    siT('وتذكر اسم المدعوّ وقطاعه ومسمّاه',
      !!body && body.html.includes('صالح الصيانة') && body.html.includes('الصيانة والتشغيل')
      && body.html.includes('فنّي صيانة'));
    /* ⚠️ الحارس الجوهريّ: لا كلمة مرور في البريد إطلاقاً — الرابط دعوة لا اعتماد. */
    siT('ولا تحمل كلمة مرور إطلاقاً',
      !!body && !/كلمة المرور\s*[:：]/.test(body.html) && !/password["'\s:=]/i.test(body.html));
    siT('وموضوعها واضح', !!body && /دعوة للانضمام/.test(body.subject));
  } finally { n.restore(); }
}

/* (ج) دعوة لبريد له حساب: تُرفض **عند الإصدار** لا بعد أن يضغط الموظّف */
{
  const n = siNet({ existing: [{ username:'saleh', active:true }] });
  try {
    const r = await invite();
    siT('ودعوة بريدٍ له حساب تُرفض فوراً لا بعد ضغط الموظّف الرابط',
      r.status === 409 && !n.calls.some(c => c.url.includes('api.resend.com')));
  } finally { n.restore(); }
}

/* (د) فشل الإرسال: الرابط يعود للمدير فلا يبقى الموظّف بلا طريق */
{
  const n = siNet({ mailFail: true });
  try {
    const r = await invite();
    siT('وفشل البريد لا يُسقِط الدعوة — الرابط يعود للمدير لينسخه',
      r.status === 200 && r.j.ok && r.j.sent === false && !!r.j.url && !!r.j.send_error);
  } finally { n.restore(); }
}

/* (هـ) الرمز: التوقيع والانتهاء والإبطال، ومحتواه */
{
  const n = siNet();
  let url = '';
  try { url = (await invite()).j.url; } finally { n.restore(); }
  const tk = tokenOf(url);

  {
    const n2 = siNet();
    try {
      let r = await si.onRequestGet({ request: SI_REQ(`?t=${encodeURIComponent(tk)}`), env: SI_ENV });
      const b = await r.json();
      siT('الرمز الصحيح يكشف بيانات المدعوّ لتعبئة الصفحة',
        r.status === 200 && b.email === 'saleh@aldeyabi.com' && b.display_name === 'صالح الصيانة'
        && b.department_id === 'DEP-MAINT' && b.profile_key === 'requester'
        && b.sector === 'الصيانة والتشغيل' && b.job_title === 'فنّي صيانة');
      siT('ولا يكشف من دعاه ولا أي مستخدم آخر', !('by' in b) && !('users' in b));

      r = await si.onRequestGet({ request: SI_REQ(`?t=${encodeURIComponent(tk)}x`), env: SI_ENV });
      siT('ورمز معبوث يُرفض', r.status === 401);

      r = await si.onRequestGet({ request: SI_REQ(`?t=${encodeURIComponent(tk)}`), env: { ...SI_ENV, STAFF_INVITE_SECRET:'other' } });
      siT('ورمز بمفتاح آخر يُرفض', r.status === 401);
    } finally { n2.restore(); }
  }
  {
    const n3 = siNet({ epoch: Date.now() + 60000 });
    try {
      const r = await si.onRequestGet({ request: SI_REQ(`?t=${encodeURIComponent(tk)}`), env: SI_ENV });
      siT('وإبطال المالك يُسقِط كل الدعوات الصادرة قبله', r.status === 401);
    } finally { n3.restore(); }
  }
}

/* (و) الإتمام: الهويّة من الرمز حصراً، والحساب نشط */
{
  const n0 = siNet();
  let tk = '';
  try { tk = tokenOf((await invite()).j.url); } finally { n0.restore(); }
  const DONE = (body, t = tk) => SI_REQ(`?t=${encodeURIComponent(t)}`, { method:'POST', body: JSON.stringify(body) });

  {
    const n = siNet();
    try {
      let r = await si.onRequestPost({ request: DONE({ password:'123' }), env: SI_ENV });
      siT('كلمة مرور قصيرة تُرفض', r.status === 400);
      r = await si.onRequestPost({ request: DONE({ password:'Passw0rd!' }, tk + 'x'), env: SI_ENV });
      siT('ورمز غير صالح يُرفض قبل أي كتابة', r.status === 401);
    } finally { n.restore(); }
  }

  /* ⚠️ جوهر الأمان بعد التحوّل: العميل يُرسل بريداً وقطاعاً ودوراً مخالفة —
     ويجب أن **يُتجاهَل كلّه** لصالح ما في الرمز. */
  {
    const n = siNet();
    try {
      const r = await si.onRequestPost({ request: DONE({
        password:'Passw0rd!', mobile:'0500000000',
        email: 'attacker@aldeyabi.com', display_name: 'منتحِل',
        sector: 'الإدارة العامة', job_title: 'مدير عام',
        role: 'admin', active: true,
        scope_sectors: ['الإنشاءات','الإدارة العامة'],
        permissions: { can_view_amounts: true, can_manage_users: true },
      }), env: SI_ENV });
      const b = await r.json();
      const wrote = n.calls.find(c => c.url.includes('/rest/v1/proc_users') && c.method === 'POST');
      const row = JSON.parse(wrote.body);
      const auth = JSON.parse(n.calls.find(c => c.url.includes('/auth/v1/admin/users') && c.method === 'POST').body);
      siT('الإتمام ينجح ويُبلِغ أنّ الحساب نشط', r.status === 200 && b.ok && b.active === true);
      siT('والحساب يُنشأ **نشطاً** (قرار المالك: المراجعة تمّت عند الدعوة)', row.active === true);
      siT('والبريد من **الرمز** لا من العميل (لا انتحال بريد غيره)',
        row.email === 'saleh@aldeyabi.com' && auth.email === 'saleh@aldeyabi.com');
      siT('والاسم والمسمّى من الرمز',
        row.display_name === 'صالح الصيانة' && row.job_title === 'فنّي صيانة');
      siT('والدعوة المكتبية تُقيّد البيانات بقطاع الرمز ولا تقبل نطاق العميل',
        JSON.stringify(row.scope_sectors) === JSON.stringify(['الصيانة والتشغيل']));
      siT('والدور مفروض user مهما أرسل العميل', row.role === 'user');
      siT('وملف الصلاحيات والإدارة من الرمز بلا صلاحيات خام من العميل',
        row.pr_profile_key === 'requester' && row.department_id === 'DEP-MAINT'
        && JSON.stringify(row.pr_department_ids) === JSON.stringify(['DEP-MAINT'])
        && row.scope_all === false && row.permissions.can_view_po === true
        && !row.permissions.can_manage_users && !row.permissions.can_view_amounts && !row.permissions.can_view_suppliers);
      siT('والجوال وحده يُقبل من العميل', row.mobile === '0500000000');
      const mail = n.calls.find(c => c.url.includes('api.resend.com'));
      siT('ويصل الداعي إشعار بالإتمام لا «بانتظار التفعيل»',
        !!mail && JSON.parse(mail.body).to.includes('abdullah@aldeyabi.com')
        && /فعّل حسابه/.test(JSON.parse(mail.body).subject));
    } finally { n.restore(); }
  }

  /* أحاديّة الاستعمال بلا جدول رموز: بعد الإتمام يوجد صفّ، فإعادة الضغط تسقط. */
  {
    const n = siNet({ existing: [{ username:'saleh', active:true }] });
    try {
      const r = await si.onRequestPost({ request: DONE({ password:'Passw0rd!' }), env: SI_ENV });
      const b = await r.json();
      const wrote = n.calls.filter(c => c.url.includes('/rest/v1/proc_users') && c.method === 'POST');
      siT('وإعادة استعمال الرابط بعد الإتمام لا تُنشئ صفّاً ثانياً',
        r.status === 200 && b.already === true && wrote.length === 0);
    } finally { n.restore(); }
  }

  /* ⚠️ فشل قراءة الحسابات القائمة يجب أن **يمنع** لا أن يمرّ: تمريره يفتح
     الباب لصفّ مكرَّر بحساب دخول ثانٍ لنفس البريد. */
  {
    const n = siNet({ existingFail: true });
    try {
      const r = await si.onRequestPost({ request: DONE({ password:'Passw0rd!' }), env: SI_ENV });
      const wrote = n.calls.filter(c => c.url.includes('/rest/v1/proc_users') && c.method === 'POST');
      siT('وتعذّر فحص الحسابات القائمة يفشل مغلقاً (لا صفّ مكرَّر)',
        r.status === 502 && wrote.length === 0);
    } finally { n.restore(); }
  }

  // فشل حفظ الملف ⇒ لا حساب دخول يتيم يمنع إعادة المحاولة
  {
    const n = siNet({ profileFail: true });
    try {
      const r = await si.onRequestPost({ request: DONE({ password:'Passw0rd!' }), env: SI_ENV });
      const del = n.calls.find(c => c.url.includes('/auth/v1/admin/users/') && c.method === 'DELETE');
      siT('وفشل حفظ الملف يحذف حساب الدخول (لا حساب يتيم)', r.status === 400 && !!del);
    } finally { n.restore(); }
  }

  /* ⚠️ الحساب موجود في **Auth** لا في `proc_users` (مثلاً حُذِف ملفه وبقي دخوله):
     كان يُقرَأ نجاحاً فيُكتَب ملفٌ ثانٍ بلا حساب دخول يملكه. الآن 409 بلا كتابة. */
  {
    const n = siNet({ authAlready: true });
    try {
      const r = await si.onRequestPost({ request: DONE({ password:'Passw0rd!' }), env: SI_ENV });
      const wrote = n.calls.filter(c => c.url.includes('/rest/v1/proc_users') && c.method === 'POST');
      siT('وحسابُ دخولٍ قائم في Auth يُرفض 409 ولا يُكتَب ملفٌ ثانٍ',
        r.status === 409 && wrote.length === 0);
    } finally { n.restore(); }
  }
}

/* ══ (ز) اسم الدخول: مشتقّ بنفس قاعدة النظام، والمطابقة غير حسّاسة للحالة ══
   عيبان أبلغ عنهما Codex على PR #100 وأُكِّدا بالقياس على صفوف الإنتاج:
   (١) اسم الدخول كان يُشتقّ محليّاً (`split('@')[0]` بحذف كل ما ليس a-z0-9_)
       بدل `emailToUsername` — فـ`supply@aldeyabi.com` (اسمه `mostafa` عبر
       AUTH_EMAIL_MAP) كان يُقرَأ `supply` فلا يطابق شيئاً ⇒ **دعوة تُنشئ ملفاً
       ثانياً ببريد مصطفى**، و`proc_me()` يطابق البريد أوّلاً ⇒ **الأدمن ينقلب
       موظّف ميدان مُنطَّقاً**. و`ali.salem@` كان يصير `alisalem` فلا يطابق ملفّه.
   (٢) المطابقة كانت `eq.` حسّاسة للحالة — و`Mahmoud`/`Mostafa` بحرف كبير. */
{
  const n = siNet();
  try {
    const r = await invite(SI_ENV, ADMIN, { ...INVITE, email:'supply@aldeyabi.com' });
    siT('دعوة بريد مصطفى (supply@) تُرفض — لا ملفّ ثانٍ ينقلب به الأدمن موظّفاً',
      r.status === 409 && !n.calls.some(c => c.url.includes('api.resend.com')),
      r.status !== 409 ? `status=${r.status} ${JSON.stringify(r.j)}` : '');
  } finally { n.restore(); }
}
{
  const n = siNet();
  try {
    const r = await invite(SI_ENV, ADMIN, { ...INVITE, email:'mahmoud@aldeyabi.com' });
    siT('ودعوة صفٍّ اسمه بحرف كبير (Mahmoud) تُرفض رغم اختلاف الحالة',
      r.status === 409, r.status !== 409 ? `status=${r.status}` : '');
  } finally { n.restore(); }
}
{
  const n = siNet();
  try {
    const r = await invite(SI_ENV, ADMIN, { ...INVITE, email:'ali.salem@aldeyabi.com' });
    const mail = n.calls.find(c => c.url.includes('api.resend.com'));
    const html = mail ? JSON.parse(mail.body).html : '';
    siT('وبريدٌ بنقطة يبقى اسم دخوله كما يشتقّه النظام (ali.salem لا alisalem)',
      r.status === 200 && html.includes('ali.salem') && !html.includes('alisalem'),
      r.status !== 200 ? `status=${r.status} ${JSON.stringify(r.j)}` : '');
    siT('والبريد يُعلِم المدعوّ باسم دخوله صراحةً', /اسم الدخول/.test(html));
  } finally { n.restore(); }
}

if (siFailed) { console.error(`\n❌ نقطة /api/staff-invite: ${siFailed} فشل`); process.exit(1); }
console.log(`\n✅ نقطة /api/staff-invite: ${siTotal}/${siTotal} PASS`);

/* ══════════════════════════════════════════════════════════════════════════
   (ح) ختم رمز الاعتماد البريديّ بإصدار الطلب (functions/api/_pr-shared.js)
   ─────────────────────────────────────────────────────────────────────────
   الثغرة (مُعاد إنتاجها على PostgreSQL قبل الإصلاح): رمز مسكوك على إصدار 1
   (كمية 5) اعتمد إصدار 2 (كمية 500) بضغطة في بريد يصف الكمية القديمة.
   القاعدة هي الحكم (`pr_transition_email` يفحص الختم)، وهنا نؤكّد أنّ الطبقة
   الخادمية **تختم** الرمز — وأنّها تبقى عاملة على قاعدة لم تُطبَّق عليها
   الهجرة بعدُ (نافذة ما بين النشر والهجرة)، فلا يتوقّف بريد الاعتماد.
   ══════════════════════════════════════════════════════════════════════════ */
const { notifyPending: prNotifyPending } = await import('../../functions/api/_pr-shared.js');

let tkTotal = 0, tkFailed = 0;
const tkT = (name, ok, detail = '') => {
  tkTotal++; if (!ok) tkFailed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${ok ? '' : `  — ${detail}`}`);
};

const TK_ENV = {
  SUPABASE_URL: 'https://db.example.co', SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
  RESEND_API_KEY: 're_test', SUPPLIERS_ORIGIN: 'https://suppliers.aldeyabi.com',
};
const TK_PR = { id: 'PR-DG2026-0007', title: 'طلب', department_id: 'DEP-OPS', requester: 'requester1' };
const TK_APPROVALS = [{ seq: 1, stage_label: 'اعتماد الحاجة', role_key: 'pr_approve_maintenance', approver: 'maintmgr', decision: 'pending' }];

/** شبكة مُقلَّدة: `revisionColumn:false` تحاكي قاعدة قبل الهجرة (PostgREST 400). */
function tkNet({ revisionColumn = true, requestRevision = 3, approvers = null } = {}) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url); const method = (o.method || 'GET').toUpperCase();
    const body = o.body ? JSON.parse(o.body) : null;
    calls.push({ url: u, method, body });
    if (u.includes('/proc_purchase_requests') && method === 'GET') {
      return new Response(JSON.stringify([{ revision: requestRevision }]), { status: 200 });
    }
    if (u.includes('/proc_users')) {
      const names = approvers || ['maintmgr'];
      // استعلام بريد شخص بعينه يعيد صفّه وحده؛ واستعلام حاملي الدور يعيدهم كلّهم.
      const one = names.find((x) => u.includes(encodeURIComponent(x)) || u.includes(x));
      const rows = (u.includes('select=email') && one ? [one] : names)
        .map((x) => ({ username: x, email: `${x}@aldeyabi.com`, active: true, is_away: false }));
      return new Response(JSON.stringify(rows), { status: 200 });
    }
    if (u.includes('/proc_email_tokens') && method === 'POST') {
      if (!revisionColumn && body && 'revision' in body) {
        return new Response(JSON.stringify({ code: 'PGRST204', message: "column 'revision' does not exist" }), { status: 400 });
      }
      return new Response('', { status: 201 });
    }
    if (u.includes('/proc_email_tokens')) return new Response('', { status: 204 });
    if (u.includes('api.resend.com')) return new Response(JSON.stringify({ id: 'sent' }), { status: 200 });
    return new Response('[]', { status: 200 });
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}
const tkInserts = (calls) => calls.filter((c) => c.url.includes('/proc_email_tokens') && c.method === 'POST');

console.log('\n── ختم رمز الاعتماد البريديّ بإصدار الطلب ──');
{
  const n = tkNet({ requestRevision: 3 });
  try {
    const res = await prNotifyPending(TK_ENV, TK_ENV.SUPABASE_URL, TK_PR, TK_APPROVALS, 'https://suppliers.aldeyabi.com');
    const ins = tkInserts(n.calls);
    tkT('الرمز يُسكّ مختوماً بإصدار الطلب الجاري', ins.length === 1 && ins[0].body.revision === 3,
      `inserts=${ins.length} revision=${ins[0] && ins[0].body.revision}`);
    tkT('والبريد أُرسل فعلاً', res && res.ok === true && n.calls.some((c) => c.url.includes('api.resend.com')));
  } finally { n.restore(); }
}
{
  /* إصدار الحمولة له الأولوية على أي قراءة.
     ⚠️ صُحِّح هذا التأكيد (2026-09-16): كان يشترط **صفر** استعلام على
     `/proc_purchase_requests` كبديلٍ عن «لا استعلام لكل معتمِد». وبعد أن صار
     البريد يحمل حقول القرار (مشروع/موعد/مبرّر) لزم استعلامٌ واحد يجلبها —
     فصفرٌ صار يعني «بريد أعمى». الثابت الحقيقيّ المحروس الآن: **قراءة واحدة
     لكل الإشعار مهما كثر المعتمِدون**، والإصدار من الحمولة لا من القراءة. */
  const n = tkNet({ requestRevision: 3 });
  try {
    await prNotifyPending(TK_ENV, TK_ENV.SUPABASE_URL, { ...TK_PR, revision: 9 }, TK_APPROVALS, 'https://x');
    const ins = tkInserts(n.calls);
    tkT('إصدار الحمولة يُستعمل ولو لزمت قراءة حقول القرار', ins[0] && ins[0].body.revision === 9,
      `revision=${ins[0] && ins[0].body.revision}`);
  } finally { n.restore(); }
}
{
  // ثلاثة معتمِدين مؤهَّلين ⇒ ثلاثة رموز وثلاث رسائل، لكن **قراءة طلب واحدة
  // وقراءة بنود واحدة**. الحارس يمنع عودة الاستعلام إلى داخل حلقة المعتمِدين.
  const n = tkNet({ requestRevision: 3, approvers: ['maintmgr', 'ops2', 'ops3'] });
  try {
    await prNotifyPending(TK_ENV, TK_ENV.SUPABASE_URL, TK_PR,
      [{ ...TK_APPROVALS[0], approver: null, role_key: 'pr_approve_maintenance' }], 'https://x');
    const prReads = n.calls.filter((c) => c.url.includes('/proc_purchase_requests') && c.method === 'GET').length;
    const itemReads = n.calls.filter((c) => c.url.includes('/proc_pr_items')).length;
    tkT('قراءة الطلب والبنود مرّة واحدة لا مرّة لكل معتمِد',
      prReads <= 1 && itemReads <= 1, `prReads=${prReads} itemReads=${itemReads}`);
  } finally { n.restore(); }
}
{
  // ⚠️ نافذة ما بين النشر وتطبيق الهجرة: العمود غير موجود ⇒ 400.
  // البريد أهمّ من الختم هنا — لا يجوز أن يبقى الطلب بلا بريد قرار.
  const n = tkNet({ revisionColumn: false, requestRevision: 2 });
  try {
    const res = await prNotifyPending(TK_ENV, TK_ENV.SUPABASE_URL, TK_PR, TK_APPROVALS, 'https://x');
    const ins = tkInserts(n.calls);
    tkT('قاعدة قبل الهجرة: يُعاد السكّ بلا ختم بدل إسقاط البريد',
      ins.length === 2 && 'revision' in ins[0].body && !('revision' in ins[1].body),
      `inserts=${ins.length}`);
    tkT('والبريد يصل رغم ذلك', res && res.ok === true && n.calls.some((c) => c.url.includes('api.resend.com')),
      JSON.stringify(res));
  } finally { n.restore(); }
}
{
  // إصدار غير معروف (تعذّر الاستعلام) ⇒ لا ختم مُلفَّق. الختم الخاطئ أسوأ من غيابه:
  // ختمٌ بـ1 على طلب إصداره 3 كان سيرفض كلَّ اعتماد بريديّ لذلك الطلب.
  const n = tkNet({ requestRevision: null });
  try {
    await prNotifyPending(TK_ENV, TK_ENV.SUPABASE_URL, TK_PR, TK_APPROVALS, 'https://x');
    const ins = tkInserts(n.calls);
    tkT('إصدار مجهول ⇒ لا ختم مُلفَّق', ins.length === 1 && !('revision' in ins[0].body),
      JSON.stringify(ins[0] && ins[0].body));
  } finally { n.restore(); }
}

if (tkFailed) { console.error(`\n❌ ختم رمز البريد: ${tkFailed} فشل`); process.exit(1); }
console.log(`\n✅ ختم رمز البريد بالإصدار: ${tkTotal}/${tkTotal} PASS`);

/* ═════════════════════════════════════════════════════════════════════════
   (ط) تفاصيل القرار داخل بريد الاعتماد (functions/api/_pr-shared.js)
   ─────────────────────────────────────────────────────────────────────────
   بلاغ المالك: «التمبلت يجب أن تكون واضحة فيه تفاصيل الطلب — المشروع أو الجهة
   وموعد التوريد المطلوب… بناءً على ماذا يقرّر وهو لا يعلم أي شيء عن الطلب؟»
   الجذر كان في `loadPR`: لا مشروع ولا موعد ولا مبرّر ولا بند واحد.
   التأكيدات **سلوكية**: تُشغّل بناء البريد فعلاً وتقرأ مُخرَجه.
   ══════════════════════════════════════════════════════════════════════════ */
const PRS = await import('../../functions/api/_pr-shared.js');
let dtTotal = 0, dtFailed = 0;
const dtT = (name, ok, detail = '') => {
  dtTotal++; if (!ok) dtFailed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${ok ? '' : `  — ${detail}`}`);
};
console.log('\n── تفاصيل القرار داخل بريد الاعتماد ──');
{
  const pr = {
    id: 'PR-DG2026-0003', title: 'مواد نظافة', project: 'جامعة الملك سعود',
    department: 'الصيانة والتشغيل', requester: 'mostafa.kishk', requester_name: 'مصطفى كشك',
    request_date: '2026-09-15', needed_by: '2099-01-20', priority: 'عاجل',
    justification: 'نفاد مخزون الموقع', est_total: 48500, currency: 'ر.س',
    revision: 2, return_reason: 'الكميات غير مطابقة للعقد', doc_name: 'طلب موقّع.pdf',
  };
  const items = Array.from({ length: 17 }, (_, i) => ({
    seq: i + 1, description: `صنف ${i + 1}`, unit: 'كرتون', requested_qty: 10 + i,
    stock_balance: 0, unit_price: 100 + i,
  }));
  const build = (money) => PRS.buildActionEmail(pr, 'https://x', 'https://x/api/pr-action?token=t', 'اعتماد الحاجة', items, money);
  const blind = build(false), rich = build(true);

  dtT('المشروع/الجهة يظهر — وهو أوّل ما شكا منه المالك', blind.includes('جامعة الملك سعود'));
  dtT('وموعد التوريد المطلوب بصيغة عربية', blind.includes('20 يناير 2099'));
  dtT('ومعه «باقٍ/تجاوز» فتصير الأولوية ملموسة', /باقٍ .*(يوم|أيام)/.test(blind));
  dtT('والأولوية ومقدّم الطلب وتاريخه', blind.includes('عاجل') && blind.includes('مصطفى كشك') && blind.includes('15 سبتمبر 2026'));
  dtT('ومبرّر الحاجة', blind.includes('نفاد مخزون الموقع'));
  dtT('وسبب الإرجاع السابق حين يكون الطلب منقَّحاً', blind.includes('الكميات غير مطابقة للعقد'));
  dtT('والبنود بكمياتها ووحداتها', blind.includes('البنود المطلوبة (17)') && blind.includes('صنف 1') && blind.includes('كرتون'));
  dtT('والقائمة الطويلة تُقصّ بإشارة صريحة لا تُبتَر بصمت', blind.includes('و5 بنود أخرى'));

  // ⚠️ أهمّ تأكيدين: البريد لا تحرسه RLS، فبوّابة المبالغ هي الحارس الوحيد.
  dtT('⚠️ بلا رؤية مالية: لا قيمة تقديرية ولا سعر وحدة',
    !blind.includes('48,500') && !blind.includes('سعر الوحدة') && !blind.includes('القيمة التقديرية'));
  dtT('ومع الرؤية المالية تظهر القيمة وسعر الوحدة',
    rich.includes('48,500') && rich.includes('سعر الوحدة'));

  // إجماليّ صفر لا يُطبَع «0 ر.س» (درس المحضر: رقمٌ مُلفَّق أسوأ من غيابه)
  const zero = PRS.buildActionEmail({ ...pr, est_total: 0 }, 'https://x', 'https://x?t=1', 'اعتماد', items, true);
  dtT('إجماليّ صفر لا يُطبَع قيمةً مُلفَّقة', !zero.includes('القيمة التقديرية'));

  // طلب بلا بنود: يُعلَن نقصاً لا يُقرأ سلامةً (درس «null يُسقِط الصفّ»)
  const noItems = PRS.buildActionEmail(pr, 'https://x', 'https://x?t=1', 'اعتماد', [], false);
  dtT('طلب بلا بنود يُعلِن ذلك صراحةً', noItems.includes('لا توجد بنود مسجّلة'));

  // مشروع غائب يُعلَن «غير محدّدة» (نفس قاعدة poProjectCell)
  const noProj = PRS.buildActionEmail({ ...pr, project: '' }, 'https://x', 'https://x?t=1', 'اعتماد', items, false);
  dtT('ومشروع غائب يُعلَن «غير محدّدة» لا يُترَك فراغاً', noProj.includes('غير محدّدة'));

  // بريد Outlook-آمن: جداول وأنماط سطرية لا flex/grid (درس قالب الدعوة)
  dtT('القالب بجداول وأنماط سطرية (لا flex/grid)',
    !/display\s*:\s*(flex|grid)/.test(blind) && blind.includes('role="presentation"'));

  // الحقن: قيمة حقل تحمل وسماً لا تُنفَّذ
  const xss = PRS.buildActionEmail({ ...pr, project: '<img src=x onerror=alert(1)>' }, 'https://x', 'https://x?t=1', 'اعتماد', items, false);
  dtT('قيم الحقول مُهرَّبة (لا حقن في البريد)', !xss.includes('<img src=x') && xss.includes('&lt;img'));

  // صيغة «بند» العربية مستقلّة عن صيغة «يوم»
  dtT('تمييز «بند» صحيح ولا يُشتقّ من صيغة الأيام',
    PRS.arItems(1) === 'بند واحد' && PRS.arItems(2) === 'بندان' && PRS.arItems(3) === '3 بنود' && PRS.arItems(11) === '11 بنداً');
  dtT('و«تجاوز الموعد» يُحسب للماضي', /تجاوز الموعد/.test(PRS.dueHint('2000-01-01').text));
}
if (dtFailed) { console.error(`\n❌ تفاصيل بريد الاعتماد: ${dtFailed} فشل`); process.exit(1); }

/* ══════════════════════════════════════════════════════════════════════════
   (ي) عنوان المراسلة مستقلّ عن بريد الدخول (functions/api/_pr-shared.js)
   ─────────────────────────────────────────────────────────────────────────
   بلاغ المالك 2026-09-16: بريد «طلب معتمد جاهز للمشتريات» كان يصل إلى
   `mahmoud@aldeyabi.com` — صندوق **شخص آخر** (محمود السيد) لا علاقة له بمحمود
   العامودي. الجذر أنّ العنوان **مُشتقّ** من ثابت في الكود لأن عمود `email` فارغ.
   وقرار المالك: لقسم المشتريات صندوق عامّ واحد (supply@) ولا بريد لموظّف بعينه.

   ⚠️ والتأكيدات **سلوكية**: تُشغّل حلّ المستلِمين فعلاً على شبكة مُقلَّدة، لأنّ
   فحصاً نصّيّاً على وجود `notify_email` كان سيمرّ حتى لو لم يصل العنوان للمُرسِل.
   ══════════════════════════════════════════════════════════════════════════ */
let neTotal = 0, neFailed = 0;
const neT = (name, ok, detail = '') => {
  neTotal++; if (!ok) neFailed++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${name}${ok ? '' : `  — ${detail}`}`);
};
console.log('\n── عنوان المراسلة مستقلّ عن بريد الدخول ──');
{
  // صفوف الإنتاج حرفيّاً: البريد فارغ للثلاثة، والقسم يتشارك supply@.
  const PROD_USERS = [
    { username: 'Abdullah', role: 'admin', email: null, notify_email: null, permissions: { can_manage_rfq: true }, pr_profile_key: 'module_admin', pr_permission_overrides: {} },
    { username: 'Mostafa',  role: 'admin', email: null, notify_email: null, permissions: { can_manage_rfq: true }, pr_profile_key: 'procurement_officer', pr_permission_overrides: {} },
    { username: 'Mahmoud',  role: 'user',  email: null, notify_email: 'supply@aldeyabi.com', permissions: { can_manage_rfq: true }, pr_profile_key: 'procurement_officer', pr_permission_overrides: {} },
    { username: 'mostafa.kishk', role: 'user', email: 'mostafa.kishk@aldeyabi.com', notify_email: null, permissions: {}, pr_profile_key: 'requester', pr_permission_overrides: {} },
  ];
  const env = { SUPABASE_SERVICE_ROLE_KEY: 'svc', RESEND_API_KEY: 'rk', NOTIFY_FROM: 'x <no@aldeyabi.com>' };
  const BASE = 'https://db.test';
  const strip = (row) => { const { notify_email, ...rest } = row; return rest; };

  // hasCol=false يحاكي قاعدة **قبل** الهجرة: PostgREST يردّ 400 على عمود مجهول.
  const mockNet = ({ hasCol = true, users = PROD_USERS } = {}) => {
    const sent = [];
    globalThis.fetch = async (url, opts = {}) => {
      const u = String(url);
      if (u.startsWith('https://api.resend.com')) {
        sent.push(JSON.parse(opts.body || '{}'));
        return { ok: true, json: async () => ({ id: 'e1' }) };
      }
      if (u.includes('/rest/v1/proc_users')) {
        if (!hasCol && u.includes('notify_email')) {
          return { ok: false, status: 400, json: async () => ({}), text: async () => 'column does not exist' };
        }
        const m = u.match(/username=eq\.([^&]+)/);
        let rows = users;
        if (m) { const want = decodeURIComponent(m[1]); rows = users.filter((x) => x.username === want); }
        return { ok: true, json: async () => rows.map((r) => (hasCol ? r : strip(r))) };
      }
      if (u.includes('/rest/v1/proc_pr_items')) return { ok: true, json: async () => [] };
      if (u.includes('/rest/v1/proc_purchase_requests')) return { ok: true, json: async () => [] };
      return { ok: true, json: async () => [] };
    };
    return sent;
  };
  const realFetch = globalThis.fetch;

  // ① الدالّة الخالصة — ترتيب الأفضليّة
  neT('notify_email يسبق email ويسبق الاشتقاق',
    PRS.rowNotifyEmail({ username: 'Mahmoud', email: 'mahmoud@aldeyabi.com', notify_email: 'supply@aldeyabi.com' }) === 'supply@aldeyabi.com');
  neT('وبلا notify_email يُستعمَل بريد الدخول المخزَّن',
    PRS.rowNotifyEmail({ username: 'x', email: 'Real@Aldeyabi.com', notify_email: null }) === 'real@aldeyabi.com');
  neT('⚠️ وبلا الاثنين يسقط للاشتقاق — وهو بالضبط ما أرسل البريد لصندوق غريب',
    PRS.rowNotifyEmail({ username: 'Mahmoud', email: null, notify_email: null }) === 'mahmoud@aldeyabi.com');
  neT('وعنوان خارج نطاق الشركة يُتجاهَل (لا يصله بريد أصلاً فوعدُه كاذب)',
    PRS.rowNotifyEmail({ username: 'Mahmoud', email: null, notify_email: 'x@gmail.com' }) === 'mahmoud@aldeyabi.com');

  // ② المسار الحقيقيّ: بريد المشتريات لا يصل الصندوق الغريب
  {
    const sent = mockNet();
    const res = await PRS.notifyProcurement(env, BASE, { id: 'PR-1', requester: 'mostafa.kishk' }, 'https://x');
    const to = (sent[0] && sent[0].to) || [];
    neT('بريد المشتريات لا يصل mahmoud@ (صندوق شخص آخر)', !to.includes('mahmoud@aldeyabi.com'), JSON.stringify(to));
    neT('ويصل صندوق القسم supply@', to.includes('supply@aldeyabi.com'), JSON.stringify(to));
    neT('ومرّة واحدة رغم أنّ موظّفَين يتشاركانه', to.filter((e) => e === 'supply@aldeyabi.com').length === 1);
    neT('ومقدّم الطلب مستثنى من نسخة المشتريات', !to.includes('mostafa.kishk@aldeyabi.com') && res.ok !== false);
  }

  // ③ نفس الحارس على المسار الثاني (ردّ الطالب على استفسار)
  {
    const sent = mockNet();
    await PRS.notifyProcurementEvent(env, BASE, { id: 'PR-1', requester: 'mostafa.kishk', proc_started_by: 'Mahmoud' },
      'requester_replied', 'https://x', 'ردّ');
    const to = (sent[0] && sent[0].to) || [];
    neT('وردّ الطالب يذهب لصندوق القسم لا للصندوق الغريب',
      to.includes('supply@aldeyabi.com') && !to.includes('mahmoud@aldeyabi.com'), JSON.stringify(to));
  }

  // ④ رمز الاعتماد بضغطة — أخطر بريد، فلا يُسلَّم لصندوق غريب
  {
    const sent = mockNet();
    const e = await PRS.userEmail(env, BASE, 'Mahmoud');
    neT('userEmail (مسار رموز الاعتماد) يقرأ notify_email', e === 'supply@aldeyabi.com', e);
    void sent;
  }

  // ⑤ التسامح: قاعدة قبل الهجرة لا تُسقِط البريد كلّه
  {
    const sent = mockNet({ hasCol: false });
    await PRS.notifyProcurement(env, BASE, { id: 'PR-1', requester: 'mostafa.kishk' }, 'https://x');
    const to = (sent[0] && sent[0].to) || [];
    neT('قاعدة قبل الهجرة: البريد يُرسَل ولا ينقطع', to.length > 0, JSON.stringify(to));
    const e2 = await PRS.userEmail(env, BASE, 'mostafa.kishk');
    neT('وuserEmail يسقط للأعمدة القديمة بلا خطأ', e2 === 'mostafa.kishk@aldeyabi.com', e2);
  }

  globalThis.fetch = realFetch;
}
if (neFailed) { console.error(`\n❌ عنوان المراسلة: ${neFailed} فشل`); process.exit(1); }
console.log(`\n✅ تفاصيل القرار في بريد الاعتماد: ${dtTotal}/${dtTotal} PASS`);
