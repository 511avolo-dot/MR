/**
 * هل يملك صاحب هذه الجلسة هذه الصلاحية؟ — يسأل القاعدة بهويّته هو (`proc_has_perm`).
 *
 * ⚠️ «جلسة صالحة» ليست صلاحية: كانت نقاط وثائق الموردين وبريدهم تكتفي بأنّ المتصل
 * موظّف، فصاحب قطاعٍ بشاشتين يفتح وثيقة مورّد أو يراسله بنداء مباشر.
 * فشل مغلق: أي تعذّر ⇒ false. الملفّ بشرطة سفلية فلا يصير مساراً.
 */
export async function callerHasPerm(env, request, ...keys) {
  for (const k of keys) {
    if (await callerRpc(env, request, 'proc_has_perm', { p_key: k, p_office_default: false })) return true;
  }
  return false;
}
/** هل يرى صاحب الجلسة هذا الطلب؟ (سياسة القاعدة نفسها) */
export async function callerSeesRequest(env, request, prId) {
  return callerRpc(env, request, 'proc_can_see_pr', { p_pr_id: prId });
}
async function callerRpc(env, request, fn, args) {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '';
  const auth = request.headers.get('authorization') || '';
  const jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!base || !key || !jwt) return false;
  try {
    const r = await fetch(`${base}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    return r.ok && (await r.json()) === true;
  } catch (_) { return false; }
}
