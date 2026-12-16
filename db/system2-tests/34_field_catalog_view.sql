-- ============================================================================
--  FC0–FC7 — تصفّح الكتالوج والسجل السعري للموظف الميدانيّ قراءةً فقط
--  (db/system2-field-catalog-view.sql) — تُشغَّل الهجرة من داخل هذا الملف.
-- ----------------------------------------------------------------------------
--  ⚠️ الدور فعليّ (`SET LOCAL ROLE authenticated`) لا فحص نصّ سياسة.
--  و**FC0 شرط لازم**: يُعيد بناء سياسة الإنتاج القائمة ويُثبت أنّ مُنطَّقاً يرى
--  المبالغ يقرأ الكتالوج اليوم **بلا** مفتاح الكتالوج — فبدون الهجرة يصير FC2
--  تأكيداً فراغيّاً على قاعدة لا ثغرة فيها (درس PA0/WC/IL0).
-- ============================================================================
\set ON_ERROR_STOP on

SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);

-- ── إعادة بناء حالة الإنتاج كما هي قبل الهجرة (سياسة staff-scope الأصلية) ──
DROP POLICY IF EXISTS cat_select ON proc_items;
CREATE POLICY cat_select ON proc_items FOR SELECT TO authenticated
  USING (NOT proc_is_scoped() OR proc_can_view_amounts());
DROP POLICY IF EXISTS cat_select ON proc_history;
CREATE POLICY cat_select ON proc_history FOR SELECT TO authenticated
  USING (NOT proc_is_scoped() OR proc_can_view_amounts());

DO $fc$
DECLARE v_n int;
BEGIN
  DELETE FROM proc_users WHERE username LIKE 'fc\_%';
  INSERT INTO proc_users (username, display_name, role, active, email, scope_sectors, permissions) VALUES
    ('fc_office','مكتب','user',  true,'fc_office@aldeyabi.com', NULL, '{}'::jsonb),
    ('fc_both',  'ميدانيّ بالمفتاحين','user', true,'fc_both@aldeyabi.com','["الصيانة والتشغيل"]'::jsonb,
                 '{"can_view_amounts":true,"can_view_catalog":true}'::jsonb),
    ('fc_amt',   'ميدانيّ بالمبالغ فقط','user', true,'fc_amt@aldeyabi.com','["الصيانة والتشغيل"]'::jsonb,
                 '{"can_view_amounts":true}'::jsonb),
    ('fc_cat',   'ميدانيّ بالكتالوج فقط','user', true,'fc_cat@aldeyabi.com','["الصيانة والتشغيل"]'::jsonb,
                 '{"can_view_amounts":false,"can_view_catalog":true}'::jsonb),
    ('fc_adm',   'أدمن مُنطَّق','admin', true,'fc_adm@aldeyabi.com','["الصيانة والتشغيل"]'::jsonb, '{}'::jsonb);

  DELETE FROM proc_history WHERE code LIKE 'FC-%';
  DELETE FROM proc_items   WHERE code LIKE 'FC-%';
  INSERT INTO proc_items (code,name,category,unit) VALUES
    ('FC-1','صابون اختبار الكتالوج','تنظيف','حبة'),
    ('FC-2','منظف اختبار الكتالوج','تنظيف','حبة');
  INSERT INTO proc_history (num,code,supplier,price,date,reference) VALUES
    (990001,'FC-1','مورد اختبار',12.5,'2026-12-01','FC-REF'),
    (990002,'FC-2','مورد اختبار',30,  '2026-12-02','FC-REF');

  -- ── FC0 [شرط لازم] الحالة القائمة: مفتاح المبالغ وحده يفتح الكتالوج ──
  PERFORM set_config('request.jwt.claims', json_build_object('email','fc_amt@aldeyabi.com')::text, true);
  SET LOCAL ROLE authenticated;
  IF NOT proc_can_view_amounts() THEN
    RESET ROLE;
    RAISE EXCEPTION 'FC0: الشرط اللازم غير متحقّق — fc_amt لا يرى المبالغ فلا يُختبر شيء';
  END IF;
  SELECT count(*) INTO v_n FROM proc_items WHERE code LIKE 'FC-%';
  RESET ROLE;
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'FC0: الشرط اللازم غير متحقّق — المبالغ وحدها تقرأ % بدل 2 قبل الهجرة', v_n;
  END IF;
  RAISE NOTICE '  ✓ FC0 [شرط لازم] قبل الهجرة: مفتاح المبالغ وحده يفتح الكتالوج (الثغرة قائمة)';
END $fc$;

\i db/system2-field-catalog-view.sql
-- idempotent
\i db/system2-field-catalog-view.sql

SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);

