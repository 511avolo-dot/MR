-- ============================================================================
--  صلاحيات مؤثِّرة فعلاً (النظام 2) — 2027-01-01
-- ----------------------------------------------------------------------------
--  بلاغ المالك: «ضفت مدير النقليات وحدّدت له طلبات الشراء وأوامر قطاعه فقط،
--  ففتح له كل شيء. لازم تكون الصلاحيات فعلاً مؤثِّرة وأقدر أعطيها وأسحبها».
--
--  الجذور المقيسة على الإنتاج:
--   (١) «بلا قطاع» كانت تعني **وصولاً كاملاً** (فشل مفتوح)، ونافذة إنشاء المستخدم
--       لا ترسل القطاع ⇒ قطاعٌ محدَّد يسقط صامتاً فينقلب الحساب مفتوحاً.
--   (٢) سياسات الجداول كانت تسأل «هل هو مُنطَّق؟» لا «هل يملك الصلاحية؟» — فمن لم
--       يكن مُنطَّقاً يقرأ ويكتب الأصناف والأسعار والموردين والتسجيلات والأوامر ولو
--       كانت كل صلاحياته مسحوبة.
--   (٣) `pr_has_perm` تُرجع false لكل مفتاح `can_*` لا يخصّ موديل الطلبات — فصلاحية
--       «تسجيل استلام البضاعة» الممنوحة يرفضها الخادم لكل المستخدمين.
--
--  القاعدتان بعد هذا الملف:
--   • **المفتاح يحكم الشاشة والفعل** — الغياب = منع (عدا الأدمن).
--   • **النطاق يحكم القطاع وحده** — `scope_all` صريح أو قطاعات مسمّاة، وبلا أيّهما
--     لا يرى المستخدم أمراً واحداً (فشل مغلق).
--
--  ⚠️ الترتيب: تُطبَّق **قبل** نشر الواجهة التي تقرأ `scope_all` ومفاتيح العرض.
--     الردم يُبقي كل مستخدم قائم على ما يراه اليوم بالضبط، فالواجهة المنشورة تعمل
--     قبلها وبعدها.
--  ⚠️ إعادة تشغيل أي ملف أقدم (staff-scope · scoped-table-lockdown ·
--     field-catalog-view · purchase-request-workspace) تُعيد سياساته القديمة —
--     أعِد تشغيل هذا الملف بعدها دائماً.
--  Idempotent.
-- ============================================================================

-- ── ١) النطاق الصريح: عمود `scope_all` + ردم المستخدمين القائمين (مرّة واحدة) ──
DO $mig$
DECLARE
  v_first boolean := NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='proc_users' AND column_name='scope_all');
  v_views jsonb := '{"can_view_dashboard":true,"can_view_po":true,"can_view_pr":true,"can_view_sector_pr":true,"can_view_suppliers":true,"can_view_reports":true,"can_view_analytics":true}'::jsonb;
