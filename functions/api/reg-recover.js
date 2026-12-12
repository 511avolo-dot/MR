/**
 * /api/reg-recover — «نسيت رقم طلبي» و«اطلب رابط تحديث» من صفحة التسجيل (2026-12-12)
 * ════════════════════════════════════════════════════════════════════════════
 * تنبيه «منشأتكم مسجّلة مسبقاً» (reg_cr_status) يوجّه المورّد إلى «تتبّع طلبي» — وهو يشترط
 * رقم الطلب المرسَل في بريد الاستلام. من فقد البريد كان طريقه مسدوداً، والمعتمَد الذي يريد
 * التحديث لا يملك إلا mailto. هذه النقطة تُكمل الحلقة بلا كشف أيّ شيء:
 *
 *   POST { cr, action }   (عامّ — صفحة التسجيل بلا حساب، same-origin)
 *     action = 'resend' ⇒ يُرسَل رقم الطلب (ورابط الاستكمال إن كان «يحتاج تعديل»)
 *                         إلى **البريد المخزَّن في الطلب نفسه** — لا عنوان من العميل.
 *     action = 'update' ⇒ للمعتمَد فقط: تنبيه في جرس المراجِعين + تأكيد للمورّد بالبريد
 *                         المخزَّن. المراجِع يقرّر ويُرسل رابط التحديث من شاشة التسجيلات.
 *
 * ⚠️ الردّ واحدٌ دائماً `{ok:true}` — وُجد الطلب أم لا، أُرسل البريد أم خُنِق — فلا تصير النقطة
 *    أوراكل لتعداد السجلات التجارية. (GET يكشف جاهزية الإعداد فقط، منطقيات بلا قيم.)
 * ⚠️ خانق لكل طلب: مرّة كل 15 دقيقة لكل (طلب · إجراء)، مقيَّد في proc_audit_log — فلا
 *    يُستعمَل لإغراق بريد مورّد.
 * ⚠️ لا مبالغ ولا بيانات غير رقم الطلب واسم المنشأة في البريد، والرفض لا يُكشَف (لا يُرسَل له شيء).
 */
import { fromAddress, replyTo, htmlToText, publicOrigin } from './_pr-shared.js';

export const RECOVER_THROTTLE_MIN = 15;
const ACTIONS = new Set(['resend', 'update']);
const LIVE = ['pending', 'needs_revision', 'approved'];
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
function sameOrigin(request) {
  const host = request.headers.get('host');
  const src = request.headers.get('origin') || request.headers.get('referer');
  if (!host || !src) return false;
  try { return new URL(src).host === host; } catch (_) { return false; }
}
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const configured = (env) => !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY && env.RESEND_API_KEY);
const svc = (env) => ({
  apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
  'Content-Type': 'application/json',
});
export function crDigits(v) {
  const d = String(v == null ? '' : v).replace(/\D/g, '');
  return d.length >= 7 && d.length <= 15 ? d : '';
}
/* الطلب الأحدث الحيّ لهذا السجل. المعتمد يتقدّم (هو المنشأة القائمة)، ثمّ الأحدث تقديماً. */
export function pickRegistration(rows, cr) {
  const rank = { approved: 0, needs_revision: 1, pending: 2 };
  return (rows || [])
    .filter(r => r && crDigits(r.commercial_reg) === cr && LIVE.includes(r.status))
    .sort((a, b) => (rank[a.status] - rank[b.status])
      || String(b.submitted_at || '').localeCompare(String(a.submitted_at || '')))[0] || null;
}
export function recipientOf(row) {
  const to = String((row && (row.contact_email || row.email)) || '').trim();
  return EMAIL_RE.test(to) ? to : '';
}

