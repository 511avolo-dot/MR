-- ============================================================================
--  تغطية الصلاحيات كاملةً (النظام 2) — 2027-01-01
-- ----------------------------------------------------------------------------
--  أمر المالك: «تأكد أن الصلاحيات تشمل كل النظام وشاشاته وصفحاته وتكون حقيقية».
--  ما كشفه الجرد بعد `system2-permissions-effective.sql`:
--   (١) ثلاثة أشياء بلا صلاحية: طباعة المستندات، إدارة الأقسام ومدرائها (وهي التي
--       تحدّد من يعتمد)، والاطّلاع على تسجيلات الموردين دون قرار فيها.
--   (٢) المفتاح الغائب كان يُقرأ «ممنوحاً» في `proc_has_perm(key)` بمعامل واحد
--       (القوالب · التعليق · رفع المستندات) — فصلاحية جديدة تُمنَح للجميع بصمت.
--   (٣) من يملك «إدارة المستخدمين» وليس مديراً كان يستطيع ترقية نفسه إلى مدير
--       بكتابة مباشرة على `proc_users`.
--   (٤) أي حساب يستطيع كتابة سطر في سجلّ التدقيق باسم غيره.
--   (٥) قوالب الطلبات تُقرأ بلا صلاحية شاشة الطلبات، و`TRUNCATE` ممنوحة للجميع.
--
--  ⚠️ تُطبَّق بعد `system2-permissions-effective.sql` وقبل نشر الواجهة. Idempotent:
--     الردم يمسّ المفتاح **الغائب** وحده، فلا يُعيد منح ما سحبه المالك.
--
--  ومعها ما تقوم عليه أنظمة الصلاحيات الحديثة: أدوار يديرها المالك ويتبعها أصحابها،
--  صلاحية مؤقتة تنتهي بتاريخها، وحساب له آخر يوم.
-- ============================================================================

-- ── ١) المفاتيح الجديدة: كلٌّ بقيمته الفعليّة اليوم ──
DO $mig$
BEGIN
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  UPDATE proc_users SET permissions = coalesce(permissions,'{}'::jsonb)
      -- الطباعة كانت مفتوحة لكل من يرى المستند.
      || CASE WHEN coalesce(permissions,'{}'::jsonb) ? 'can_print' THEN '{}'::jsonb ELSE '{"can_print":true}'::jsonb END
      || CASE WHEN coalesce(permissions,'{}'::jsonb) ? 'can_view_registrations' THEN '{}'::jsonb
              ELSE jsonb_build_object('can_view_registrations', coalesce((permissions->>'can_review_registrations')::boolean,false)) END
      || CASE WHEN coalesce(permissions,'{}'::jsonb) ? 'can_manage_departments' THEN '{}'::jsonb
              ELSE jsonb_build_object('can_manage_departments',
                     coalesce((pr_permission_overrides->>'pr_manage_workflows')::boolean,
                              coalesce(pr_profile_key,'') IN ('procurement_manager','module_admin'))) END
   WHERE coalesce(role,'user') <> 'admin' AND coalesce(active,true)
     AND NOT (coalesce(permissions,'{}'::jsonb) ?& ARRAY['can_print','can_view_registrations','can_manage_departments']);
END $mig$;