BEGIN
  IF NOT v_first THEN RETURN; END IF;
  ALTER TABLE proc_users ADD COLUMN scope_all boolean NOT NULL DEFAULT false;

  -- الحارس يمنع أي تعديل صلاحيات بلا هويّة — نرفع هويّة الخدمة محصورةً بالمعاملة.
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);

  /* موظفو المكتب القائمون (بلا قطاع) كانوا بوصول كامل ضمنيّاً ⇒ يصير صريحاً،
     وتُكتب مفاتيحهم الغائبة بقيمتها الفعليّة اليوم فلا يتغيّر على أحد شيء.
     الموقوف لا يُمنَح شيئاً. */
  UPDATE proc_users u SET
    scope_all = true,
    permissions = '{"can_enter_prices":true,"can_manage_items":true,"can_delete":false,"can_export":true,"can_import":true,"can_manage_suppliers":true,"can_review_registrations":true,"can_manage_rfq":true,"can_approve_l1":false,"can_approve_l2":false,"can_verify_stock":false,"can_create_po":true,"can_edit_po":true,"can_approve_po":false,"can_delete_po":false,"can_receive_po":false,"can_view_amounts":true,"can_create_pr":true,"can_upload_docs":true,"can_comment":true,"can_print_followup":true,"can_view_catalog":true,"can_use_pricing":true,"can_use_ai":true,"can_view_audit":true,"can_manage_cloud":false,"can_manage_company":false,"can_manage_ai_settings":false,"can_manage_users":false}'::jsonb
                  || coalesce(u.permissions,'{}'::jsonb) || v_views
   WHERE coalesce(u.role,'user') <> 'admin' AND coalesce(u.active,true)
     AND coalesce(CASE WHEN jsonb_typeof(u.scope_sectors)='array' THEN jsonb_array_length(u.scope_sectors) END, 0) = 0;

  /* أصحاب القطاعات: شاشتا الأوامر والطلبات كما هي اليوم، وكل مفتاحٍ مكتبيّ كان
     محدَّداً عندهم **بلا أثر** (النطاق كان يُلغيه) يُكتب false — كي لا يفتح لهم
     هذا الملف شيئاً لم يكن مفتوحاً. ما يريده المالك يمنحه بعدها صراحةً. */
  UPDATE proc_users u SET
    permissions = coalesce(u.permissions,'{}'::jsonb)
      || '{"can_view_po":true,"can_view_pr":true,"can_view_dashboard":false,"can_view_suppliers":false,"can_view_reports":false,"can_view_analytics":false}'::jsonb
      || '{"can_enter_prices":false,"can_manage_items":false,"can_delete":false,"can_import":false,"can_manage_suppliers":false,"can_review_registrations":false,"can_create_po":false,"can_edit_po":false,"can_approve_po":false,"can_delete_po":false,"can_use_ai":false,"can_view_audit":false,"can_manage_cloud":false,"can_manage_company":false,"can_manage_ai_settings":false}'::jsonb
      || jsonb_build_object('can_view_sector_pr', coalesce((u.permissions->>'can_approve_l1')::boolean,false))
   WHERE coalesce(u.role,'user') <> 'admin'
     AND coalesce(CASE WHEN jsonb_typeof(u.scope_sectors)='array' THEN jsonb_array_length(u.scope_sectors) END, 0) > 0;
END $mig$;

-- ── ٢) النطاق: مغلق ما لم يُصرَّح ──
CREATE OR REPLACE FUNCTION proc_is_scoped() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  -- قطاعات مسمّاة تحكم أيّاً كان الدور · الأدمن بلا قطاعات = الكل · وغيره يلزمه
  -- `scope_all` صريح. لا صفّ للمستخدم ⇒ مُنطَّق بلا قطاع ⇒ لا يرى شيئاً.
  SELECT coalesce((
    SELECT CASE
      WHEN coalesce(CASE WHEN jsonb_typeof(u.scope_sectors)='array'
                         THEN jsonb_array_length(u.scope_sectors) END, 0) > 0 THEN true
      WHEN u.role = 'admin' THEN false
      ELSE NOT coalesce(u.scope_all, false) END
    FROM proc_users u
    WHERE lower(u.username) = lower(proc_me()) AND coalesce(u.active, true) LIMIT 1), true);
$$;

CREATE OR REPLACE FUNCTION proc_can_see_po(p_sector text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE
           WHEN proc_me() IS NULL    THEN false
           WHEN NOT proc_is_scoped() THEN true
           ELSE coalesce(p_sector = ANY(proc_scope_sectors()), false)
         END;
$$;

-- ── ٣) المفتاح: دلالة واحدة لكل مستدعٍ ──
CREATE OR REPLACE FUNCTION proc_has_perm(p_key text, p_office_default boolean DEFAULT true)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(
    SELECT 1 FROM proc_users u
     WHERE lower(u.username) = lower(proc_me())
       AND coalesce(u.active, true)
       AND (u.role = 'admin'
            OR coalesce((u.permissions ->> p_key)::boolean,
                        CASE WHEN proc_is_scoped() THEN false ELSE p_office_default END)));
$$;

