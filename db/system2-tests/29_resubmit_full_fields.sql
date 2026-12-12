-- ════════════════════════════════════════════════════════════════════════════
--  RS0–RS9 — نظام 1: إعادة تقديم طلب التسجيل بعد «يحتاج تعديل»
--  الكعب يُكمل جدول التسجيلات بأعمدته الحقيقية (من هجرات المستودع)، ثمّ
--  يُشغّل **الدالّة القديمة** فيُعيد إنتاج العيب (RS0 شرط لازم)، ثمّ الهجرة.
--  التأكيدات سلوكية بدور anon الفعليّ (هو من يستدعيها من صفحة المورّد).
-- ════════════════════════════════════════════════════════════════════════════
\set ON_ERROR_STOP on

ALTER TABLE proc_supplier_registrations
  ADD COLUMN IF NOT EXISTS legal_name_en TEXT, ADD COLUMN IF NOT EXISTS trade_name TEXT,
  ADD COLUMN IF NOT EXISTS entity_type TEXT,   ADD COLUMN IF NOT EXISTS country TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,          ADD COLUMN IF NOT EXISTS established_date TEXT,
  ADD COLUMN IF NOT EXISTS established_hijri TEXT, ADD COLUMN IF NOT EXISTS cr_issue_date TEXT,
  ADD COLUMN IF NOT EXISTS cr_expiry_date TEXT, ADD COLUMN IF NOT EXISTS chamber TEXT,
  ADD COLUMN IF NOT EXISTS chamber_membership TEXT, ADD COLUMN IF NOT EXISTS chamber_expiry TEXT,
  ADD COLUMN IF NOT EXISTS vat_number TEXT,    ADD COLUMN IF NOT EXISTS zakat_number TEXT,
  ADD COLUMN IF NOT EXISTS gosi_number TEXT,   ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS po_box TEXT,        ADD COLUMN IF NOT EXISTS postal_code TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,         ADD COLUMN IF NOT EXISTS fax TEXT,
  ADD COLUMN IF NOT EXISTS website TEXT,       ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS contact_name TEXT,  ADD COLUMN IF NOT EXISTS contact_title TEXT,
  ADD COLUMN IF NOT EXISTS contact_mobile TEXT, ADD COLUMN IF NOT EXISTS contact_phone TEXT,
  ADD COLUMN IF NOT EXISTS sales_name TEXT,    ADD COLUMN IF NOT EXISTS sales_mobile TEXT,
  ADD COLUMN IF NOT EXISTS sales_email TEXT,   ADD COLUMN IF NOT EXISTS finance_name TEXT,
  ADD COLUMN IF NOT EXISTS finance_mobile TEXT, ADD COLUMN IF NOT EXISTS finance_email TEXT,
  ADD COLUMN IF NOT EXISTS business_description TEXT, ADD COLUMN IF NOT EXISTS activity_start_year TEXT,
  ADD COLUMN IF NOT EXISTS paid_capital TEXT,  ADD COLUMN IF NOT EXISTS employees_total TEXT,
  ADD COLUMN IF NOT EXISTS employees_saudi TEXT, ADD COLUMN IF NOT EXISTS contractor_grade TEXT,
  ADD COLUMN IF NOT EXISTS business_scope TEXT, ADD COLUMN IF NOT EXISTS sectors JSONB,
  ADD COLUMN IF NOT EXISTS products_services JSONB, ADD COLUMN IF NOT EXISTS rep_name TEXT,
  ADD COLUMN IF NOT EXISTS rep_title TEXT,     ADD COLUMN IF NOT EXISTS rep_id_number TEXT,
  ADD COLUMN IF NOT EXISTS bank_name TEXT,     ADD COLUMN IF NOT EXISTS account_number TEXT,
  ADD COLUMN IF NOT EXISTS local_content_has boolean,
  ADD COLUMN IF NOT EXISTS local_content_cert_no text,
  ADD COLUMN IF NOT EXISTS local_content_percentage numeric(6,2),
  ADD COLUMN IF NOT EXISTS local_content_expiry TEXT,
  ADD COLUMN IF NOT EXISTS link_supplier_id TEXT, ADD COLUMN IF NOT EXISTS metrics jsonb,
  ADD COLUMN IF NOT EXISTS review_notes TEXT,  ADD COLUMN IF NOT EXISTS reviewed_by TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS revision_token TEXT,
  ADD COLUMN IF NOT EXISTS resubmitted_at TIMESTAMPTZ;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
