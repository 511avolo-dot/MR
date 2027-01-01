/**
 * Cloudflare Pages Function — إدارة مستخدمي Supabase Auth بأمان
 * --------------------------------------------------------------
 * تتيح للوحة الإدارة إنشاء/حذف المستخدمين وإعادة تعيين كلمات المرور وتعطيلها،
 * دون وضع مفتاح service_role في المتصفح.
 *
 * الإعداد (أسرار بيئة Cloudflare Pages):
 *   SUPABASE_URL                 رابط مشروع Supabase
 *   SUPABASE_SERVICE_ROLE_KEY    مفتاح service_role (سرّ — لا يُكشف للعميل أبداً)
 *
 * الأمان:
 *   - يجب أن يرسل المستدعي رمز جلسته (Authorization: Bearer <JWT>).
 *   - نتحقّق من الرمز، ثم نتأكد أن المستخدم «مدير» نشط في proc_users.
 *   - فقط حينها تُنفَّذ العملية بصلاحية service_role.
 *
 * نقطة النهاية:
 *   GET  /api/admin-users   → فحص التوفّر { ok: true }
 *   POST /api/admin-users   → { action, ... }
 *     action: "create" | "setPassword" | "setActive" | "setProfile" | "delete"
 */

const AUTH_EMAIL_DOMAIN = 'aldeyabi.com';
// خريطة صريحة اسم→بريد (تطابق نظيرتها في index.html)
const AUTH_EMAIL_MAP = {
  abdullah: 'abdullah@aldeyabi.com',
  mostafa:  'supply@aldeyabi.com',
  mahmoud:  'mahmoud@aldeyabi.com',  // معرّف دخول مستقل
};
const usernameToEmail = (u) => {
  const k = String(u || '').trim().toLowerCase();
  return AUTH_EMAIL_MAP[k] || (k + '@' + AUTH_EMAIL_DOMAIN);
};
// عكسي: بريد المستدعي → اسم المستخدم (لمطابقة proc_users)
const emailToUsername = (email) => {
  const e = String(email || '').toLowerCase();
  for (const [u, m] of Object.entries(AUTH_EMAIL_MAP)) { if (m.toLowerCase() === e) return u; }
  return e.split('@')[0];
};
const MODULE_PROFILES = new Set([
  'requester', 'maintenance_manager', 'procurement_officer',
  'procurement_manager', 'module_admin',
]);
const MODULE_PERMISSIONS = new Set([
  'pr_create', 'pr_view_own', 'pr_view_department', 'pr_view_all', 'pr_comment', 'pr_upload_attachments',
  'pr_print', 'pr_approve_maintenance', 'pr_authorize_pricing', 'pr_manage_pricing',
  'pr_link_purchase_orders', 'pr_view_financials', 'pr_manage_workflows', 'pr_manage_users',
]);
// ⚠️ يجب أن تُطابِق **كل** مفاتيح `can_*` في `PERMISSION_DEFS` بـ`index.html`.
// `cleanPermissionObject` يرفض الكائن كلّه (⇒ 400) إن حمل مفتاحاً واحداً غير مسموح،
// فأي مفتاح ناقص هنا يُفشِل **كل** حفظ للمستخدم بصمت (لا حفظ صلاحية ولا وظيفة ولا
// قسم ولا نطاق). كانت القائمة 7 مفاتيح والواجهة ترسل 27 ⇒ كل تعديل مستخدم يفشل
// بـ400 (بلاغ المالك 2026-09-14). حارس في `system2-tests.mjs` يمنع الانحراف عن الواجهة.
const LEGACY_PERMISSIONS = new Set([
  'can_create_po', 'can_edit_po', 'can_approve_po', 'can_delete_po', 'can_receive_po',
  'can_verify_stock', 'can_enter_prices', 'can_view_amounts',
  'can_approve_l1', 'can_approve_l2', 'can_manage_rfq',
  'can_manage_items', 'can_manage_suppliers', 'can_review_registrations', 'can_delete',
  'can_import', 'can_export', 'can_view_audit', 'can_use_ai',
  'can_manage_ai_settings', 'can_manage_cloud', 'can_manage_company', 'can_manage_users',
  'can_create_pr', 'can_upload_docs', 'can_comment', 'can_print_followup', 'can_view_catalog', 'can_use_pricing',
  'can_view_dashboard', 'can_view_po', 'can_view_pr', 'can_view_sector_pr', 'can_view_suppliers',
  'can_view_reports', 'can_view_analytics',
  'can_print', 'can_view_registrations', 'can_manage_departments',
]);
// قطاعات النظام (تطابق `PO_ENUMS.sector` في index.html — محروس بتأكيد).
const SECTORS = ['المقاولات العامة', 'البنية التحتية', 'الإنشاءات', 'الصيانة والتشغيل', 'النقليات', 'الإدارة العامة'];
/* نطاق المستخدم: «كل القطاعات» مُصرَّحة أو قطاعات مسمّاة. ⚠️ الفراغ **خطأ** لا «وصول
   كامل»: نافذة الإنشاء كانت لا ترسل القطاع أصلاً، فانفتح النظام كلّه لمدير قطاع
   (بلاغ المالك 2026-12-31). المدير وحده لا يلزمه نطاق. */