CREATE OR REPLACE FUNCTION pr_has_perm(p_key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE p_key
    WHEN 'can_create_pr'    THEN pr_has_module_perm('pr_create')
    WHEN 'can_upload_docs'  THEN pr_has_module_perm('pr_upload_attachments')
    WHEN 'can_comment'      THEN pr_has_module_perm('pr_comment')
    WHEN 'can_approve_l1'   THEN pr_has_module_perm('pr_approve_maintenance')
    WHEN 'can_approve_l2'   THEN pr_has_module_perm('pr_authorize_pricing')
    WHEN 'can_manage_rfq'   THEN pr_has_module_perm('pr_manage_pricing')
    WHEN 'can_manage_users' THEN pr_has_module_perm('pr_manage_users')
    WHEN 'can_view_amounts' THEN pr_has_module_perm('pr_view_financials')
    -- ⚠️ كان السقوط إلى مفاتيح الموديل وحدها فيُرجع false لكل can_* آخر
    --    (can_receive_po · can_edit_po · can_review_registrations …).
    ELSE coalesce((pr_effective_permissions()->>p_key)::boolean, false)
         OR proc_has_perm(p_key, false)
  END;
$$;

/* أيٌّ من هذه المفاتيح؟ — صيغة السياسات. */
CREATE OR REPLACE FUNCTION proc_has_any(VARIADIC p_keys text[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS(SELECT 1 FROM unnest(p_keys) k WHERE proc_has_perm(k, false));
$$;
-- من يقرأ الأصناف: تصفّحٌ صريح، أو فعلٌ لا يتمّ إلا بها (إدخال · تسعير · تحرير أمر شراء).
CREATE OR REPLACE FUNCTION proc_can_read_items() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT proc_has_any('can_view_catalog','can_manage_items','can_enter_prices','can_use_pricing','can_create_po','can_edit_po','can_import');
$$;
CREATE OR REPLACE FUNCTION proc_can_read_prices() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT proc_can_read_items() AND proc_can_view_amounts();
$$;
CREATE OR REPLACE FUNCTION proc_can_read_suppliers() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT proc_has_any('can_view_suppliers','can_manage_suppliers','can_review_registrations','can_enter_prices','can_create_po','can_edit_po','can_import');
$$;
CREATE OR REPLACE FUNCTION reg_can_review() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT proc_me() IS NOT NULL AND proc_has_perm('can_review_registrations', false);
$$;
-- وثائق الموردين وبياناتهم البنكيّة: المراجِع ومن يدير الموردين وحدهما.
CREATE OR REPLACE FUNCTION reg_can_read() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT reg_can_review() OR proc_has_perm('can_manage_suppliers', false);
$$;
CREATE OR REPLACE FUNCTION proc_can_manage_settings() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT pr_has_perm('can_manage_users')
      OR proc_has_any('can_manage_company','can_review_registrations','can_manage_ai_settings');
$$;

-- ── ٤) موديل طلبات الشراء: «طلبات قطاعه» مفتاحٌ يُمنَح، و«كل الطلبات» يحدّها النطاق ──
CREATE OR REPLACE FUNCTION pr_effective_permissions(p_username text DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (
    SELECT u.* FROM proc_users u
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
      'pr_manage_users', CASE WHEN me.permissions ? 'can_manage_users' THEN (me.permissions->>'can_manage_users')::boolean ELSE NULL END
    )) AS permissions FROM me
  )
  SELECT CASE WHEN EXISTS (SELECT 1 FROM me WHERE role='admin')
    THEN (SELECT permissions FROM proc_pr_permission_profiles WHERE profile_key='module_admin')
    ELSE coalesce((SELECT permissions FROM profile),'{}'::jsonb)
         || coalesce((SELECT permissions FROM legacy),'{}'::jsonb)
         || coalesce((SELECT pr_permission_overrides FROM me),'{}'::jsonb)
  END;
$$;

CREATE OR REPLACE FUNCTION pr_can_view_request(p_pr_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH me AS (
    SELECT u.username, u.department_id, u.pr_department_ids
    FROM proc_users u WHERE lower(u.username)=lower(proc_me()) AND coalesce(u.active,true) LIMIT 1
  )
  SELECT proc_has_perm('can_view_pr', false) AND EXISTS (
    SELECT 1 FROM proc_purchase_requests r, me
    WHERE r.id=p_pr_id AND (
      (pr_has_module_perm('pr_view_own') AND (lower(coalesce(r.requester,''))=lower(me.username)
                                           OR lower(coalesce(r.requested_by,''))=lower(me.username)))
      -- «كل الطلبات» لمن حُصِر بقطاعات = كل طلبات قطاعاته.
      OR (pr_has_module_perm('pr_view_all') AND proc_can_see_po(r.sector))
      OR (pr_has_module_perm('pr_view_department') AND (
            r.department_id=me.department_id
            OR r.department_id=ANY(coalesce(me.pr_department_ids,'{}'::text[]))
            OR (proc_is_scoped() AND proc_can_see_po(r.sector))))
      OR EXISTS (SELECT 1 FROM proc_pr_approvals a WHERE a.pr_id=r.id AND lower(coalesce(a.approver,''))=lower(me.username))
    )
  );
$$;

-- ── ٥) حارس المستخدمين: `scope_all` صلاحية — يدخل قائمته في الهجرة نفسها ──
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
  THEN RETURN NEW; END IF;
  IF pr_has_perm('can_manage_users') THEN RETURN COALESCE(NEW, OLD); END IF;
  RAISE EXCEPTION 'تعديل المستخدمين أو صلاحياتهم يتطلّب صلاحية «إدارة المستخدمين»';
END $$;

CREATE OR REPLACE FUNCTION proc_settings_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF pr_is_service() OR proc_can_manage_settings() THEN RETURN COALESCE(NEW, OLD); END IF;
  -- سجلّ المشاريع جزءٌ من تحرير أوامر الشراء لا إعدادٌ إداريّ.
  IF coalesce(NEW.key, OLD.key) = 'projects_registry' AND TG_OP <> 'DELETE'
     AND proc_has_perm('can_edit_po', false) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'تعديل الإعدادات يتطلّب صلاحية إدارية';
END $$;

-- ── ٦) السياسات: لكل جدول مفتاحُه ──
--  ⚠️ `(SELECT f())` لا `f()`: تُحسَب مرّة واحدة للاستعلام لا لكل صفّ.
--  ⚠️ الحذف بالتعداد لا بالاسم: المتساهلة تُجمَع بـOR فواحدة ناجية تُلغي الباقي.
DO $drop$
DECLARE r record;
BEGIN
  FOR r IN SELECT policyname, tablename FROM pg_policies WHERE schemaname='public'
    AND tablename IN ('proc_items','proc_history','proc_suppliers','proc_purchase_orders','proc_audit_log')
  LOOP EXECUTE format('DROP POLICY %I ON %I', r.policyname, r.tablename); END LOOP;
  -- التقييديّة وحدها على هذه (سياسات anon للتسجيل العامّ لا تُمَسّ).
  FOR r IN SELECT policyname, tablename FROM pg_policies WHERE schemaname='public' AND permissive='RESTRICTIVE'
    AND tablename IN ('proc_supplier_registrations','proc_rfqs','proc_rfq_quotes','proc_item_aliases','proc_ai_usage','proc_settings')
  LOOP EXECUTE format('DROP POLICY %I ON %I', r.policyname, r.tablename); END LOOP;
