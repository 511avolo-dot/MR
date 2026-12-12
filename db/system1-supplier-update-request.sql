-- ═══════════════════════════════════════════════════════════════════════════
-- نظام 1 — تحديث بيانات المورّد **المعتمد**: طلب من المشتريات · تعديل من المورّد
--          · مراجعة حقلاً حقلاً · لا شيء يمسّ البيانات المعتمدة قبل القرار
-- ═══════════════════════════════════════════════════════════════════════════
-- المشكلة (2026-12-12): المورّد المعتمد لا يستطيع تعديل أي شيء — صفحة التسجيل تقول
-- «تم قبول طلبك مسبقاً». فتغيّر الآيبان أو انتهاء السجل أو تغيّر مسؤول التواصل يُتابَع
-- خارج النظام (واتساب/بريد) ويُكتب يدوياً، بلا أثر ولا مراجعة.
--
-- التصميم:
--   ١) المراجِع يطلب التحديث (request_registration_update) ⇒ رمز لمرّة واحدة + ملاحظات
--      (الوثائق/الأقسام/الحقول المطلوبة). الطلب يبقى **معتمداً** طوال الدورة.
--   ٢) المورّد يفتح register.html?update=…&t=… ⇒ يرى بياناته المعتمدة ويعدّل
--      ⇒ submit_registration_update يحفظ التعديل في pending_update **فقط**.
--   ٣) المراجِع يرى الفروق ويقبل حقولاً بعينها (apply_registration_update) أو يرفض الكل
--      (reject_registration_update). المقبول وحده يُكتب، وصورة ما قبله تُحفظ في السجلّ.
--   الوثائق الجديدة تُرفع بأسماء عشوائية فريدة (reg-doc لا يحذف ولا يستبدل)، فالمعتمدة
--   تبقى في مكانها حتى يقبل المراجِع الجديدة.
--
-- يتطلّب: db/system1-resubmit-full-fields.sql (عمود resubmission_history) ودوالّ
--         النطاق (proc_me · proc_is_scoped · proc_has_perm). آمنة للتشغيل أكثر من مرّة.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE proc_supplier_registrations
  ADD COLUMN IF NOT EXISTS update_status        text,
  ADD COLUMN IF NOT EXISTS update_token         text,
  ADD COLUMN IF NOT EXISTS update_notes         text,
  ADD COLUMN IF NOT EXISTS update_requested_at  timestamptz,
  ADD COLUMN IF NOT EXISTS update_requested_by  text,
  ADD COLUMN IF NOT EXISTS update_submitted_at  timestamptz,
  ADD COLUMN IF NOT EXISTS pending_update       jsonb;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'proc_supplier_registrations_update_status_chk') THEN
    ALTER TABLE proc_supplier_registrations ADD CONSTRAINT proc_supplier_registrations_update_status_chk
      CHECK (update_status IS NULL OR update_status IN ('requested','submitted'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_proc_supplier_registrations_update_status
  ON proc_supplier_registrations (update_status) WHERE update_status IS NOT NULL;

-- الحقول التي يجوز للمورّد تحديثها (لا الحالة ولا الرموز ولا السجلّ ولا رابط البطاقة)
CREATE OR REPLACE FUNCTION reg_update_keys()
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT ARRAY[
    'legal_name_ar','legal_name_en','trade_name','entity_type','country','city',
    'established_date','established_hijri','commercial_reg','cr_issue_date','cr_expiry_date','chamber',
    'chamber_membership','chamber_expiry','vat_number','zakat_number','gosi_number','address',
    'po_box','postal_code','phone','fax','website','email',
    'contact_name','contact_title','contact_mobile','contact_phone','contact_email','sales_name',
    'sales_mobile','sales_email','finance_name','finance_mobile','finance_email','business_description',
    'activity_start_year','paid_capital','employees_total','employees_saudi','contractor_grade','business_scope',
    'sectors','products_services','rep_name','rep_title','rep_id_number','doc_paths',
    'bank_name','account_holder','account_number','iban','local_content_has','local_content_cert_no',
    'local_content_percentage','local_content_expiry'
  ]
$$;

-- صلاحية المراجِع: مستخدم مكتب (غير مُنطَّق) بصلاحية مراجعة التسجيلات
CREATE OR REPLACE FUNCTION reg_can_review()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT proc_me() IS NOT NULL AND NOT proc_is_scoped()
         AND proc_has_perm('can_review_registrations', true)
$$;

-- ١) طلب التحديث — من المراجِع
CREATE OR REPLACE FUNCTION request_registration_update(p_id text, p_notes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row proc_supplier_registrations; v_token text;
BEGIN
  IF NOT reg_can_review() THEN RAISE EXCEPTION 'غير مصرّح: مراجعة التسجيلات' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_row FROM proc_supplier_registrations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الطلب غير موجود'; END IF;
  IF v_row.status <> 'approved' THEN RAISE EXCEPTION 'طلب التحديث للموردين المعتمدين فقط'; END IF;
  IF v_row.update_status = 'submitted' THEN
    RAISE EXCEPTION 'لدى المورّد تحديث بانتظار المراجعة — راجِعه أولاً';
  END IF;
  v_token := md5(random()::text || clock_timestamp()::text || p_id) || md5(random()::text || p_id);
  UPDATE proc_supplier_registrations SET
    update_status = 'requested', update_token = v_token,
    update_notes = coalesce(p_notes, '{}'::jsonb)::text,
    update_requested_at = now(), update_requested_by = proc_me(),
    update_submitted_at = NULL, pending_update = NULL
  WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'token', v_token);
END;
$$;

-- ٢أ) قراءة المورّد لبياناته المعتمدة — بالرمز فقط
CREATE OR REPLACE FUNCTION get_registration_for_update(p_id text, p_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row proc_supplier_registrations;
BEGIN
  IF p_id IS NULL OR p_token IS NULL OR length(p_token) < 16 THEN RETURN NULL; END IF;
  SELECT * INTO v_row FROM proc_supplier_registrations WHERE id = p_id;
  IF NOT FOUND OR v_row.status <> 'approved' OR v_row.update_status IS DISTINCT FROM 'requested'
     OR v_row.update_token IS NULL OR v_row.update_token <> p_token THEN
    RETURN NULL;
  END IF;
  RETURN to_jsonb(v_row) - ARRAY['revision_token','update_token','resubmission_history',
                                 'pending_update','metrics','review_notes','reviewed_by','last_notify'];
END;
$$;

-- ٢ب) إرسال التحديث — يُحفَظ معلَّقاً ولا يمسّ البيانات المعتمدة، والرمز يُستهلَك
CREATE OR REPLACE FUNCTION submit_registration_update(p_id text, p_token text, p_data jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row proc_supplier_registrations; v_pending jsonb; v_name text;
BEGIN
  SELECT * INTO v_row FROM proc_supplier_registrations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'registration not found'; END IF;
  IF v_row.status <> 'approved' OR v_row.update_status IS DISTINCT FROM 'requested'
     OR v_row.update_token IS NULL OR v_row.update_token <> p_token THEN
    RAISE EXCEPTION 'invalid token or state';
  END IF;
  -- القائمة البيضاء وحدها — ما سواها (الحالة · الرموز · رابط البطاقة) يُسقَط
  SELECT coalesce(jsonb_object_agg(k, v), '{}'::jsonb) INTO v_pending
    FROM jsonb_each(coalesce(p_data, '{}'::jsonb)) AS e(k, v)
   WHERE k = ANY (reg_update_keys());
  UPDATE proc_supplier_registrations SET
    pending_update = v_pending, update_status = 'submitted',
    update_submitted_at = now(), update_token = NULL
  WHERE id = p_id;

  -- جرس للمراجعين (الخادم وحده يكتب الإشعارات — الصفحة العامّة لا تملك ذلك)
  v_name := coalesce(nullif(v_row.legal_name_ar, ''), v_row.legal_name_en, p_id);
  BEGIN
    INSERT INTO proc_notifications (id, recipient, type, title, body, link, read)
    SELECT 'ntf_' || floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint || '_' || md5(u.username || random()::text),
           u.username, 'system', 'تحديث بيانات مورّد بانتظار المراجعة',
           v_name || ' — أرسل تحديث بياناته (' || p_id || ')', 'registrations', false
      FROM proc_users u
     WHERE u.active AND (u.role = 'admin' OR coalesce(u.permissions->>'can_review_registrations', 'true') <> 'false')
       AND coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(u.scope_sectors) = 'array' THEN u.scope_sectors END), 0) = 0;
  EXCEPTION WHEN OTHERS THEN NULL;  -- الإشعار تيسير — لا يُفشل حفظ التحديث
  END;
