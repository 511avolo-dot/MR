/**
 * تأكيدات /api/reg-recover — «نسيت رقم طلبي» و«اطلب رابط تحديث» (2026-12-12)
 * ════════════════════════════════════════════════════════════════════════════
 * سلوكيّة على شبكة مُقلَّدة: تُشغّل النقطة الحقيقية وتقرأ ما أُرسل لـResend وما كُتب
 * في الجرس والتدقيق. الحرّاس: الردّ الموحّد (لا أوراكل) · البريد لعنوان الطلب المخزَّن
 * وحده · الرفض لا يُكشَف · «رابط التحديث» للمعتمد وحده · الخانق وفشله المغلق ·
 * المراجِع المُنطَّق لا يُنبَّه.
 *
 * التشغيل:  node db/portal-tests/reg-recover.test.mjs   (خروج غير صفري عند أي فشل)
 */
const ep = await import('../../functions/api/reg-recover.js');

let failed = 0, total = 0;
const T = (name, cond, extra = '') => {
  total++; if (!cond) failed++;
  console.log(`${cond ? '✓' : '✗ FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
};

const ENV = {
  SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc-key',
  RESEND_API_KEY: 're_test', PUBLIC_ORIGIN: 'https://suppliers.aldeyabi.com',
};
const REGS = [
  { id: 'DG-PEND01', commercial_reg: '1010 555 002', status: 'pending', submitted_at: '2026-12-01', legal_name_ar: 'معلّقة', contact_email: 'pend@x.sa', email: 'co@x.sa' },
  { id: 'DG-REV001', commercial_reg: '1010555003', status: 'needs_revision', submitted_at: '2026-12-02', legal_name_ar: 'بانتظار تعديل', email: 'rev@x.sa', revision_token: 'tok123' },
  { id: 'DG-APPR01', commercial_reg: '1010555001', status: 'approved', submitted_at: '2026-11-01', legal_name_ar: 'معتمدة', contact_email: 'appr@x.sa' },
  { id: 'DG-NOMAIL', commercial_reg: '1010555006', status: 'pending', submitted_at: '2026-12-03', legal_name_ar: 'بلا بريد', email: '—' },
];
const USERS = [
  { username: 'rev', role: 'user', active: true, permissions: { can_review_registrations: true }, scope_sectors: null },
  { username: 'boss', role: 'admin', active: true, permissions: {}, scope_sectors: null },
  { username: 'field', role: 'user', active: true, permissions: {}, scope_sectors: ['الصيانة والتشغيل'] },
  { username: 'norev', role: 'user', active: true, permissions: { can_review_registrations: false }, scope_sectors: null },
];

function net(o = {}) {
  const calls = { resend: [], notifs: [], audit: [], regsQuery: null, rpc: [] };
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url), m = (init.method || 'GET').toUpperCase();
    const ok = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (u.startsWith('https://api.resend.com')) { calls.resend.push(JSON.parse(init.body)); return ok({ id: 'em' }); }
    if (u.includes('/rpc/self_request_registration_update')) {
      calls.rpc.push({ body: JSON.parse(init.body), auth: (init.headers || {}).Authorization });
      if (o.rpcFail) return new Response('x', { status: 404 });
      return ok(o.selfRes || { state: 'link', token: 'f'.repeat(64), reused: false, expires_at: '2026-12-26T10:00:00Z', by_reviewer: false });
    }
    if (u.includes('/proc_supplier_registrations')) {
      calls.regsQuery = u;
      if (o.regsFail) return new Response('x', { status: 500 });
      // يحاكي PostgREST: الحالات الحيّة فقط (status=in.(...))
      const live = ['pending', 'needs_revision', 'approved'];
      return ok((o.regs || REGS).filter(r => live.includes(r.status)));
    }
    if (u.includes('/proc_audit_log')) {
      if (m === 'POST') { calls.audit.push(...JSON.parse(init.body)); return new Response('', { status: 201 }); }
      if (o.throttleFail) return new Response('x', { status: 500 });
      return ok(o.recent ? [{ id: 1 }] : []);
    }
    if (u.includes('/proc_users')) return ok(USERS);
    if (u.includes('/proc_notifications')) { calls.notifs.push(...JSON.parse(init.body)); return new Response('', { status: 201 }); }
    return new Response('not mocked: ' + u, { status: 599 });
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}
const req = (body, origin = 'https://suppliers.aldeyabi.com') => new Request('https://suppliers.aldeyabi.com/api/reg-recover', {
  method: 'POST', headers: { 'Content-Type': 'application/json', host: 'suppliers.aldeyabi.com', origin }, body: JSON.stringify(body) });
async function run(body, o = {}, env = ENV, origin) {
  const n = net(o);
  try {
    const res = await ep.onRequestPost({ request: req(body, origin), env });
    return { status: res.status, body: await res.text(), ...n.calls };
  } finally { n.restore(); }
}

/* ── المدخلات والأصل ── */
T('أصل مختلف ⇒ 403', (await run({ action: 'resend', cr: '1010555002' }, {}, ENV, 'https://evil.example')).status === 403);
T('سجلّ قصير ⇒ 400 بلا أي استعلام', (r => r.status === 400 && !r.regsQuery)(await run({ action: 'resend', cr: '1234' })));
T('إجراء مجهول ⇒ 400', (await run({ action: 'delete', cr: '1010555002' })).status === 400);

/* ── الردّ الموحّد ── */
const same = [];
for (const c of ['1010555002', '9999999999', '1010555004']) same.push((await run({ action: 'resend', cr: c })).body);
T('الردّ واحدٌ حرفيّاً: طلب موجود · غير موجود · مرفوض', new Set(same).size === 1 && same[0] === '{"ok":true}', same.join(' | '));

/* ── resend ── */
let r = await run({ action: 'resend', cr: '1010-555-002', to: 'attacker@evil.example' });
T('resend: بريد واحد إلى بريد مسؤول التواصل المخزَّن (السجل يُطبَّع)', r.resend.length === 1 && r.resend[0].to.length === 1 && r.resend[0].to[0] === 'pend@x.sa', JSON.stringify(r.resend.map(x => x.to)));
T('resend: عنوان يرسله العميل يُتجاهَل', !JSON.stringify(r.resend).includes('evil.example'));
T('resend: البريد يحمل رقم الطلب ورابط التتبّع', /DG-PEND01/.test(r.resend[0]?.html || '') && /register\.html\?track=DG-PEND01/.test(r.resend[0]?.html || ''));
T('resend: لا رابط استكمال لطلب قيد المراجعة', !/resume=/.test(r.resend[0]?.html || ''));
T('resend: نسخة نصّية مرفقة (ليست HTML فقط)', typeof r.resend[0]?.text === 'string' && /DG-PEND01/.test(r.resend[0].text));
T('resend: يُقيَّد في التدقيق للخانق', r.audit.length === 1 && r.audit[0].entity_type === 'reg_recover' && r.audit[0].action === 'resend' && r.audit[0].entity_id === 'DG-PEND01');
T('الاستعلام يطلب الحالات الحيّة وأعمدة آمنة فقط (لا آيبان ولا وثائق)', /status=in\.\(pending,needs_revision,approved\)/.test(r.regsQuery) && !/iban|doc_paths|account/.test(r.regsQuery));
r = await run({ action: 'resend', cr: '1010555003' });
T('resend لـ«يحتاج تعديل»: رابط الاستكمال برمزه يصل البريد المخزَّن', r.resend.length === 1 && r.resend[0].to[0] === 'rev@x.sa' && /register\.html\?resume=DG-REV001&amp;t=tok123|register\.html\?resume=DG-REV001&t=tok123/.test(r.resend[0].html));
r = await run({ action: 'resend', cr: '1010555004' }, { regs: [{ id: 'DG-REJ', commercial_reg: '1010555004', status: 'rejected', email: 'rej@x.sa' }] });
T('المرفوض: لا بريد ولا تدقيق (الرفض لا يُكشَف)', r.resend.length === 0 && r.audit.length === 0);
r = await run({ action: 'resend', cr: '1010555006' });
T('بلا بريد صالح في الطلب: لا إرسال', r.resend.length === 0);

/* ── update ── */
r = await run({ action: 'update', cr: '1010555002' });
T('update لطلب غير معتمد: لا تنبيه ولا بريد', r.resend.length === 0 && r.notifs.length === 0);
r = await run({ action: 'update', cr: '1010555001' });
T('update للمعتمد: تنبيه في جرس المراجِعين', r.notifs.length === 2 && r.notifs.every(n => n.link === 'registrations' && /DG-APPR01/.test(n.body)), JSON.stringify(r.notifs.map(n => n.recipient)));
T('المراجِع المُنطَّق ومن سُحبت منه المراجعة لا يُنبَّهان', !r.notifs.some(n => n.recipient === 'field' || n.recipient === 'norev'));
T('update («المساعدة»): تأكيد للمورّد على بريده المخزَّن بلا رابط تحديث', r.resend.length === 1 && r.resend[0].to[0] === 'appr@x.sa' && !/update=/.test(r.resend[0].html) && /المساعدة/.test(r.resend[0].subject));
T('update: التنبيه يطلب التواصل والتحقّق من البريد المسجّل', r.notifs.every(n => /المساعدة/.test(n.title) && /البريد المسجّل/.test(n.body)));
T('update: لا يُصدَر رابط تحديث في القاعدة', r.rpc.length === 0);

/* ── selfupdate — رابط التحديث الذاتيّ ── */
r = await run({ action: 'selfupdate', cr: '1010555001', to: 'attacker@evil.example' });
T('selfupdate: الرابط يُصدَر في القاعدة بمفتاح الخدمة للطلب المعتمد', r.rpc.length === 1 && r.rpc[0].body.p_id === 'DG-APPR01' && r.rpc[0].auth === 'Bearer svc-key');
T('selfupdate: بريد واحد إلى البريد المخزَّن وحده', r.resend.length === 1 && r.resend[0].to.length === 1 && r.resend[0].to[0] === 'appr@x.sa' && !JSON.stringify(r.resend).includes('evil.example'));
T('selfupdate: البريد يحمل رابط التحديث برمزه', /register\.html\?update=DG-APPR01&(amp;)?t=f{64}/.test(r.resend[0]?.html || ''));
T('selfupdate: البريد يشرح الخطوات الثلاث ويذكر الأجل', /<ol/.test(r.resend[0]?.html || '') && (r.resend[0].html.match(/<li>/g) || []).length === 3 && /صالح حتى/.test(r.resend[0].html) && /valid until/.test(r.resend[0].html));
T('selfupdate: يقول إن البيانات الحالية سارية حتى المراجعة', /تبقى سارية/.test(r.resend[0]?.html || ''));
T('selfupdate: يُقيَّد بإجرائه وحالة الرابط', r.audit.length === 1 && r.audit[0].action === 'selfupdate' && r.audit[0].new_value.link_state === 'link' && r.audit[0].new_value.reused === false);
T('selfupdate: لا تنبيه للمراجِعين (المورّد يخدم نفسه)', r.notifs.length === 0);
T('الردّ موحّد في selfupdate أيضاً', r.body === '{"ok":true}');
r = await run({ action: 'selfupdate', cr: '1010555001' }, { selfRes: { state: 'link', token: 'e'.repeat(64), reused: true, expires_at: '2026-12-20T10:00:00Z', by_reviewer: true } });
T('selfupdate برابط المراجِع الحيّ: الرمز نفسه + تنويه بأنه رابط المشتريات', /t=e{64}/.test(r.resend[0]?.html || '') && /أرسله فريق المشتريات سابقاً/.test(r.resend[0].html));
r = await run({ action: 'selfupdate', cr: '1010555001' }, { selfRes: { state: 'under_review', submitted_at: '2026-12-10T08:00:00Z' } });
T('selfupdate وتحديثٌ قيد المراجعة: بريد «قيد المراجعة» بلا رابط', r.resend.length === 1 && /قيد المراجعة/.test(r.resend[0].subject) && !/update=/.test(r.resend[0].html));
r = await run({ action: 'selfupdate', cr: '1010555001' }, { rpcFail: true });
T('تعذّر إصدار الرابط (هجرة غير مطبَّقة) ⇒ لا بريد بلا رابط', r.resend.length === 0 && r.body === '{"ok":true}');
r = await run({ action: 'selfupdate', cr: '1010555001' }, { selfRes: { state: 'link', token: '<script>' } });
T('رمزٌ بشكل غير متوقَّع ⇒ لا يُضمَّن في بريد', r.resend.length === 0);
r = await run({ action: 'selfupdate', cr: '1010555001' }, { selfRes: { state: 'not_eligible' } });
T('not_eligible ⇒ لا بريد', r.resend.length === 0);
r = await run({ action: 'selfupdate', cr: '1010555003' });
T('selfupdate لطلب «يحتاج تعديل»: رابط الاستكمال بدل التحديث، بلا إصدار رمز', r.rpc.length === 0 && r.resend.length === 1 && /resume=DG-REV001/.test(r.resend[0].html) && !/update=/.test(r.resend[0].html));
r = await run({ action: 'selfupdate', cr: '1010555001' }, { recent: true });
T('selfupdate خلال 15 دقيقة ⇒ لا إصدار ولا بريد', r.rpc.length === 0 && r.resend.length === 0);
r = await run({ action: 'selfupdate', cr: '1010555001' }, { throttleFail: true });
T('selfupdate وتعذّر الخانق ⇒ لا إصدار (فشل مغلق)', r.rpc.length === 0 && r.resend.length === 0);

/* ── الخانق ── */
r = await run({ action: 'resend', cr: '1010555002' }, { recent: true });
T('أُرسل خلال 15 دقيقة ⇒ لا إرسال ثانٍ (والردّ نفسه)', r.resend.length === 0 && r.body === '{"ok":true}');
r = await run({ action: 'resend', cr: '1010555002' }, { throttleFail: true });
T('تعذّر قراءة الخانق ⇒ لا إرسال (فشل مغلق ضدّ الإغراق)', r.resend.length === 0);
r = await run({ action: 'resend', cr: '1010555002' }, { regsFail: true });
T('تعذّر قراءة الطلبات ⇒ الردّ الموحّد بلا إرسال', r.resend.length === 0 && r.body === '{"ok":true}');

/* ── الإعداد ── */
r = await run({ action: 'resend', cr: '1010555002' }, {}, { SUPABASE_URL: 'x' });
T('بلا إعداد ⇒ الردّ الموحّد بلا أي طلب شبكة', r.body === '{"ok":true}' && !r.regsQuery && r.resend.length === 0);
const g = await ep.onRequestGet({ env: ENV }); const gj = await g.json();
T('GET يكشف الجاهزية بمنطقيات فقط', gj.ok === true && gj.checks && !JSON.stringify(gj).includes('svc-key'));

/* ── الدوالّ الخالصة ── */
T('crDigits: تطبيع ورفض القصير والطويل', ep.crDigits(' 1010-555 001 ') === '1010555001' && ep.crDigits('123') === '' && ep.crDigits('1'.repeat(16)) === '');
T('pickRegistration: المعتمد يتقدّم على الأحدث المعلّق للسجل نفسه', ep.pickRegistration([
  { id: 'A', commercial_reg: '1010555009', status: 'pending', submitted_at: '2026-12-10' },
  { id: 'B', commercial_reg: '1010555009', status: 'approved', submitted_at: '2026-01-01' }], '1010555009').id === 'B');

console.log(`\n${total - failed}/${total} — reg-recover`);
process.exit(failed ? 1 : 0);