END $drop$;

CREATE POLICY cat_select ON proc_items FOR SELECT TO authenticated USING ((SELECT proc_can_read_items()));
CREATE POLICY cat_insert ON proc_items FOR INSERT TO authenticated WITH CHECK ((SELECT proc_has_any('can_manage_items','can_import')));
CREATE POLICY cat_update ON proc_items FOR UPDATE TO authenticated
  USING ((SELECT proc_has_any('can_manage_items','can_import'))) WITH CHECK ((SELECT proc_has_any('can_manage_items','can_import')));
CREATE POLICY cat_delete ON proc_items FOR DELETE TO authenticated USING ((SELECT proc_has_perm('can_delete', false)));

-- السجل السعري أسعارٌ كلّه ⇒ شرطه رؤية المبالغ. ومحرّر الأمر يكتب أسعار أمره وحدها (`PO:`).
CREATE POLICY cat_select ON proc_history FOR SELECT TO authenticated USING ((SELECT proc_can_read_prices()));
CREATE POLICY cat_insert ON proc_history FOR INSERT TO authenticated WITH CHECK (
  (SELECT proc_has_any('can_enter_prices','can_manage_items','can_import'))
  OR (reference LIKE 'PO:%' AND (SELECT proc_has_any('can_create_po','can_edit_po','can_approve_po'))));