END;
$$;

-- ٣أ) قبول حقول بعينها — المقبول وحده يُكتب، وصورة ما قبله تُحفظ
CREATE OR REPLACE FUNCTION apply_registration_update(p_id text, p_keys text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row proc_supplier_registrations; v_merged proc_supplier_registrations;
        v_keys text[]; v_take jsonb;
BEGIN
  IF NOT reg_can_review() THEN RAISE EXCEPTION 'غير مصرّح: مراجعة التسجيلات' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_row FROM proc_supplier_registrations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'الطلب غير موجود'; END IF;
  IF v_row.update_status IS DISTINCT FROM 'submitted' OR v_row.pending_update IS NULL THEN
    RAISE EXCEPTION 'لا تحديث بانتظار المراجعة';
  END IF;
  SELECT coalesce(array_agg(k), ARRAY[]::text[]) INTO v_keys
    FROM unnest(coalesce(p_keys, ARRAY[]::text[])) AS k
   WHERE k = ANY (reg_update_keys()) AND v_row.pending_update ? k;
  IF cardinality(v_keys) = 0 THEN RAISE EXCEPTION 'لم يُحدَّد حقل للقبول — للرفض استعمل «رفض التحديث»'; END IF;
  SELECT jsonb_object_agg(k, v_row.pending_update -> k) INTO v_take FROM unnest(v_keys) AS k;
  v_merged := jsonb_populate_record(v_row, v_take);

  UPDATE proc_supplier_registrations SET
    legal_name_ar            = v_merged.legal_name_ar,
    legal_name_en            = v_merged.legal_name_en,
    trade_name               = v_merged.trade_name,
    entity_type              = v_merged.entity_type,
    country                  = v_merged.country,
    city                     = v_merged.city,
    established_date         = v_merged.established_date,
    established_hijri        = v_merged.established_hijri,
    commercial_reg           = v_merged.commercial_reg,
    cr_issue_date            = v_merged.cr_issue_date,
    cr_expiry_date           = v_merged.cr_expiry_date,
    chamber                  = v_merged.chamber,
    chamber_membership       = v_merged.chamber_membership,
    chamber_expiry           = v_merged.chamber_expiry,
    vat_number               = v_merged.vat_number,
    zakat_number             = v_merged.zakat_number,
    gosi_number              = v_merged.gosi_number,
    address                  = v_merged.address,
    po_box                   = v_merged.po_box,
    postal_code              = v_merged.postal_code,
    phone                    = v_merged.phone,
    fax                      = v_merged.fax,
    website                  = v_merged.website,
    email                    = v_merged.email,
    contact_name             = v_merged.contact_name,
    contact_title            = v_merged.contact_title,
    contact_mobile           = v_merged.contact_mobile,
    contact_phone            = v_merged.contact_phone,
    contact_email            = v_merged.contact_email,
    sales_name               = v_merged.sales_name,
    sales_mobile             = v_merged.sales_mobile,
    sales_email              = v_merged.sales_email,
    finance_name             = v_merged.finance_name,
    finance_mobile           = v_merged.finance_mobile,
    finance_email            = v_merged.finance_email,
    business_description     = v_merged.business_description,
    activity_start_year      = v_merged.activity_start_year,
    paid_capital             = v_merged.paid_capital,
    employees_total          = v_merged.employees_total,
    employees_saudi          = v_merged.employees_saudi,
    contractor_grade         = v_merged.contractor_grade,
    business_scope           = v_merged.business_scope,
    sectors                  = v_merged.sectors,
    products_services        = v_merged.products_services,
    rep_name                 = v_merged.rep_name,
    rep_title                = v_merged.rep_title,
    rep_id_number            = v_merged.rep_id_number,
    doc_paths                = v_merged.doc_paths,
    bank_name                = v_merged.bank_name,
    account_holder           = v_merged.account_holder,
    account_number           = v_merged.account_number,
    iban                     = v_merged.iban,
    local_content_has        = v_merged.local_content_has,
    local_content_cert_no    = v_merged.local_content_cert_no,
    local_content_percentage = v_merged.local_content_percentage,
    local_content_expiry     = v_merged.local_content_expiry,
    resubmission_history = (coalesce(v_row.resubmission_history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
        'at', now(), 'kind', 'update', 'by', proc_me(), 'accepted', to_jsonb(v_keys),
        'review_notes', v_row.update_notes,
        'data', to_jsonb(v_row) - ARRAY['revision_token','update_token','resubmission_history','pending_update','metrics']))),
    update_status = NULL, update_token = NULL, pending_update = NULL
  WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'applied', to_jsonb(v_keys), 'values', v_take);
