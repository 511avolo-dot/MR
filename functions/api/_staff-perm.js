/**
 * هل يملك صاحب هذه الجلسة هذه الصلاحية؟ — يسأل القاعدة بهويّته هو (`proc_has_perm`).
 *
 * ⚠️ «جلسة صالحة» ليست صلاحية: كانت نقاط وثائق الموردين وبريدهم تكتفي بأنّ المتصل
 * موظّف، فصاحب قطاعٍ بشاشتين يفتح وثيقة مورّد أو يراسله بنداء مباشر.
 * فشل مغلق: أي تعذّر ⇒ false. الملفّ بشرطة سفلية فلا يصير مساراً.
 */
export async function callerHasPerm(env, request, ...keys) {
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '';
  const auth = request.headers.get('authorization') || '';
  const jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!base || !key || !jwt) return false;
  for (const k of keys) {
    try {
      const r = await fetch(`${base}/rest/v1/rpc/proc_has_perm`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_key: k, p_office_default: false }),
      });
      if (r.ok && (await r.json()) === true) return true;
    } catch (_) { /* فشل مغلق */ }
  }
  return false;
}
