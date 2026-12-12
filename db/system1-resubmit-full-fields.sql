-- ═══════════════════════════════════════════════════════════════════════════
-- نظام 1 — إعادة تقديم طلب التسجيل بعد «يحتاج تعديل»: لا حقل يضيع، ولا تعديل بلا أثر
-- ═══════════════════════════════════════════════════════════════════════════
-- العيب (مقيس من الكود 2026-12-12):
--   resubmit_registration في db/secure-resume.sql تُحدِّث الصفّ بقائمة أعمدة صريحة،
--   كُتِبت قبل أن تُضاف البيانات البنكية وشهادة المحتوى المحلي ورابط الدعوة والمقاييس.
--   فالمورّد الذي يُعاد إليه طلبه «صحّح الآيبان» ثمّ يُعيد التقديم: تُقبَل العملية
--   بنجاح **ويُرمى الآيبان الجديد صامتاً** — ويرى المراجِع القديم. عشرة حقول كذلك:
--   bank_name · account_holder · account_number · iban ·
--   local_content_has · local_content_cert_no · local_content_percentage · local_content_expiry ·
--   link_supplier_id · metrics
--
-- العلاج:
--   (1) الدالّة تُحدِّث الحقول العشرة أيضاً (ولا يُستبدَل رابط الدعوة بفراغ).
--   (2) قبل التحديث تحفظ صورة الطلب السابقة في resubmission_history (آخر 10 جولات)،
--       فيرى المراجِع **ما الذي تغيّر** بدل إعادة مراجعة النموذج كلّه.
--
-- آمنة للتشغيل أكثر من مرّة. لا تمسّ أي صفّ قائم. لا تُغيّر صلاحيات الدالّة.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE proc_supplier_registrations
  ADD COLUMN IF NOT EXISTS resubmission_history jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN proc_supplier_registrations.resubmission_history IS
  'صور الطلب قبل كل إعادة تقديم بعد «يحتاج تعديل» (الأحدث أخيراً، بحدّ 10): {at, review_notes, data}.';

CREATE OR REPLACE FUNCTION resubmit_registration(p_id text, p_token text, p_data jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing proc_supplier_registrations;
  v_merged   proc_supplier_registrations;
  v_snap     jsonb;
  v_hist     jsonb;
BEGIN
  SELECT * INTO v_existing FROM proc_supplier_registrations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'registration not found';
  END IF;
  IF v_existing.revision_token IS NULL
     OR v_existing.revision_token <> p_token
     OR v_existing.status <> 'needs_revision' THEN
    RAISE EXCEPTION 'invalid token or state';
  END IF;

  -- أعمدة التحكم (الحالة · الرمز · المراجعة · السجلّ · المعرّف) لا تُقرأ من v_merged:
  -- الـUPDATE أدناه يفرضها صراحةً، فلا يستطيع العميل تمريرها (محروس بـRS7).
  v_merged := jsonb_populate_record(v_existing, p_data);

  -- صورة ما قبل التعديل (البيانات وحدها — بلا حقول الحالة والرمز وتاريخ الجولات)
  v_snap := to_jsonb(v_existing) - ARRAY['revision_token','resubmission_history','status',
                                         'reviewed_by','reviewed_at','review_notes','metrics'];
  v_hist := coalesce(v_existing.resubmission_history, '[]'::jsonb)
            || jsonb_build_array(jsonb_build_object(
                 'at', now(),
                 'review_notes', v_existing.review_notes,
                 'data', v_snap));
  IF jsonb_array_length(v_hist) > 10 THEN
    v_hist := (SELECT coalesce(jsonb_agg(e ORDER BY o), '[]'::jsonb)
                 FROM jsonb_array_elements(v_hist) WITH ORDINALITY AS t(e, o)
                WHERE o > jsonb_array_length(v_hist) - 10);
  END IF;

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
    -- ↓ الحقول العشرة التي كانت تضيع
    bank_name                = v_merged.bank_name,
    account_holder           = v_merged.account_holder,
    account_number           = v_merged.account_number,
    iban                     = v_merged.iban,
    local_content_has        = v_merged.local_content_has,
    local_content_cert_no    = v_merged.local_content_cert_no,
    local_content_percentage = v_merged.local_content_percentage,
    local_content_expiry     = v_merged.local_content_expiry,
    link_supplier_id         = coalesce(v_merged.link_supplier_id, v_existing.link_supplier_id),
    metrics                  = v_merged.metrics,
    resubmission_history     = v_hist,
    status                   = 'pending',
    review_notes             = NULL,
    reviewed_by              = NULL,
    reviewed_at              = NULL,
    revision_token           = NULL,
    resubmitted_at           = now(),
    submitted_at             = now()
  WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION resubmit_registration(text, text, jsonb) FROM public;
GRANT EXECUTE ON FUNCTION resubmit_registration(text, text, jsonb) TO anon, authenticated;