export function parseScope(role, payload) {
  if (role === 'admin') return { scope_all: false, scope_sectors: null };
  const list = payload.scope_sectors;
  if (list != null && !Array.isArray(list)) return { error: 'صيغة نطاق القطاعات غير صالحة' };
  const sectors = [...new Set((list || []).map((x) => String(x || '').trim()).filter(Boolean))];
  if (sectors.some((x) => !SECTORS.includes(x))) return { error: 'نطاق القطاعات يتضمن قطاعاً غير معروف' };
  if (payload.scope_all === true && sectors.length) return { error: 'اختر «كل القطاعات» أو قطاعات محددة، لا الاثنين' };
  if (payload.scope_all === true) return { scope_all: true, scope_sectors: null };
  if (sectors.length) return { scope_all: false, scope_sectors: sectors };
  return { error: 'حدّد نطاق المستخدم: قطاعاً أو أكثر، أو «كل القطاعات»' };
}
const tempOn = (o) => Object.fromEntries(Object.keys((o && o.temp_access) || {}).map((k) => [k, true]));
/* سقف المانح: من يدير المستخدمين وليس مدير نظام لا يمنح ما لا يملكه، ولا نطاقاً أوسع
   من نطاقه. ما كان ممنوحاً للمستخدم أصلاً لا يُحسَب منحاً جديداً. null = مسموح. */