CREATE POLICY cat_update ON proc_history FOR UPDATE TO authenticated
  USING ((SELECT proc_has_any('can_enter_prices','can_import'))
         OR (reference LIKE 'PO:%' AND (SELECT proc_has_any('can_create_po','can_edit_po','can_approve_po'))))
  WITH CHECK ((SELECT proc_has_any('can_enter_prices','can_import'))
         OR (reference LIKE 'PO:%' AND (SELECT proc_has_any('can_create_po','can_edit_po','can_approve_po'))));
CREATE POLICY cat_delete ON proc_history FOR DELETE TO authenticated
  USING ((SELECT proc_has_perm('can_delete', false))
         OR (reference LIKE 'PO:%' AND (SELECT proc_has_any('can_edit_po','can_delete_po'))));

CREATE POLICY cat_select ON proc_suppliers FOR SELECT TO authenticated USING ((SELECT proc_can_read_suppliers()));
CREATE POLICY cat_insert ON proc_suppliers FOR INSERT TO authenticated
  WITH CHECK ((SELECT proc_has_any('can_manage_suppliers','can_review_registrations','can_enter_prices','can_import')));
CREATE POLICY cat_update ON proc_suppliers FOR UPDATE TO authenticated
  USING ((SELECT proc_has_any('can_manage_suppliers','can_review_registrations')))
  WITH CHECK ((SELECT proc_has_any('can_manage_suppliers','can_review_registrations')));
CREATE POLICY cat_delete ON proc_suppliers FOR DELETE TO authenticated USING ((SELECT proc_has_perm('can_delete', false)));

/* أوامر الشراء: القطاع **و**المفتاح. والجدول الأساس يحمل المبالغ، فلا يقرؤه من لا
   يراها — يقرأ `proc_po_visible` الذي يُفرغها. والكتابة لمن يرى المبالغ وحده: صفّه
   وصله بلا أسعار فرفعُه كان سيمحوها. */
CREATE POLICY po_select ON proc_purchase_orders FOR SELECT TO authenticated
  USING ((SELECT proc_has_perm('can_view_po', false)) AND (SELECT proc_can_view_amounts()) AND proc_can_see_po(sector));
CREATE POLICY po_insert ON proc_purchase_orders FOR INSERT TO authenticated
  WITH CHECK ((SELECT proc_has_any('can_create_po','can_import')) AND (SELECT proc_can_view_amounts()) AND proc_can_see_po(sector));
CREATE POLICY po_update ON proc_purchase_orders FOR UPDATE TO authenticated
  USING ((SELECT proc_has_any('can_edit_po','can_approve_po','can_import')) AND (SELECT proc_can_view_amounts()) AND proc_can_see_po(sector))
  WITH CHECK ((SELECT proc_has_any('can_edit_po','can_approve_po','can_import')) AND (SELECT proc_can_view_amounts()) AND proc_can_see_po(sector));
CREATE POLICY po_delete ON proc_purchase_orders FOR DELETE TO authenticated
  USING ((SELECT proc_has_perm('can_delete_po', false)) AND proc_can_see_po(sector));

CREATE OR REPLACE VIEW proc_po_visible WITH (security_invoker = false) AS
SELECT po_number, issue_date, sector, project, supplier, officer, payment_method, priority,
       expected_delivery, actual_delivery, status, days_delayed, delay_reason, notes, category,
       lead_time_days, status_history, receipts, comments, source, created_by, created_at, updated_by, updated_at,
       CASE WHEN (SELECT proc_can_view_amounts()) THEN subtotal END AS subtotal,
       CASE WHEN (SELECT proc_can_view_amounts()) THEN vat      END AS vat,
       CASE WHEN (SELECT proc_can_view_amounts()) THEN total    END AS total,
       CASE WHEN (SELECT proc_can_view_amounts()) THEN items
            ELSE (SELECT coalesce(jsonb_agg(e.value - 'price'), '[]'::jsonb)
                    FROM jsonb_array_elements(coalesce(proc_purchase_orders.items, '[]'::jsonb)) e(value)) END AS items
  FROM proc_purchase_orders
 WHERE (SELECT proc_has_perm('can_view_po', false)) AND proc_can_see_po(sector);