-- ── ١-ب) الأدوار والصلاحية المؤقتة وانتهاء الحساب ──
--  الدور تعريفٌ واحد يتبعه أصحابه: تعديله يغيّرهم جميعاً، وما خصّ به المالكُ مستخدماً
--  بعينه (زيادةً أو سحباً) يبقى. والصلاحيات تبقى مكتوبة في صفّ المستخدم فتقرؤها كل
--  السياسات القائمة بلا رحلة إضافية.
CREATE TABLE IF NOT EXISTS proc_access_roles (
  key         text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  name        text NOT NULL,
  hint        text NOT NULL DEFAULT '',
  scope       text NOT NULL DEFAULT 'sectors' CHECK (scope IN ('sectors','all')),
  profile     text NOT NULL DEFAULT 'requester',
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort        int  NOT NULL DEFAULT 100,
  updated_by  text, updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE proc_users ADD COLUMN IF NOT EXISTS access_role  text;
ALTER TABLE proc_users ADD COLUMN IF NOT EXISTS temp_access  jsonb NOT NULL DEFAULT '{}'::jsonb;  -- {"can_x":"2027-02-01"}
ALTER TABLE proc_users ADD COLUMN IF NOT EXISTS access_until date;                                -- آخر يوم يعمل فيه الحساب

ALTER TABLE proc_access_roles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON proc_access_roles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON proc_access_roles TO authenticated;

-- الأدوار الخمسة الأولى (تطابق ROLE_PRESETS في index.html — محروس بتأكيد). ما عدّله المالك لا يُعاد.
INSERT INTO proc_access_roles(key,name,hint,scope,profile,sort,permissions)
SELECT k,n,h,sc,pr,so,(SELECT jsonb_object_agg(x,true) FROM unnest(string_to_array(p,',')) x) FROM (VALUES
 ('field','موظّف ميدانيّ','أوامر قطاعه وطلباته. يرفع الطلبات والسندات، ويسجّل الاستلام، ويعلّق، بلا مبالغ.','sectors','requester',1,
  'can_view_po,can_view_pr,can_create_pr,can_upload_docs,can_comment,can_print,can_print_followup,can_receive_po'),
 ('supervisor','مدير قطاع','أوامر قطاعه بمبالغها، وكل طلبات قطاعه، ويعتمد حاجتها.','sectors','maintenance_manager',2,
  'can_view_po,can_view_pr,can_create_pr,can_upload_docs,can_comment,can_print,can_print_followup,can_receive_po,can_view_amounts,can_view_sector_pr,can_approve_l1'),
 ('viewer','متابعة فقط','يتابع أوامر قطاعه وطلباته، بلا رفع ولا استلام ولا مبالغ.','sectors','requester',3,
  'can_view_po,can_view_pr'),
 ('buyer','موظّف مشتريات','كل شاشات المشتريات لكل القطاعات، بلا اعتماد ولا حذف ولا إدارة نظام.','all','procurement_officer',4,
  'can_view_dashboard,can_view_po,can_view_pr,can_view_catalog,can_use_pricing,can_view_suppliers,can_view_registrations,can_review_registrations,can_view_reports,can_view_analytics,can_use_ai,can_view_amounts,can_create_po,can_edit_po,can_receive_po,can_print,can_print_followup,can_upload_docs,can_comment,can_manage_rfq,can_enter_prices,can_manage_items,can_import,can_export,can_manage_suppliers'),
 ('buyer_manager','مدير مشتريات','كل ما لموظّف المشتريات، ومعه الاعتماد والإذن بالتسعير والحذف وسجل التدقيق.','all','procurement_manager',5,
  'can_view_dashboard,can_view_po,can_view_pr,can_view_catalog,can_use_pricing,can_view_suppliers,can_view_registrations,can_review_registrations,can_view_reports,can_view_analytics,can_use_ai,can_view_amounts,can_create_po,can_edit_po,can_receive_po,can_print,can_print_followup,can_upload_docs,can_comment,can_manage_rfq,can_enter_prices,can_manage_items,can_import,can_export,can_manage_suppliers,can_approve_po,can_approve_l2,can_delete_po,can_delete,can_view_audit,can_manage_departments')
) v(k,n,h,sc,pr,so,p)
ON CONFLICT (key) DO NOTHING;

-- المكتوب للمستخدم ومعه المؤقّت الذي لم ينتهِ بعد (بتوقيت الرياض).
CREATE OR REPLACE FUNCTION proc_live_perms(p_perms jsonb, p_temp jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(p_perms,'{}'::jsonb) || coalesce((
    SELECT jsonb_object_agg(t.key, true) FROM jsonb_each_text(coalesce(p_temp,'{}'::jsonb)) t
     WHERE t.value ~ '^\d{4}-\d{2}-\d{2}$' AND t.value >= to_char(now() AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD')), '{}'::jsonb);
$$;

-- حسابٌ انتهت مدّته بلا هويّة: كل سياسة ودالّة تسأل `proc_me()` فتُغلَق كلّها معاً.
CREATE OR REPLACE FUNCTION proc_me() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH m AS (SELECT coalesce(
    (SELECT u.username FROM proc_users u
      WHERE coalesce(u.active, true)
        AND nullif(lower(coalesce(auth.jwt() ->> 'email','')),'') = lower(u.email)
      LIMIT 1),
    pr_username()) AS n)
  SELECT m.n FROM m
   WHERE NOT EXISTS (SELECT 1 FROM proc_users x
      WHERE lower(x.username) = lower(m.n) AND coalesce(x.active,true) AND coalesce(x.role,'user') <> 'admin'
        AND x.access_until < (now() AT TIME ZONE 'Asia/Riyadh')::date);
$$;

/* حفظ دور: أصحابه يتبعونه. لكل مفتاح: من كانت قيمته كقيمة الدور القديمة يأخذ الجديدة،
   ومن خُصّ بقيمة مخالفة يبقى عليها. مدير النظام وحده. */
CREATE OR REPLACE FUNCTION proc_role_save(p_key text, p_name text, p_hint text, p_scope text, p_profile text, p_permissions jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old jsonb; v_new jsonb; v_perms jsonb; v_members text[] := '{}'; r record; v_me text := proc_me();
BEGIN
  IF NOT pr_is_admin() THEN RAISE EXCEPTION 'تعديل الأدوار لمدير النظام وحده'; END IF;
  IF nullif(btrim(p_name),'') IS NULL THEN RAISE EXCEPTION 'اسم الدور مطلوب'; END IF;
  IF jsonb_typeof(p_permissions) IS DISTINCT FROM 'object' OR EXISTS (SELECT 1 FROM jsonb_each(p_permissions) e
       WHERE e.key !~ '^can_[a-z0-9_]+$' OR jsonb_typeof(e.value) <> 'boolean') THEN RAISE EXCEPTION 'صيغة الصلاحيات غير صالحة'; END IF;
  SELECT coalesce(jsonb_object_agg(e.key,true),'{}'::jsonb) INTO v_new FROM jsonb_each(p_permissions) e WHERE e.value='true'::jsonb;
  SELECT permissions INTO v_old FROM proc_access_roles WHERE key=p_key FOR UPDATE;
  INSERT INTO proc_access_roles(key,name,hint,scope,profile,permissions,updated_by,updated_at)
  VALUES (p_key,btrim(p_name),coalesce(btrim(p_hint),''),p_scope,p_profile,v_new,v_me,now())
  ON CONFLICT (key) DO UPDATE SET name=excluded.name,hint=excluded.hint,scope=excluded.scope,profile=excluded.profile,
    permissions=excluded.permissions,updated_by=excluded.updated_by,updated_at=now();
  INSERT INTO proc_audit_log(username,display_name,user_role,action,entity_type,entity_id,old_value,new_value)
  VALUES (v_me,pr_display_name(v_me),'admin',CASE WHEN v_old IS NULL THEN 'add' ELSE 'edit' END,'access_role',p_key,
    CASE WHEN v_old IS NULL THEN NULL ELSE jsonb_build_object('permissions',v_old) END,jsonb_build_object('name',btrim(p_name),'permissions',v_new));
  IF v_old IS NULL THEN RETURN jsonb_build_object('ok',true,'members','[]'::jsonb); END IF;
  FOR r IN SELECT username, coalesce(permissions,'{}'::jsonb) AS p FROM proc_users
            WHERE access_role=p_key AND coalesce(role,'user')<>'admin' FOR UPDATE LOOP
    SELECT r.p || coalesce(jsonb_object_agg(k.key, v_new ? k.key),'{}'::jsonb) INTO v_perms
      FROM (SELECT key FROM jsonb_object_keys(v_old||v_new) key) k
     WHERE coalesce((r.p->>k.key)::boolean,false) = (v_old ? k.key);
    IF v_perms IS DISTINCT FROM r.p THEN
      UPDATE proc_users SET permissions=v_perms, updated_at=now() WHERE username=r.username;
      INSERT INTO proc_audit_log(username,display_name,user_role,action,entity_type,entity_id,old_value,new_value,meta)
      VALUES (v_me,pr_display_name(v_me),'admin','edit','user',r.username,jsonb_build_object('permissions',r.p),
              jsonb_build_object('permissions',v_perms),jsonb_build_object('by_role',p_key));
      v_members := v_members || r.username;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('ok',true,'members',to_jsonb(v_members));
END $$;

CREATE OR REPLACE FUNCTION proc_role_delete(p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n int; v_me text := proc_me(); v_old jsonb;
BEGIN
  IF NOT pr_is_admin() THEN RAISE EXCEPTION 'تعديل الأدوار لمدير النظام وحده'; END IF;
  SELECT count(*) INTO v_n FROM proc_users WHERE access_role=p_key;
  IF v_n > 0 THEN RAISE EXCEPTION 'الدور مُسنَد إلى % مستخدم — انقلهم إلى دور آخر أولاً', v_n; END IF;
  DELETE FROM proc_access_roles WHERE key=p_key RETURNING jsonb_build_object('name',name,'permissions',permissions) INTO v_old;
  IF v_old IS NULL THEN RAISE EXCEPTION 'الدور غير موجود'; END IF;
  INSERT INTO proc_audit_log(username,display_name,user_role,action,entity_type,entity_id,old_value)
  VALUES (v_me,pr_display_name(v_me),'admin','delete','access_role',p_key,v_old);
  RETURN jsonb_build_object('ok',true);
END $$;

-- ── ٢) الغائب ممنوع في كل مستدعٍ ──
CREATE OR REPLACE FUNCTION proc_has_perm(p_key text, p_office_default boolean DEFAULT false)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(
    SELECT 1 FROM proc_users u
     WHERE lower(u.username) = lower(proc_me())
       AND coalesce(u.active, true)
       AND (u.role = 'admin' OR coalesce((proc_live_perms(u.permissions,u.temp_access) ->> p_key)::boolean, false)));
$$;

CREATE OR REPLACE FUNCTION reg_can_read() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT reg_can_review() OR proc_has_any('can_view_registrations','can_manage_suppliers');
$$;

-- ── ٣) الموديل: الأقسام والطباعة يتبعان مربّعيهما لا ملفّ الوظيفة ──
CREATE OR REPLACE FUNCTION pr_effective_permissions(p_username text DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (
    SELECT u.role, u.pr_profile_key, u.pr_permission_overrides, proc_live_perms(u.permissions,u.temp_access) AS permissions
    FROM proc_users u
    WHERE lower(u.username) = lower(coalesce(p_username, proc_me())) AND coalesce(u.active, true)
    LIMIT 1
  ), profile AS (
    SELECT p.permissions FROM me JOIN proc_pr_permission_profiles p ON p.profile_key = me.pr_profile_key
    WHERE p.active
  ), legacy AS (
    SELECT jsonb_strip_nulls(jsonb_build_object(
      'pr_create', CASE WHEN me.permissions ? 'can_create_pr' THEN (me.permissions->>'can_create_pr')::boolean ELSE NULL END,
      'pr_view_own', true,
      'pr_comment', CASE WHEN me.permissions ? 'can_comment' THEN (me.permissions->>'can_comment')::boolean ELSE NULL END,
      'pr_upload_attachments', CASE WHEN me.permissions ? 'can_upload_docs' THEN (me.permissions->>'can_upload_docs')::boolean ELSE NULL END,
      'pr_view_department', CASE WHEN me.permissions ? 'can_approve_l1' OR me.permissions ? 'can_view_sector_pr'
        THEN coalesce((me.permissions->>'can_approve_l1')::boolean,false)
          OR coalesce((me.permissions->>'can_view_sector_pr')::boolean,false) ELSE NULL END,
      'pr_view_all', CASE WHEN me.permissions ? 'can_manage_rfq' THEN (me.permissions->>'can_manage_rfq')::boolean ELSE NULL END,
      'pr_approve_maintenance', CASE WHEN me.permissions ? 'can_approve_l1' THEN (me.permissions->>'can_approve_l1')::boolean ELSE NULL END,
      'pr_authorize_pricing', CASE WHEN me.permissions ? 'can_approve_l2' THEN (me.permissions->>'can_approve_l2')::boolean ELSE NULL END,
      'pr_manage_pricing', CASE WHEN me.permissions ? 'can_manage_rfq' THEN (me.permissions->>'can_manage_rfq')::boolean ELSE NULL END,
      'pr_link_purchase_orders', CASE WHEN me.permissions ? 'can_manage_rfq' THEN (me.permissions->>'can_manage_rfq')::boolean ELSE NULL END,
      'pr_view_financials', CASE WHEN me.permissions ? 'can_view_amounts' THEN (me.permissions->>'can_view_amounts')::boolean ELSE NULL END,
      'pr_manage_users', CASE WHEN me.permissions ? 'can_manage_users' THEN (me.permissions->>'can_manage_users')::boolean ELSE NULL END,
      'pr_manage_workflows', CASE WHEN me.permissions ? 'can_manage_departments' THEN (me.permissions->>'can_manage_departments')::boolean ELSE NULL END,
      'pr_print', CASE WHEN me.permissions ? 'can_print' THEN (me.permissions->>'can_print')::boolean ELSE NULL END
    )) AS permissions FROM me
  )
  SELECT CASE WHEN EXISTS (SELECT 1 FROM me WHERE role='admin')
    THEN (SELECT permissions FROM proc_pr_permission_profiles WHERE profile_key='module_admin')
    ELSE coalesce((SELECT permissions FROM profile),'{}'::jsonb)
         || coalesce((SELECT permissions FROM legacy),'{}'::jsonb)
         || coalesce((SELECT pr_permission_overrides FROM me),'{}'::jsonb)
  END;
$$;

-- ── ٤) حارس المستخدمين: الكتابة المباشرة على صلاحيةٍ لمدير النظام وحده ──
--  من يملك «إدارة المستخدمين» يعدّل عبر الخادم (`/api/admin-users`) الذي يمنعه من
--  تعديل نفسه ومن منح ما لا يملكه. المباشر كان يتجاوز ذلك كلّه.
CREATE OR REPLACE FUNCTION proc_users_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF pr_is_service() THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.permissions             IS NOT DISTINCT FROM OLD.permissions
     AND NEW.role                    IS NOT DISTINCT FROM OLD.role
     AND NEW.active                  IS NOT DISTINCT FROM OLD.active
     AND NEW.is_away                 IS NOT DISTINCT FROM OLD.is_away
     AND NEW.delegate_to             IS NOT DISTINCT FROM OLD.delegate_to
     AND NEW.username                IS NOT DISTINCT FROM OLD.username
     AND NEW.email                   IS NOT DISTINCT FROM OLD.email
     AND NEW.notify_email            IS NOT DISTINCT FROM OLD.notify_email
     AND NEW.password_hash           IS NOT DISTINCT FROM OLD.password_hash
     AND NEW.scope_sectors           IS NOT DISTINCT FROM OLD.scope_sectors
     AND NEW.scope_all               IS NOT DISTINCT FROM OLD.scope_all
     AND NEW.department_id           IS NOT DISTINCT FROM OLD.department_id
     AND NEW.manager_user            IS NOT DISTINCT FROM OLD.manager_user
     AND NEW.requested_role          IS NOT DISTINCT FROM OLD.requested_role
     AND NEW.pr_profile_key          IS NOT DISTINCT FROM OLD.pr_profile_key
     AND NEW.pr_permission_overrides IS NOT DISTINCT FROM OLD.pr_permission_overrides
     AND NEW.pr_department_ids       IS NOT DISTINCT FROM OLD.pr_department_ids
     AND NEW.access_role             IS NOT DISTINCT FROM OLD.access_role
     AND NEW.temp_access             IS NOT DISTINCT FROM OLD.temp_access
     AND NEW.access_until            IS NOT DISTINCT FROM OLD.access_until
  THEN
    -- الاسم الظاهر يُطبَع في الاعتمادات: لا يغيّره المستخدم لنفسه ولا لغيره.
    IF NEW.display_name IS NOT DISTINCT FROM OLD.display_name OR pr_has_perm('can_manage_users') THEN RETURN NEW; END IF;
  END IF;
  IF pr_is_admin() THEN RETURN COALESCE(NEW, OLD); END IF;
  RAISE EXCEPTION 'تعديل المستخدمين أو صلاحياتهم يتطلّب صلاحية «إدارة المستخدمين»';
END $$;
REVOKE ALL ON FUNCTION proc_users_guard() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS roles_select ON proc_access_roles;
CREATE POLICY roles_select ON proc_access_roles FOR SELECT TO authenticated USING ((SELECT pr_has_perm('can_manage_users')));

-- ── ٥) سجلّ التدقيق: كلٌّ يكتب باسمه ──
DROP POLICY IF EXISTS audit_insert ON proc_audit_log;
CREATE POLICY audit_insert ON proc_audit_log FOR INSERT TO authenticated
  WITH CHECK (lower(username) = (SELECT lower(proc_me())));

-- ── ٦) قوالب الطلبات جزءٌ من شاشة الطلبات ──
DROP POLICY IF EXISTS tpl_select ON proc_pr_templates;
CREATE POLICY tpl_select ON proc_pr_templates FOR SELECT TO authenticated
  USING ((SELECT proc_has_perm('can_view_pr')) AND (
         (SELECT NOT proc_is_scoped()) OR lower(owner) = (SELECT lower(proc_me())) OR sector = ANY (proc_scope_sectors())));

-- ── ٧) امتيازات لا تمرّ بالسياسات (TRUNCATE يتجاوز RLS) ──
DO $g$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='public' AND c.relkind='r' AND c.relname LIKE 'proc\_%'
  LOOP EXECUTE format('REVOKE TRUNCATE, REFERENCES, TRIGGER ON %I FROM anon, authenticated', r.relname); END LOOP;
  REVOKE ALL ON FUNCTION proc_has_perm(text,boolean), reg_can_read(), proc_me(), proc_live_perms(jsonb,jsonb),
    proc_role_save(text,text,text,text,text,jsonb), proc_role_delete(text) FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION proc_has_perm(text,boolean), reg_can_read(), proc_me(), proc_live_perms(jsonb,jsonb),
    proc_role_save(text,text,text,text,text,jsonb), proc_role_delete(text) TO authenticated;
END $g$;