export function beyondCaller(caller, target, next) {
  const has = (p, k) => !!(p && p.permissions && p.permissions[k] === true);
  const over = Object.keys(next.permissions || {}).filter((k) => next.permissions[k] === true && !has(target, k) && !has(caller, k));
  if (over.length) return 'لا يمكنك منح صلاحية لا تملكها: ' + over.join('، ');
  if (!('scope_all' in next) || (caller && caller.scope_all === true)) return null;
  const mine = Array.isArray(caller && caller.scope_sectors) ? caller.scope_sectors : [];
  const old = Array.isArray(target && target.scope_sectors) ? target.scope_sectors : [];
  if (next.scope_all === true && !(target && target.scope_all === true)) return 'لا يمكنك منح «كل القطاعات» وأنت محصور بقطاعات';
  const wide = (next.scope_sectors || []).filter((x) => !mine.includes(x) && !old.includes(x));
  return wide.length ? 'لا يمكنك منح قطاع خارج نطاقك: ' + wide.join('، ') : null;
}
/* الدور والصلاحية المؤقتة وآخر يوم للحساب. المؤقت: {مفتاح: تاريخ} بحدّ سنة. */
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function parseAccess(role, payload) {
  const out = {};
  if ('access_role' in payload) {
    const r = String(payload.access_role || '');
    if (r && !/^[a-z][a-z0-9_]{1,39}$/.test(r)) return { error: 'الدور غير صالح' };
    out.access_role = role === 'admin' ? null : r || null;
  }
  if ('access_until' in payload) {
    const d = String(payload.access_until || '');
    if (d && !DAY.test(d)) return { error: 'تاريخ انتهاء الحساب غير صالح' };
    out.access_until = role === 'admin' ? null : d || null;
  }
  if ('temp_access' in payload) {
    const t = payload.temp_access || {};
    const max = new Date(Date.now() + 366 * 864e5).toISOString().slice(0, 10);
    if (typeof t !== 'object' || Array.isArray(t)
        || Object.entries(t).some(([k, v]) => !LEGACY_PERMISSIONS.has(k) || !DAY.test(String(v)) || String(v) > max)) {
      return { error: 'الصلاحية المؤقتة غير صالحة (أقصى مدة سنة)' };
    }
    out.temp_access = role === 'admin' ? {} : t;
  }
  return out;
}
function cleanPermissionObject(value, allowed = MODULE_PERMISSIONS) {
  if (value == null) return {};
  if (typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  for (const [key, on] of Object.entries(value)) {
    if (!allowed.has(key) || typeof on !== 'boolean') return null;
    out[key] = on;
  }
  return out;
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function sameOrigin(request) {
  const host = request.headers.get('host');
  const src = request.headers.get('origin') || request.headers.get('referer');
  if (!host || !src) return false;
  try { return new URL(src).host === host; } catch (_) { return false; }
}

// طبقة وصول مباشرة لـ Supabase (REST + Admin Auth) بصلاحية service_role
function sb(env) {
  const base = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  return {
    // التحقق من رمز جلسة المستدعي وإرجاع بريده
    async verifyCaller(jwt) {
      const r = await fetch(`${base}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${jwt}` } });
      if (!r.ok) return null;
      const u = await r.json();
      return u && u.email ? u : null;
    },
    async getProfile(username) {
      // مطابقة غير حسّاسة لحالة الأحرف (البريد lowercase وusername قد يكون Abdullah)،
      // مع تهريب أحرف البدل في ILIKE (% _ \) لمنع مطابقة أوسع تُطابق مستخدماً آخر.
      const safe = String(username).replace(/[\\%_]/g, c => '\\' + c);
      const r = await fetch(`${base}/rest/v1/proc_users?username=ilike.${encodeURIComponent(safe)}&select=username,role,active,email,permissions,pr_profile_key,pr_permission_overrides,scope_all,scope_sectors`, { headers });
      if (!r.ok) return null;
      const rows = await r.json();
      // تأكيد المطابقة الدقيقة (بلا حساسية حالة) دفاعياً
      const u = String(username).toLowerCase();
      return (rows || []).find(x => String(x.username).toLowerCase() === u) || null;
    },
    // البريد الحقيقي المخزَّن للمستخدم (لإيجاد حساب Auth الصحيح)، وإلا المشتقّ من الاسم.
    async resolveEmail(username) {
      const r = await fetch(`${base}/rest/v1/proc_users?username=eq.${encodeURIComponent(username)}&select=email`, { headers });
      if (r.ok) { const rows = await r.json(); const e = rows && rows[0] && rows[0].email; if (e) return String(e).toLowerCase(); }
      return usernameToEmail(username);
    },
    async findAuthUserByEmail(email) {
      // قائمة المستخدمين (فريق داخلي صغير — صفحة واحدة تكفي)
      const r = await fetch(`${base}/auth/v1/admin/users?per_page=500`, { headers });
      if (!r.ok) return null;
      const data = await r.json();
      const list = Array.isArray(data) ? data : (data.users || []);
      return list.find((x) => (x.email || '').toLowerCase() === email.toLowerCase()) || null;
    },
    async createAuthUser(email, password, meta) {
      const r = await fetch(`${base}/auth/v1/admin/users`, {
        method: 'POST', headers,
        body: JSON.stringify({ email, password, email_confirm: true, user_metadata: meta || {} }),
      });
      return { ok: r.ok, data: await r.json().catch(() => ({})) };
    },
    async updateAuthUser(id, patch) {
      const r = await fetch(`${base}/auth/v1/admin/users/${id}`, {
        method: 'PUT', headers, body: JSON.stringify(patch),
      });
      return { ok: r.ok, data: await r.json().catch(() => ({})) };
    },
    async deleteAuthUser(id) {
      const r = await fetch(`${base}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers });
      return { ok: r.ok };
    },
    async restWrite(method, path, body) {
      const r = await fetch(`${base}/rest/v1/${path}`, {
        method, headers: { ...headers, Prefer: 'return=minimal' },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { ok: r.ok, status: r.status, text: await r.text().catch(() => '') };
    },
  };
}

export async function onRequestGet({ env }) {
  const configured = !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
  return json({ ok: configured });
}

export async function onRequestPost({ request, env }) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'إدارة المستخدمين غير مهيّأة على الخادم (SUPABASE_SERVICE_ROLE_KEY).' }, 503);
  }
  if (!sameOrigin(request)) return json({ error: 'origin غير مصرّح' }, 403);

  const jwt = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!jwt) return json({ error: 'رمز الجلسة مفقود' }, 401);

  const api = sb(env);

  // 1) تحقّق من هوية المستدعي
  const caller = await api.verifyCaller(jwt);
  if (!caller) return json({ error: 'جلسة غير صالحة' }, 401);

  // 2) تأكّد أنه مدير نشط
  const callerUsername = emailToUsername(caller.email || '');
  const callerProfile = await api.getProfile(callerUsername);
  const callerLegacy = callerProfile && callerProfile.permissions && typeof callerProfile.permissions === 'object'
    ? callerProfile.permissions : {};
  const callerOverrides = callerProfile && callerProfile.pr_permission_overrides && typeof callerProfile.pr_permission_overrides === 'object'
    ? callerProfile.pr_permission_overrides : {};
  const mayManageUsers = callerProfile && callerProfile.active !== false && (
    callerProfile.role === 'admin' || callerProfile.pr_profile_key === 'module_admin'
    || callerLegacy.can_manage_users === true || callerOverrides.pr_manage_users === true
  );
  if (!mayManageUsers) {
    return json({ error: 'هذه العملية متاحة للمدير فقط' }, 403);
  }
  const callerIsSystemAdmin = callerProfile.role === 'admin';
  const callerIsModuleAdmin = callerIsSystemAdmin || callerProfile.pr_profile_key === 'module_admin';

  async function mayMutateTarget(username) {
    const target = await api.getProfile(username);
    if (!target) return true;
    if (target.role === 'admin' && !callerIsSystemAdmin) return false;
    if (target.pr_profile_key === 'module_admin' && !callerIsModuleAdmin) return false;
    return true;
  }

  // 3) نفّذ العملية
  let payload;
  try { payload = await request.json(); } catch (_) { return json({ error: 'JSON غير صالح' }, 400); }
  const action = payload && payload.action;

  if (action === 'create') {
    const { username, password, displayName, role, permissions, active, email } = payload;
    if (!username || !password || !displayName) return json({ error: 'حقول ناقصة' }, 400);
    if (!/^[A-Za-z0-9_.]{2,30}$/.test(username)) return json({ error: 'اسم مستخدم غير صالح' }, 400);
    if (String(password).length < 6) return json({ error: 'كلمة السر 6 أحرف على الأقل' }, 400);
    // البريد الحقيقي (إن أُدخل) أو المشتقّ — يجب أن يكون ضمن نطاق الشركة.
    const realEmail = (email && /^[a-z0-9._%+-]+@aldeyabi\.com$/i.test(String(email).trim()))
      ? String(email).trim().toLowerCase() : usernameToEmail(username);
    const cleanLegacy = cleanPermissionObject(permissions, new Set([...LEGACY_PERMISSIONS, ...MODULE_PERMISSIONS]));
    if (cleanLegacy === null) return json({ error: 'تتضمن الصلاحيات مفتاحاً غير مسموح' }, 400);
    const profileKey = MODULE_PROFILES.has(payload.pr_profile_key) ? payload.pr_profile_key : 'requester';
    if (role === 'admin' && !callerIsSystemAdmin) return json({ error: 'إنشاء مدير نظام يتطلّب مدير نظام' }, 403);
    if ((profileKey === 'module_admin' || cleanLegacy.can_manage_users === true || cleanLegacy.pr_manage_users === true)
        && !callerIsModuleAdmin) return json({ error: 'منح إدارة الموديل غير مصرّح' }, 403);
    const scope = parseScope(role === 'admin' ? 'admin' : 'user', payload);
    if (scope.error) return json({ error: scope.error }, 400);
    const access = parseAccess(role === 'admin' ? 'admin' : 'user', payload);
    if (access.error) return json({ error: access.error }, 400);
    if (!callerIsSystemAdmin) {
      const over = beyondCaller(callerProfile, null, { permissions: { ...cleanLegacy, ...tempOn(access) }, ...scope });
      if (over) return json({ error: over }, 403);
    }
    const r = await api.createAuthUser(realEmail, password, { username, role: role === 'admin' ? 'admin' : 'user' });
    if (!r.ok && !/already|exists|registered/i.test(JSON.stringify(r.data))) {
      return json({ error: 'تعذّر إنشاء حساب الدخول: ' + (r.data.msg || r.data.message || '') }, 400);
    }
    const prof = await api.restWrite('POST', 'proc_users', {
      username, display_name: displayName, email: realEmail,
      password_hash: 'managed_by_supabase_auth',
      role: role === 'admin' ? 'admin' : 'user',
      permissions: cleanLegacy, active: active !== false,
      pr_profile_key: profileKey, pr_permission_overrides: {},
      scope_all: scope.scope_all, scope_sectors: scope.scope_sectors, ...access,
      department_id: payload.department_id ? String(payload.department_id) : null,
      pr_department_ids: Array.isArray(payload.pr_department_ids)
        ? payload.pr_department_ids.map(String).filter(Boolean).slice(0, 50) : [],
      created_by: callerUsername,
    });
    if (!prof.ok) {
      if (r.ok && r.data && r.data.id) await api.deleteAuthUser(r.data.id);
      const prefix = r.ok
        ? 'تعذّر حفظ الملف التعريفي؛ أُلغي حساب الدخول الجديد: '
        : 'حساب الدخول موجود وتعذّر إنشاء الملف التعريفي: ';
      return json({ error: prefix + prof.text }, 400);
    }
    return json({ ok: true });
  }

  if (action === 'setPassword') {
    const { username, password } = payload;
    if (!username || String(password || '').length < 6) return json({ error: 'بيانات غير صالحة' }, 400);
    if (!(await mayMutateTarget(username))) return json({ error: 'لا يمكنك تعديل حساب أعلى من صلاحيتك' }, 403);
    const u = await api.findAuthUserByEmail(await api.resolveEmail(username));
    if (!u) return json({ error: 'لا يوجد حساب دخول لهذا المستخدم' }, 404);
    const r = await api.updateAuthUser(u.id, { password });
    if (!r.ok) return json({ error: 'تعذّر تغيير كلمة المرور' }, 400);
    return json({ ok: true });
  }

  if (action === 'setActive') {
    const { username, active } = payload;
    if (!username) return json({ error: 'اسم المستخدم مطلوب' }, 400);
    if (String(username).toLowerCase() === String(callerUsername).toLowerCase() && active === false) {
      return json({ error: 'لا يمكنك تعطيل حسابك الحالي' }, 400);
    }
    if (!(await mayMutateTarget(username))) return json({ error: 'لا يمكنك تعديل حساب أعلى من صلاحيتك' }, 403);
    const u = await api.findAuthUserByEmail(await api.resolveEmail(username));
    if (u) {
      // حظر/فك حظر على مستوى Auth (يمنع إصدار JWT جديد للمعطّل)
      const authResult = await api.updateAuthUser(u.id, { ban_duration: active ? 'none' : '876000h' });
      if (!authResult.ok) return json({ error: 'تعذّر تحديث حالة حساب الدخول' }, 502);
    }
    const profileResult = await api.restWrite('PATCH', `proc_users?username=eq.${encodeURIComponent(username)}`, { active: !!active });
    if (!profileResult.ok) return json({ error: 'تعذّر تحديث حالة الملف التعريفي' }, 502);
    return json({ ok: true });
  }

  if (action === 'setProfile') {
    // تحديث حقول الملف التعريفي الحسّاسة (الصلاحيات/التفويض/الإجازة/البريد) بصلاحية
    // الخادم فقط بعد التحقّق من أن المستدعي مدير — لا تُكتب هذه الحقول مباشرةً من المتصفح
    // (سدّ مسار رفع صلاحية: منع مستخدم عادي من منح نفسه صلاحية أو تحويل تفويض معتمِد).
    const { username } = payload;
    if (!username) return json({ error: 'اسم المستخدم مطلوب' }, 400);
    if (!(await mayMutateTarget(username))) return json({ error: 'لا يمكنك تعديل حساب أعلى من صلاحيتك' }, 403);
    const SENSITIVE = ['permissions', 'pr_profile_key', 'pr_permission_overrides', 'scope_all', 'scope_sectors', 'department_id', 'pr_department_ids', 'access_role', 'temp_access', 'access_until'];
    if (!callerIsSystemAdmin && String(username).toLowerCase() === String(callerUsername).toLowerCase()
        && SENSITIVE.some((k) => k in payload)) {
      return json({ error: 'لا يمكنك تعديل صلاحيات حسابك. اطلب من مدير النظام.' }, 403);
    }
    const patch = {};
    if ('permissions' in payload) {
      const p = cleanPermissionObject(payload.permissions, new Set([...LEGACY_PERMISSIONS, ...MODULE_PERMISSIONS]));
      if (p === null) return json({ error: 'صيغة الصلاحيات غير صالحة أو تحتوي مفتاحاً غير مسموح' }, 400);
      if ((p.can_manage_users === true || p.pr_manage_users === true) && !callerIsModuleAdmin) {
        return json({ error: 'منح إدارة المستخدمين غير مصرّح' }, 403);
      }
      patch.permissions = p;
    }
    if ('pr_profile_key' in payload) {
      if (!MODULE_PROFILES.has(String(payload.pr_profile_key))) return json({ error: 'ملف الصلاحيات غير صالح' }, 400);
      if (String(payload.pr_profile_key) === 'module_admin' && !callerIsModuleAdmin) {
        return json({ error: 'منح إدارة الموديل غير مصرّح' }, 403);
      }
      patch.pr_profile_key = String(payload.pr_profile_key);
    }
    if ('pr_permission_overrides' in payload) {
      const p = cleanPermissionObject(payload.pr_permission_overrides);
      if (p === null) return json({ error: 'تجاوزات الصلاحيات غير صالحة' }, 400);
      if (p.pr_manage_users === true && !callerIsModuleAdmin) {
        return json({ error: 'منح إدارة المستخدمين غير مصرّح' }, 403);
      }
      patch.pr_permission_overrides = p;
    }
    if ('scope_all' in payload || 'scope_sectors' in payload) {
      const target = await api.getProfile(username);
      const scope = parseScope(target && target.role === 'admin' ? 'admin' : 'user', payload);
      if (scope.error) return json({ error: scope.error }, 400);
      patch.scope_all = scope.scope_all;
      patch.scope_sectors = scope.scope_sectors;
    }
    if ('access_role' in payload || 'temp_access' in payload || 'access_until' in payload) {
      const target = await api.getProfile(username);
      const access = parseAccess(target && target.role === 'admin' ? 'admin' : 'user', payload);
      if (access.error) return json({ error: access.error }, 400);
      if (access.temp_access && access.temp_access.can_manage_users && !callerIsModuleAdmin) return json({ error: 'منح إدارة المستخدمين غير مصرّح' }, 403);
      Object.assign(patch, access);
    }
    if ('department_id' in payload) patch.department_id = payload.department_id ? String(payload.department_id) : null;
    if ('pr_department_ids' in payload) {
      if (!Array.isArray(payload.pr_department_ids)) return json({ error: 'نطاق الإدارات غير صالح' }, 400);
      patch.pr_department_ids = payload.pr_department_ids.map(String).filter(Boolean).slice(0, 50);
    }
    if ('job_title' in payload) patch.job_title = String(payload.job_title || '').trim().slice(0, 80) || null;
    if ('delegate_to' in payload) {
      const delegate = payload.delegate_to ? String(payload.delegate_to).trim() : '';
      if (delegate && delegate.toLowerCase() === String(username).toLowerCase()) {
        return json({ error: 'لا يمكن تفويض المستخدم إلى نفسه' }, 400);
      }
      if (delegate) {
        const delegateProfile = await api.getProfile(delegate);
        if (!delegateProfile || delegateProfile.active === false) return json({ error: 'المفوَّض غير موجود أو غير نشط' }, 400);
        patch.delegate_to = delegateProfile.username;
      } else patch.delegate_to = null;
    }
    if ('is_away' in payload) patch.is_away = !!payload.is_away;
    if ('email' in payload) {
      const e = String(payload.email || '').trim().toLowerCase();
      if (e && !/^[a-z0-9._%+-]+@aldeyabi\.com$/i.test(e)) return json({ error: 'البريد يجب أن يكون ضمن @aldeyabi.com' }, 400);
      patch.email = e || null;
    }
    // عنوان **المراسلة** — مستقلّ عن بريد الدخول عمداً (صندوق قسم مشترك مثلاً).
    // ⚠️ لا يُكتب في `email`: `proc_me()` تُطابق بالبريد أوّلاً، فبريدٌ مشترك هناك
    // يجعل دخول الصندوق يُحلّ إلى صاحب الصفّ الخطأ (مدير ينقلب موظّفاً عاديّاً).
    // ⚠️ وهو توجيهٌ حسّاس: من يُبدّله لمعتمِد يستقبل رموز الاعتماد بضغطة في صندوقه —
    // ولهذا يمرّ بنفس بوّابة الأدمن، وعمودُه داخل قائمة `proc_users_guard`.
    if ('notify_email' in payload) {
      const e = String(payload.notify_email || '').trim().toLowerCase();
      if (e && !/^[a-z0-9._%+-]+@aldeyabi\.com$/i.test(e)) return json({ error: 'بريد المراسلة يجب أن يكون ضمن @aldeyabi.com' }, 400);
      patch.notify_email = e || null;
    }
    if (!Object.keys(patch).length) return json({ error: 'لا تغييرات' }, 400);
    if (!callerIsSystemAdmin) {
      const over = beyondCaller(callerProfile, await api.getProfile(username), {
        ...('scope_all' in patch ? { scope_all: patch.scope_all, scope_sectors: patch.scope_sectors } : {}),
        permissions: { ...(patch.permissions || {}), ...(patch.pr_permission_overrides || {}), ...tempOn(patch) },
      });
      if (over) return json({ error: over }, 403);
    }
    const r = await api.restWrite('PATCH', `proc_users?username=eq.${encodeURIComponent(username)}`, patch);
    if (!r.ok) return json({ error: 'تعذّر حفظ التغييرات' }, 400);
    return json({ ok: true });
  }

  if (action === 'delete') {
    const { username } = payload;
    if (!username) return json({ error: 'اسم المستخدم مطلوب' }, 400);
    if (username === callerUsername) return json({ error: 'لا يمكنك حذف حسابك' }, 400);
    if (!(await mayMutateTarget(username))) return json({ error: 'لا يمكنك حذف حساب أعلى من صلاحيتك' }, 403);
    const u = await api.findAuthUserByEmail(await api.resolveEmail(username));
    if (u) {
      const authResult = await api.deleteAuthUser(u.id);
      if (!authResult.ok) return json({ error: 'تعذّر حذف حساب الدخول' }, 502);
    }
    const profileResult = await api.restWrite('DELETE', `proc_users?username=eq.${encodeURIComponent(username)}`);
    if (!profileResult.ok) return json({ error: 'حُذف حساب الدخول وتعذّر حذف الملف التعريفي؛ يلزم تدخل مدير النظام' }, 502);
    return json({ ok: true });
  }

  return json({ error: 'إجراء غير معروف' }, 400);
}