END;
$$;

-- ٣ب) رفض التحديث كلّه — البيانات المعتمدة تبقى، والسبب يُحفظ
CREATE OR REPLACE FUNCTION reject_registration_update(p_id text, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row proc_supplier_registrations;
BEGIN
  IF NOT reg_can_review() THEN RAISE EXCEPTION 'غير مصرّح: مراجعة التسجيلات' USING ERRCODE = '42501'; END IF;
  IF length(trim(coalesce(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'سبب الرفض مطلوب'; END IF;
  SELECT * INTO v_row FROM proc_supplier_registrations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_row.update_status IS DISTINCT FROM 'submitted' THEN RAISE EXCEPTION 'لا تحديث بانتظار المراجعة'; END IF;
  UPDATE proc_supplier_registrations SET
    resubmission_history = coalesce(v_row.resubmission_history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
        'at', now(), 'kind', 'update_rejected', 'by', proc_me(), 'reason', p_reason,
        'proposed', v_row.pending_update)),
    update_status = NULL, update_token = NULL, pending_update = NULL
  WHERE id = p_id;
END;
$$;

-- الصلاحيات: سحب صريح (Supabase تمنح ALL افتراضياً) ثم منح محدَّد
REVOKE ALL ON FUNCTION reg_update_keys() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION reg_can_review() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION request_registration_update(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION apply_registration_update(text, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION reject_registration_update(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION get_registration_for_update(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION submit_registration_update(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reg_can_review() TO authenticated;
GRANT EXECUTE ON FUNCTION request_registration_update(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION apply_registration_update(text, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION reject_registration_update(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION get_registration_for_update(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION submit_registration_update(text, text, jsonb) TO anon, authenticated;