export function recoverEmail(kind, row, links) {
  const B = { navy: '#0B1B36', gold: '#B8923D', ink: '#1f2937', soft: '#6b7280', line: '#e6e8ee', wash: '#f6f4ee' };
  const name = esc(row.legal_name_ar || row.legal_name_en || '');
  const id = esc(row.id);
  const btn = (href, ar, en) => href
    ? `<tr><td style="padding:6px 0"><a href="${esc(href)}" style="display:inline-block;background:${B.navy};color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;font-size:14px">${ar} · ${en}</a></td></tr>` : '';
  let subject, bodyAr, bodyEn, buttons = '';
  if (kind === 'update') {
    subject = 'استلمنا طلب تحديث بياناتكم — مجموعة الذيابي | Update request received';
    bodyAr = `استلمنا طلبكم لتحديث بيانات منشأتكم المسجّلة لدينا. سيراجعه فريق المشتريات ويرسل إليكم رابط تحديث خاصّاً على هذا البريد. بياناتكم المعتمدة الحالية تبقى سارية.`;
    bodyEn = `We received your request to update your registered company details. Our procurement team will review it and send you a private update link to this email. Your current approved details remain valid.`;
  } else {
    subject = `رقم طلب تسجيلكم ${row.id} — مجموعة الذيابي | Your application number`;
    bodyAr = row.status === 'needs_revision'
      ? `طلبتم رقم طلب تسجيلكم. طلبكم بحاجة إلى استكمال بعض البيانات — يمكنكم فتحه مباشرةً عبر الزر أدناه.`
      : `طلبتم رقم طلب تسجيلكم. يمكنكم متابعة حالته في أي وقت عبر «تتبّع طلبي» برقم الطلب والسجل التجاري.`;
    bodyEn = row.status === 'needs_revision'
      ? `You requested your application number. Your application needs some details completed — open it directly with the button below.`
      : `You requested your application number. Track its status anytime via “Track my application” using this number and your CR.`;
    buttons = btn(links.resume, 'استكمال الطلب', 'Complete application') + btn(links.track, 'تتبّع طلبي', 'Track application');
  }
  const html = `<!doctype html><html lang="ar" dir="rtl"><body style="margin:0;background:${B.wash};font-family:Tahoma,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${B.wash}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid ${B.line};border-radius:14px">
<tr><td style="background:${B.navy};color:#fff;padding:18px 24px;border-radius:14px 14px 0 0;font-size:15px;font-weight:700">مجموعة الذيابي · بوابة الموردين</td></tr>
<tr><td style="padding:22px 24px;color:${B.ink};font-size:14px;line-height:1.9">
${name ? `<div style="font-weight:700;margin-bottom:8px">${name}</div>` : ''}
<p style="margin:0 0 12px">${bodyAr}</p>
${kind === 'resend' ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 14px"><tr><td style="border:1px solid ${B.gold};border-radius:10px;padding:10px 16px;font-size:13px;color:${B.soft}">رقم الطلب · Application No.<div dir="ltr" style="font-family:Consolas,monospace;font-size:20px;font-weight:700;color:${B.navy};letter-spacing:.04em">${id}</div></td></tr></table>` : ''}
<table role="presentation" cellpadding="0" cellspacing="0">${buttons}</table>
<p dir="ltr" style="margin:14px 0 0;color:${B.soft};font-size:13px;text-align:left">${bodyEn}</p>
<p style="margin:16px 0 0;color:${B.soft};font-size:12px">إن لم تطلبوا هذه الرسالة فتجاهلوها — لم يتغيّر شيء في طلبكم.</p>
</td></tr></table></td></tr></table></body></html>`;
  return { subject, html };
}

async function recentlyDone(env, base, id, action) {
  const since = new Date(Date.now() - RECOVER_THROTTLE_MIN * 60000).toISOString();
  const r = await fetch(`${base}/rest/v1/proc_audit_log?entity_type=eq.reg_recover&entity_id=eq.${encodeURIComponent(id)}`
    + `&action=eq.${action}&ts=gte.${encodeURIComponent(since)}&select=id&limit=1`, { headers: svc(env) });
  if (!r.ok) return true;              // تعذّر قراءة الخانق ⇒ لا إرسال (فشل مغلق ضدّ الإغراق)
  const rows = await r.json().catch(() => null);
  return !Array.isArray(rows) || rows.length > 0;
}
async function audit(env, base, entry) {
  try {
    await fetch(`${base}/rest/v1/proc_audit_log`, {
      method: 'POST', headers: { ...svc(env), Prefer: 'return=minimal' }, body: JSON.stringify([entry]),
    });
  } catch (_) {}
}
async function notifyReviewers(env, base, row) {
  const ur = await fetch(`${base}/rest/v1/proc_users?select=username,role,active,permissions,scope_sectors&active=eq.true`, { headers: svc(env) });
  if (!ur.ok) return 0;
  const users = await ur.json().catch(() => []);
  const name = row.legal_name_ar || row.legal_name_en || row.id;
  const scoped = (u) => Array.isArray(u.scope_sectors) && u.scope_sectors.length > 0;
  const recips = (Array.isArray(users) ? users : []).filter(u => u.username && !scoped(u)
    && (u.role === 'admin' || !u.permissions || u.permissions.can_review_registrations !== false));
  const notifs = recips.map(u => ({
    id: 'ntf_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7) + '_' + u.username,
    recipient: u.username, type: 'system',
    title: 'مورّد معتمد يطلب تحديث بياناته',
    body: `${name} (${row.id}) — أرسِل له رابط التحديث من تفاصيل الطلب`,
    link: 'registrations', read: false,
  }));
  if (!notifs.length) return 0;
  const r = await fetch(`${base}/rest/v1/proc_notifications`, {
    method: 'POST', headers: { ...svc(env), Prefer: 'return=minimal' }, body: JSON.stringify(notifs),
  });
  return r.ok ? notifs.length : 0;
}

export async function onRequestGet({ env }) {
  return json({ ok: configured(env), checks: {
    supabase_url: !!env.SUPABASE_URL, service_key: !!env.SUPABASE_SERVICE_ROLE_KEY, resend: !!env.RESEND_API_KEY } });
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: 'origin غير مصرّح' }, 403);
  let p; try { p = await request.json(); } catch (_) { return json({ error: 'JSON غير صالح' }, 400); }
  const action = String((p && p.action) || '');
  const cr = crDigits(p && p.cr);
  if (!ACTIONS.has(action) || !cr) return json({ error: 'مدخلات غير صالحة' }, 400);
  const done = () => json({ ok: true });      // الردّ الموحّد — لا يكشف وجوداً ولا حالة
  if (!configured(env)) { console.error('[reg-recover] not_configured'); return done(); }
  const base = String(env.SUPABASE_URL).replace(/\/+$/, '');

  let row = null;
  try {
    // السجل يُخزَّن كما كُتب (قد يحمل مسافات)، فالمطابقة بعد التطبيع على الخادم.
    const r = await fetch(`${base}/rest/v1/proc_supplier_registrations?status=in.(${LIVE.join(',')})`
      + `&commercial_reg=not.is.null&select=id,commercial_reg,status,submitted_at,legal_name_ar,legal_name_en,email,contact_email,revision_token&limit=5000`,
      { headers: svc(env) });
    if (!r.ok) return done();
    row = pickRegistration(await r.json().catch(() => []), cr);
  } catch (_) { return done(); }
  if (!row) return done();
  if (action === 'update' && row.status !== 'approved') return done();
  const to = recipientOf(row);
  if (!to) return done();
  try { if (await recentlyDone(env, base, row.id, action)) return done(); } catch (_) { return done(); }

  let origin = ''; try { origin = new URL(request.headers.get('origin') || request.headers.get('referer')).origin; } catch (_) {}
  origin = publicOrigin(env, origin);
  const links = {
    track: origin ? `${origin}/register.html?track=${encodeURIComponent(row.id)}` : '',
    resume: (row.status === 'needs_revision' && row.revision_token && origin)
      ? `${origin}/register.html?resume=${encodeURIComponent(row.id)}&t=${encodeURIComponent(row.revision_token)}` : '',
  };
  let notified = 0;
  if (action === 'update') { try { notified = await notifyReviewers(env, base, row); } catch (_) {} }
  const { subject, html } = recoverEmail(action, row, links);
  let sent = false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: fromAddress(env), to: [to], subject, html, text: htmlToText(html), reply_to: replyTo(env) }),
    });
    sent = r.ok;
  } catch (_) {}
  // يُقيَّد حتى فشل البريد حين وصل التنبيه للمراجِعين — وإلّا كرّرت الإعادة التنبيه
  if (sent || notified) {
    await audit(env, base, {
      username: 'supplier', display_name: 'بوابة الموردين', user_role: 'public',
      action, entity_type: 'reg_recover', entity_id: row.id,
      new_value: { sent, notified, status: row.status }, meta: { kind: 'reg_recover' },
    });
  }
  return done();
}