END $$;

CREATE OR REPLACE FUNCTION rs_seed(p_id text) RETURNS void LANGUAGE sql AS $$
  DELETE FROM proc_supplier_registrations WHERE id = p_id;
  INSERT INTO proc_supplier_registrations
    (id, legal_name_ar, commercial_reg, iban, account_holder, bank_name, account_number,
     local_content_has, local_content_cert_no, local_content_percentage, local_content_expiry,
     link_supplier_id, metrics, contact_email, status, review_notes, revision_token)
  VALUES (p_id, 'مؤسسة الاختبار', '1010000001', 'SA0380000000608010167519', 'مؤسسة الاختبار',
          'الراجحي', '608010167519', false, NULL, NULL, NULL,
          'SUP-77', '{"duration_min":9}'::jsonb, 'a@b.sa', 'needs_revision',
          '{"type":"revision","general":"صحّح الآيبان"}', 'tok-12345678');
$$;

-- الدالّة القديمة كما هي في المستودع
\i db/secure-resume.sql

-- ════════════════════════════════════════════════════════════════════════════
--  RS0 [شرط لازم] — الدالّة القديمة تقبل العملية وتُسقِط الآيبان الجديد صامتاً
-- ════════════════════════════════════════════════════════════════════════════
SELECT rs_seed('DG-RS0');
SET ROLE anon;
SELECT resubmit_registration('DG-RS0','tok-12345678',
  '{"legal_name_ar":"مؤسسة الاختبار المعدّلة","iban":"SA4420000001234567891234"}'::jsonb);
RESET ROLE;
DO $rs0$
DECLARE r proc_supplier_registrations;
BEGIN
  SELECT * INTO r FROM proc_supplier_registrations WHERE id='DG-RS0';
  IF r.status <> 'pending' OR r.legal_name_ar <> 'مؤسسة الاختبار المعدّلة' THEN
    RAISE EXCEPTION 'RS0 فشل: الدالّة القديمة لم تُطبّق الحقول التي تعرفها — الكعب لا يُعيد إنتاج العيب';
  END IF;
  IF r.iban <> 'SA0380000000608010167519' THEN
    RAISE EXCEPTION 'RS0 فشل: الآيبان تغيّر بالدالّة القديمة — العيب غير مُعاد إنتاجه، فالاختبار فراغيّ';
  END IF;
  RAISE NOTICE 'RS0 ✅ [شرط لازم] الدالّة القديمة تُسقِط الآيبان المصحَّح صامتاً (العيب مُعاد إنتاجه)';
END $rs0$;

-- الهجرة نفسها هي العلاج
\i db/system1-resubmit-full-fields.sql

-- ════════════════════════════════════════════════════════════════════════════
--  RS1 — الحقول العشرة تُحفَظ · RS2 — رابط الدعوة لا يُمحى بفراغ
--  RS3 — الحالة pending والرمز يُستهلَك · RS4 — صورة ما قبل التعديل محفوظة
-- ════════════════════════════════════════════════════════════════════════════
SELECT rs_seed('DG-RS1');
SET ROLE anon;
SELECT resubmit_registration('DG-RS1','tok-12345678', jsonb_build_object(
  'iban','SA4420000001234567891234', 'account_holder','مؤسسة الاختبار التجارية',
  'bank_name','الأهلي', 'account_number','1234567891234',
  'local_content_has',true, 'local_content_cert_no','LC-555',
  'local_content_percentage',42.5, 'local_content_expiry','2027-12-31',
  'link_supplier_id',NULL, 'metrics','{"duration_min":4,"resumed":true}'::jsonb));