DO $fc2$
DECLARE v_i int; v_h int; v_rows int; v_blocked boolean;
BEGIN
  -- ── FC1 صفر انحدار: موظّف المكتب يقرأ كما كان ──
  PERFORM set_config('request.jwt.claims', json_build_object('email','fc_office@aldeyabi.com')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_i FROM proc_items   WHERE code LIKE 'FC-%';
  SELECT count(*) INTO v_h FROM proc_history WHERE code LIKE 'FC-%';
  RESET ROLE;
  IF v_i <> 2 OR v_h <> 2 THEN RAISE EXCEPTION 'FC1: انحدار — المكتب قرأ %/% بدل 2/2', v_i, v_h; END IF;
  RAISE NOTICE '  ✓ FC1 صفر انحدار لموظّف المكتب (أصناف وأسعار)';

  -- ── FC2 المبالغ بلا مفتاح الكتالوج = محجوب ──
  PERFORM set_config('request.jwt.claims', json_build_object('email','fc_amt@aldeyabi.com')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_i FROM proc_items   WHERE code LIKE 'FC-%';
  SELECT count(*) INTO v_h FROM proc_history WHERE code LIKE 'FC-%';
  RESET ROLE;
  IF v_i <> 0 OR v_h <> 0 THEN RAISE EXCEPTION 'FC2: المبالغ وحدها ما زالت تقرأ %/%', v_i, v_h; END IF;
  RAISE NOTICE '  ✓ FC2 مفتاح المبالغ وحده لا يفتح الكتالوج — المنح صريح';

  -- ── FC3 المفتاحان معاً: يقرأ الأصناف والسجل السعري ──
  PERFORM set_config('request.jwt.claims', json_build_object('email','fc_both@aldeyabi.com')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_i FROM proc_items   WHERE code LIKE 'FC-%';
  SELECT count(*) INTO v_h FROM proc_history WHERE code LIKE 'FC-%';
  RESET ROLE;
  IF v_i <> 2 OR v_h <> 2 THEN RAISE EXCEPTION 'FC3: المفتاحان قرأا %/% بدل 2/2', v_i, v_h; END IF;
  RAISE NOTICE '  ✓ FC3 المفتاحان معاً: الأصناف والسجل السعري ظاهران';

  -- ── FC4 مفتاح الكتالوج بلا المبالغ = محجوب (الأسعار لا تتسرّب) ──
  PERFORM set_config('request.jwt.claims', json_build_object('email','fc_cat@aldeyabi.com')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_i FROM proc_items   WHERE code LIKE 'FC-%';
  SELECT count(*) INTO v_h FROM proc_history WHERE code LIKE 'FC-%';
  RESET ROLE;
  IF v_i <> 0 OR v_h <> 0 THEN RAISE EXCEPTION 'FC4: الكتالوج بلا مبالغ قرأ %/%', v_i, v_h; END IF;
  RAISE NOTICE '  ✓ FC4 مفتاح الكتالوج بلا صلاحية المبالغ لا يكشف الأسعار';

  -- ── FC5 قراءة فقط: صاحب المفتاحين لا يُدرِج ولا يعدّل ولا يحذف ──
  PERFORM set_config('request.jwt.claims', json_build_object('email','fc_both@aldeyabi.com')::text, true);
  SET LOCAL ROLE authenticated;
  v_blocked := false;
  BEGIN
    INSERT INTO proc_items (code,name,category,unit) VALUES ('FC-X','صنف مزوَّر','تنظيف','حبة');
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RESET ROLE; RAISE EXCEPTION 'FC5: أدرج صنفاً'; END IF;
  v_blocked := false;
  BEGIN
    INSERT INTO proc_history (num,code,supplier,price,date,reference) VALUES (990099,'FC-1','x',1,'2026-12-03','x');
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RESET ROLE; RAISE EXCEPTION 'FC5: أدرج سعراً'; END IF;
  UPDATE proc_items SET name='معدَّل' WHERE code='FC-1';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FC5: عدّل % صنفاً', v_rows; END IF;
  UPDATE proc_history SET price=1 WHERE code='FC-1';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FC5: عدّل % سعراً', v_rows; END IF;
  DELETE FROM proc_history WHERE code LIKE 'FC-%';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RESET ROLE; RAISE EXCEPTION 'FC5: حذف % سعراً', v_rows; END IF;
  DELETE FROM proc_items WHERE code LIKE 'FC-%';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RESET ROLE;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'FC5: حذف % صنفاً', v_rows; END IF;
  RAISE NOTICE '  ✓ FC5 قراءة فقط: لا إدراج ولا تعديل ولا حذف للأصناف ولا للأسعار';

  -- ── FC6 الأدمن المُنطَّق: proc_has_perm تمرّر الأدمن ──
  PERFORM set_config('request.jwt.claims', json_build_object('email','fc_adm@aldeyabi.com')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO v_i FROM proc_items WHERE code LIKE 'FC-%';
  RESET ROLE;
  IF v_i <> 2 THEN RAISE EXCEPTION 'FC6: الأدمن المُنطَّق قرأ % بدل 2', v_i; END IF;
  RAISE NOTICE '  ✓ FC6 الأدمن المُنطَّق يقرأ';

  -- ── FC7 الموردون لم يُمَسّوا (الهجرة على جدولين فقط) ──
  IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename='proc_suppliers' AND policyname='cat_select'
               AND qual ILIKE '%can_view_catalog%') THEN
    RAISE EXCEPTION 'FC7: سياسة الموردين تغيّرت';
  END IF;
  RAISE NOTICE '  ✓ FC7 سياسة proc_suppliers كما هي';

  DELETE FROM proc_history WHERE code LIKE 'FC-%';
  DELETE FROM proc_items   WHERE code LIKE 'FC-%';
  DELETE FROM proc_users   WHERE username LIKE 'fc\_%';
END $fc2$;
