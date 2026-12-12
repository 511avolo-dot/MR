-- ════════════════════════════════════════════════════════════════════════════
--  CR1–CR7 — تنبيه السجل التجاري المسجّل مسبقاً (db/system1-registration-cr-status.sql)
--  بدور anon فعليّ (صفحة التسجيل بلا حساب). ⚠️ الأهمّ: أضيق إفصاح — ثلاث قيم لا غير.
-- ════════════════════════════════════════════════════════════════════════════
\set ON_ERROR_STOP on

-- CR0 [شرط لازم] anon لا يقرأ جدول التسجيلات مباشرةً — وإلّا لما احتجنا الدالّة
DO $cr0$
DECLARE n int;
BEGIN
  SET LOCAL ROLE anon;
  BEGIN
    SELECT count(*) INTO n FROM proc_supplier_registrations;
  EXCEPTION WHEN insufficient_privilege THEN n := 0;
  END;
  IF n <> 0 THEN RAISE EXCEPTION 'CR0: anon يقرأ جدول التسجيلات (% صفّاً) — الشرط اللازم غير متحقّق', n; END IF;
  RAISE NOTICE 'CR0 ✓ anon محجوب عن الجدول';
END $cr0$;

\i db/system1-registration-cr-status.sql

SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DELETE FROM proc_supplier_registrations WHERE id LIKE 'DG-CR%';
INSERT INTO proc_supplier_registrations (id, legal_name_ar, commercial_reg, status, doc_paths)
VALUES ('DG-CR1', 'معتمدة', '1010 555 001', 'approved', '{}'),
       ('DG-CR2', 'معلّقة', '1010555002', 'pending', '{}'),
       ('DG-CR3', 'بانتظار تعديل', '1010555003', 'needs_revision', '{}'),
       ('DG-CR4', 'مرفوضة', '1010555004', 'rejected', '{}'),
       ('DG-CR5', 'مرفوضة ثمّ معتمدة', '1010555005', 'rejected', '{}'),
       ('DG-CR6', 'مرفوضة ثمّ معتمدة', '1010555005', 'approved', '{}'),
       ('DG-CR7', 'سجلّ قصير مخزَّن', '12345', 'approved', '{}');   -- يجعل CR6 غير فراغيّ: القصير موجود فعلاً

DO $cr$
DECLARE r text; t text;
BEGIN
  SET LOCAL ROLE anon;
  r := reg_cr_status('1010555001');
  IF r <> 'registered' THEN RAISE EXCEPTION 'CR1: المعتمدة ⇒ registered، جاء %', r; END IF;
  IF reg_cr_status('1010555002') <> 'in_review' OR reg_cr_status('1010555003') <> 'in_review' THEN
    RAISE EXCEPTION 'CR2: المعلّقة وبانتظار التعديل ⇒ in_review'; END IF;
  IF reg_cr_status('1010555004') <> 'none' THEN RAISE EXCEPTION 'CR3: الرفض لا يُكشَف — يُعاد none'; END IF;
  IF reg_cr_status('1010555005') <> 'registered' THEN RAISE EXCEPTION 'CR4: المعتمد يغلب الرفض السابق'; END IF;
  IF reg_cr_status(' 1010-555-001 ') <> 'registered' THEN RAISE EXCEPTION 'CR5: التطبيع (مسافات/شرطات على الجانبين)'; END IF;
  IF reg_cr_status('12345') <> 'none' OR reg_cr_status('1010') <> 'none' OR reg_cr_status('') <> 'none' OR reg_cr_status(NULL) <> 'none' THEN
    RAISE EXCEPTION 'CR6: أقلّ من 7 أرقام ⇒ لا بحث'; END IF;
  -- CR7 أضيق إفصاح: القيمة واحدةٌ من ثلاث، لا معرّف ولا اسم
  FOREACH t IN ARRAY ARRAY['1010555001','1010555002','1010555004','9999999999'] LOOP
    r := reg_cr_status(t);
    IF r NOT IN ('none','in_review','registered') THEN RAISE EXCEPTION 'CR7: قيمة خارج الثلاث: %', r; END IF;
  END LOOP;
  RAISE NOTICE 'CR1–CR7 ✓';
END $cr$;

DO $cr8$
BEGIN
  IF has_function_privilege('public', 'reg_cr_status(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'CR8: PUBLIC يملك التنفيذ — يجب أن يكون صريحاً لـanon/authenticated فقط'; END IF;
  IF NOT has_function_privilege('anon', 'reg_cr_status(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'CR8: anon لا ينفّذ — الصفحة لن تعرف'; END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE proname = 'reg_cr_status') IS NOT TRUE
     OR NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'reg_cr_status' AND 'search_path=public' = ANY(proconfig)) THEN
    RAISE EXCEPTION 'CR8: يجب أن تكون DEFINER بـsearch_path ثابت'; END IF;
  RAISE NOTICE 'CR8 ✓';
END $cr8$;