REVOKE ALL ON proc_po_visible FROM PUBLIC, anon, authenticated;
GRANT SELECT ON proc_po_visible TO authenticated;

-- قائمة الإكمال (أسماء ووحدات بلا أسعار) لمن يرفع طلباً أو يقرأ الأصناف.
CREATE OR REPLACE VIEW proc_items_lookup WITH (security_invoker = false) AS
SELECT code, name, category, proc_unit_canon(unit) AS unit
  FROM proc_items i
 WHERE coalesce(name,'') <> ''
   AND (SELECT pr_has_module_perm('pr_create') OR proc_can_read_items());
REVOKE ALL ON proc_items_lookup FROM PUBLIC, anon, authenticated;
GRANT SELECT ON proc_items_lookup TO authenticated;

CREATE POLICY audit_insert ON proc_audit_log FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY audit_select ON proc_audit_log FOR SELECT TO authenticated
  USING ((SELECT proc_has_perm('can_view_audit', false))
         -- سجلّ مراسلات الموردين تقرؤه شاشة المراجعة كي لا تُرسَل الدعوة مرّتين.
         OR (entity_type IN ('supplier_invite','supplier_doc','supplier','receipt_reminder') AND (SELECT reg_can_review())));

CREATE POLICY perm_read ON proc_supplier_registrations AS RESTRICTIVE FOR SELECT TO authenticated USING ((SELECT reg_can_read()));
CREATE POLICY perm_all  ON proc_rfqs       AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT NOT proc_is_scoped() AND proc_has_perm('can_manage_rfq', false)))
  WITH CHECK ((SELECT NOT proc_is_scoped() AND proc_has_perm('can_manage_rfq', false)));
CREATE POLICY perm_all  ON proc_rfq_quotes AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT NOT proc_is_scoped() AND proc_has_perm('can_manage_rfq', false)))
  WITH CHECK ((SELECT NOT proc_is_scoped() AND proc_has_perm('can_manage_rfq', false)));

CREATE POLICY perm_read ON proc_item_aliases AS RESTRICTIVE FOR SELECT TO authenticated USING ((SELECT proc_can_read_items()));
CREATE POLICY perm_ins  ON proc_item_aliases AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT proc_has_any('can_enter_prices','can_manage_items','can_import')));
CREATE POLICY perm_upd  ON proc_item_aliases AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT proc_has_any('can_enter_prices','can_manage_items','can_import')));
CREATE POLICY perm_del  ON proc_item_aliases AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT proc_has_any('can_manage_items','can_delete')));

-- سجلّ استعمال الذكاء: كلٌّ يقيّد استعماله هو (قراءة نموذج الطلب متاحة للميدان).
CREATE POLICY perm_read ON proc_ai_usage AS RESTRICTIVE FOR SELECT TO authenticated
  USING (lower(username) = (SELECT lower(proc_me())) OR (SELECT proc_has_any('can_use_ai','can_manage_ai_settings')));
CREATE POLICY perm_ins ON proc_ai_usage AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (lower(username) = (SELECT lower(proc_me())));
CREATE POLICY perm_upd ON proc_ai_usage AS RESTRICTIVE FOR UPDATE TO authenticated USING (false);
CREATE POLICY perm_del ON proc_ai_usage AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((SELECT proc_has_perm('can_manage_ai_settings', false)));

CREATE POLICY perm_read ON proc_settings AS RESTRICTIVE FOR SELECT TO authenticated
  USING (key IN ('projects_registry','company_info','approval_threshold','approval_threshold_l1','approval_threshold_l2','anomaly_pct')
         OR (SELECT pr_has_perm('can_manage_users') OR proc_has_any('can_manage_company','can_manage_ai_settings'))
         OR (key = 'ai_config' AND (SELECT proc_has_perm('can_use_ai', false)))
         OR (key IN ('supplier_invite_auto','receipt_reminder_auto','email_templates') AND (SELECT reg_can_review())));