RESET ROLE;
DO $rs14$
DECLARE r proc_supplier_registrations; h jsonb;
BEGIN
  SELECT * INTO r FROM proc_supplier_registrations WHERE id='DG-RS1';
  IF r.iban <> 'SA4420000001234567891234' OR r.account_holder <> 'مؤسسة الاختبار التجارية'
     OR r.bank_name <> 'الأهلي' OR r.account_number <> '1234567891234' THEN
    RAISE EXCEPTION 'RS1 فشل: البيانات البنكية المصحَّحة لم تُحفَظ (%, %, %, %)',
      r.iban, r.account_holder, r.bank_name, r.account_number;
  END IF;
  IF r.local_content_has IS NOT TRUE OR r.local_content_cert_no <> 'LC-555'
     OR r.local_content_percentage <> 42.5 OR r.local_content_expiry <> '2027-12-31' THEN
    RAISE EXCEPTION 'RS1 فشل: بيانات المحتوى المحلي لم تُحفَظ';
  END IF;
  IF (r.metrics->>'duration_min') <> '4' THEN
    RAISE EXCEPTION 'RS1 فشل: مقاييس الجلسة الجديدة لم تُحفَظ';
  END IF;
  RAISE NOTICE 'RS1 ✅ الحقول العشرة (البنك · الآيبان · المحتوى المحلي · المقاييس) تُحفَظ';

  IF r.link_supplier_id IS DISTINCT FROM 'SUP-77' THEN
    RAISE EXCEPTION 'RS2 فشل: رابط الدعوة مُحي بقيمة فارغة من العميل (%)', r.link_supplier_id;
  END IF;
  RAISE NOTICE 'RS2 ✅ رابط الدعوة بالبطاقة القائمة لا يُمحى بفراغ';

  IF r.status <> 'pending' OR r.revision_token IS NOT NULL OR r.review_notes IS NOT NULL
     OR r.resubmitted_at IS NULL THEN
    RAISE EXCEPTION 'RS3 فشل: أعمدة التحكم لم تُفرَض (status=%, token=%)', r.status, r.revision_token;
  END IF;
  RAISE NOTICE 'RS3 ✅ الحالة pending · الرمز يُستهلَك · ملاحظات المراجعة تُنقَل للأرشيف';

  h := r.resubmission_history;
  IF jsonb_array_length(h) <> 1
     OR (h->0->'data'->>'iban') <> 'SA0380000000608010167519'
     OR (h->0->>'review_notes') NOT LIKE '%صحّح الآيبان%'
     OR (h->0->'data') ? 'revision_token' THEN
    RAISE EXCEPTION 'RS4 فشل: صورة ما قبل التعديل غير صحيحة: %', h;
  END IF;
  RAISE NOTICE 'RS4 ✅ صورة الطلب قبل التعديل + ملاحظات المراجِع محفوظة (بلا الرمز)';
END $rs14$;

-- ════════════════════════════════════════════════════════════════════════════
--  RS5 — رمز خاطئ يُرفَض · RS6 — طلب ليس «يحتاج تعديل» يُرفَض (لا إعادة استعمال للرمز)
-- ════════════════════════════════════════════════════════════════════════════
SELECT rs_seed('DG-RS5');
DO $rs56$
DECLARE ok boolean;
BEGIN
  ok := false;
  BEGIN
    PERFORM resubmit_registration('DG-RS5','tok-WRONG-0000','{"iban":"SA1"}'::jsonb);
  EXCEPTION WHEN raise_exception THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'RS5 فشل: رمز خاطئ قُبِل'; END IF;
  IF (SELECT iban FROM proc_supplier_registrations WHERE id='DG-RS5') <> 'SA0380000000608010167519' THEN
    RAISE EXCEPTION 'RS5 فشل: الرمز الخاطئ غيّر بيانات';
  END IF;
  RAISE NOTICE 'RS5 ✅ رمز خاطئ يُرفَض ولا يغيّر شيئاً';

  ok := false;
  BEGIN
    PERFORM resubmit_registration('DG-RS1','tok-12345678','{"iban":"SA9"}'::jsonb);
  EXCEPTION WHEN raise_exception THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'RS6 فشل: رمز مُستهلَك أُعيد استعماله'; END IF;
  RAISE NOTICE 'RS6 ✅ الرمز لمرّة واحدة — طلب أُعيد تقديمه لا يُعدَّل بالرابط القديم';