CREATE POLICY perm_ins ON proc_settings AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT proc_can_manage_settings()) OR (key='projects_registry' AND (SELECT proc_has_perm('can_edit_po', false))));
CREATE POLICY perm_upd ON proc_settings AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT proc_can_manage_settings()) OR (key='projects_registry' AND (SELECT proc_has_perm('can_edit_po', false))))
  WITH CHECK ((SELECT proc_can_manage_settings()) OR (key='projects_registry' AND (SELECT proc_has_perm('can_edit_po', false))));
CREATE POLICY perm_del ON proc_settings AS RESTRICTIVE FOR DELETE TO authenticated USING ((SELECT proc_can_manage_settings()));

DROP POLICY IF EXISTS users_select ON proc_users;
CREATE POLICY users_select ON proc_users FOR SELECT TO authenticated
  USING (lower(username) = (SELECT lower(proc_me()))
         OR (SELECT NOT proc_is_scoped() OR pr_has_perm('can_manage_users')));

-- ── ٧) «اعتماد أمر الشراء» يمنع فعلاً: إخراج الأمر من المراجعة لمن يملكه ──
--  SECURITY INVOKER عمداً: `current_user` هو دور المتصل، ودوال الخادم (الاستلام…)
--  تعمل بالمالك فلا تُعترَض.
CREATE OR REPLACE FUNCTION proc_po_approval_gate() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;
  -- من يعتمد ولا يعدّل: يغيّر الحالة وحدها لا محتوى الأمر.
  IF TG_OP = 'UPDATE' AND NOT proc_has_any('can_edit_po','can_import')
     AND (NEW.items IS DISTINCT FROM OLD.items OR NEW.supplier IS DISTINCT FROM OLD.supplier
          OR NEW.sector IS DISTINCT FROM OLD.sector OR NEW.project IS DISTINCT FROM OLD.project
          OR NEW.payment_method IS DISTINCT FROM OLD.payment_method) THEN
    RAISE EXCEPTION 'تعديل محتوى الأمر يتطلّب صلاحية «تعديل أمر شراء»';
  END IF;
  IF coalesce(NEW.status,'قيد المراجعة') IN ('قيد المراجعة','ملغى') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND coalesce(OLD.status,'قيد المراجعة') <> 'قيد المراجعة' THEN RETURN NEW; END IF;
  IF proc_has_any('can_approve_po','can_import') THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'إخراج الأمر من «قيد المراجعة» يتطلّب صلاحية «اعتماد أمر شراء»';
END $$;
DROP TRIGGER IF EXISTS trg_po_approval_gate ON proc_purchase_orders;
CREATE TRIGGER trg_po_approval_gate BEFORE INSERT OR UPDATE ON proc_purchase_orders
  FOR EACH ROW EXECUTE FUNCTION proc_po_approval_gate();

-- ── ٨) وثائق الموردين القديمة في مخزن Supabase: لمن يقرأ التسجيلات ──
DO $st$
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN RETURN; END IF;
  EXECUTE 'DROP POLICY IF EXISTS supplier_docs_read_staff ON storage.objects';
  EXECUTE $p$CREATE POLICY supplier_docs_read_staff ON storage.objects FOR SELECT TO authenticated
           USING (bucket_id = 'supplier-docs' AND (SELECT public.reg_can_read()))$p$;
END $st$;

-- ── ٩) امتيازات التنفيذ (Supabase تمنح EXECUTE للجميع افتراضيّاً) ──
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['proc_is_scoped()','proc_can_see_po(text)','proc_has_perm(text,boolean)','pr_has_perm(text)',
    'proc_has_any(text[])','proc_can_read_items()','proc_can_read_prices()','proc_can_read_suppliers()',
    'reg_can_review()','reg_can_read()','proc_can_manage_settings()','pr_can_view_request(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
  REVOKE ALL ON FUNCTION proc_po_approval_gate(), proc_users_guard(), proc_settings_guard() FROM PUBLIC, anon, authenticated;
END $g$;