END $rs56$;

-- ════════════════════════════════════════════════════════════════════════════
--  RS7 — العميل لا يفرض الحالة ولا السجلّ ولا المراجِع
-- ════════════════════════════════════════════════════════════════════════════
SELECT rs_seed('DG-RS7');
SET ROLE anon;
SELECT resubmit_registration('DG-RS7','tok-12345678', '{
  "status":"approved","reviewed_by":"attacker","resubmission_history":[],
  "revision_token":"keep-me-alive","id":"DG-OTHER"}'::jsonb);
RESET ROLE;
DO $rs7$
DECLARE r proc_supplier_registrations;
BEGIN
  SELECT * INTO r FROM proc_supplier_registrations WHERE id='DG-RS7';
  IF r.status <> 'pending' OR r.reviewed_by IS NOT NULL OR r.revision_token IS NOT NULL
     OR jsonb_array_length(r.resubmission_history) <> 1 THEN
    RAISE EXCEPTION 'RS7 فشل: العميل فرض أعمدة التحكم (status=%, by=%)', r.status, r.reviewed_by;
  END IF;
  IF EXISTS (SELECT 1 FROM proc_supplier_registrations WHERE id='DG-OTHER') THEN
    RAISE EXCEPTION 'RS7 فشل: العميل غيّر المعرّف';
  END IF;
  RAISE NOTICE 'RS7 ✅ الحالة/المراجِع/الرمز/السجلّ/المعرّف لا يفرضها العميل';
END $rs7$;

-- ════════════════════════════════════════════════════════════════════════════
--  RS8 — السجلّ مسقوف بعشر جولات (الأحدث يبقى)
-- ════════════════════════════════════════════════════════════════════════════
DO $rs8$
DECLARE i int; h jsonb;
BEGIN
  PERFORM rs_seed('DG-RS8');
  FOR i IN 1..12 LOOP
    UPDATE proc_supplier_registrations
       SET status='needs_revision', revision_token='tok-12345678', legal_name_ar='جولة '||i
     WHERE id='DG-RS8';
    PERFORM resubmit_registration('DG-RS8','tok-12345678','{}'::jsonb);
  END LOOP;
  SELECT resubmission_history INTO h FROM proc_supplier_registrations WHERE id='DG-RS8';
  IF jsonb_array_length(h) <> 10 OR (h->9->'data'->>'legal_name_ar') <> 'جولة 12'
     OR (h->0->'data'->>'legal_name_ar') <> 'جولة 3' THEN
    RAISE EXCEPTION 'RS8 فشل: السقف/الترتيب خطأ (n=%, أوّل=%, آخر=%)', jsonb_array_length(h),
      h->0->'data'->>'legal_name_ar', h->9->'data'->>'legal_name_ar';
  END IF;
  RAISE NOTICE 'RS8 ✅ السجلّ مسقوف بعشر جولات والأحدث أخيراً';
END $rs8$;

-- ════════════════════════════════════════════════════════════════════════════
--  RS9 — الصلاحيات: anon وauthenticated ينفّذان، PUBLIC لا
-- ════════════════════════════════════════════════════════════════════════════
DO $rs9$
BEGIN
  IF NOT has_function_privilege('anon','resubmit_registration(text,text,jsonb)','EXECUTE')
     OR NOT has_function_privilege('authenticated','resubmit_registration(text,text,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'RS9 فشل: anon/authenticated فقدا التنفيذ — صفحة المورّد ستنكسر';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.routine_privileges
              WHERE routine_name='resubmit_registration' AND grantee='PUBLIC') THEN
    RAISE EXCEPTION 'RS9 فشل: PUBLIC ما زال ينفّذ';
  END IF;
  RAISE NOTICE 'RS9 ✅ التنفيذ لـanon/authenticated فقط (الحماية داخل الدالّة بالرمز)';
END $rs9$;

DROP FUNCTION rs_seed(text);
