-- ============================================================================
--  PE0–PE15 — صلاحيات مؤثِّرة فعلاً (db/system2-permissions-effective.sql)
-- ----------------------------------------------------------------------------
--  بدور `authenticated` فعليّ وهويّة منتحَلة. **PE0 شرط لازم**: يُثبت العطل كما
--  أبلغ عنه المالك (كل الصلاحيات مسحوبة وبلا قطاع ⇒ يقرأ كل شيء) قبل الهجرة.
-- ============================================================================
\set ON_ERROR_STOP on
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);

CREATE OR REPLACE FUNCTION pg_temp.as_user(u text) RETURNS void LANGUAGE sql AS
$$ SELECT set_config('request.jwt.claims', json_build_object('email',u||'@aldeyabi.com','role','authenticated')::text, true) $$;
-- يُشغّل استعلام عدٍّ بدور المستخدم
CREATE OR REPLACE FUNCTION pg_temp.cnt(u text, q text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint; BEGIN
  PERFORM pg_temp.as_user(u); SET LOCAL ROLE authenticated;
  EXECUTE q INTO n; RESET ROLE; RETURN n; END $$;
-- يُشغّل كتابةً: عدد الصفوف، أو -1 إن رُفِضت
CREATE OR REPLACE FUNCTION pg_temp.wr(u text, q text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint; BEGIN
  PERFORM pg_temp.as_user(u);
  BEGIN SET LOCAL ROLE authenticated; EXECUTE q; GET DIAGNOSTICS n = ROW_COUNT; RESET ROLE;
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN RESET ROLE; RETURN -1; END;
  RETURN n; END $$;
CREATE OR REPLACE FUNCTION pg_temp.ok(c boolean, m text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF c IS NOT TRUE THEN RAISE EXCEPTION 'PE إخفاق: %', m; END IF; RAISE NOTICE '  ✓ %', m; END $$;
CREATE OR REPLACE FUNCTION pg_temp.setp(u text, p jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  UPDATE proc_users SET permissions = permissions || p WHERE username=u; END $$;

DO $seed$
BEGIN
  DELETE FROM proc_users WHERE username LIKE 'pe\_%';
  INSERT INTO proc_users (username,display_name,role,active,email,scope_sectors,permissions,pr_profile_key,department_id,pr_department_ids) VALUES
   ('pe_closed','كل صلاحياته مسحوبة','user',true,'pe_closed@aldeyabi.com',NULL,
     '{"can_enter_prices":false,"can_manage_items":false,"can_manage_suppliers":false,"can_review_registrations":false,"can_create_po":false,"can_edit_po":false,"can_view_audit":false,"can_import":false,"can_view_catalog":false,"can_use_pricing":false}','requester',NULL,'{}'),
   ('pe_office','مكتب قديم','user',true,'pe_office@aldeyabi.com',NULL,'{}','procurement_officer',NULL,'{}'),
   ('pe_off','موقوف','user',false,'pe_off@aldeyabi.com',NULL,'{}','requester',NULL,'{}'),
   ('pe_field','ميدانيّ','user',true,'pe_field@aldeyabi.com','["الصيانة والتشغيل"]',
     '{"can_create_pr":true,"can_receive_po":true,"can_view_amounts":true,"can_edit_po":true,"can_use_ai":true}','requester',NULL,'{}'),
   ('pe_adm','أدمن','admin',true,'pe_adm@aldeyabi.com',NULL,'{}','module_admin',NULL,'{}');
  DELETE FROM proc_purchase_orders WHERE po_number LIKE 'PE-%';
  INSERT INTO proc_purchase_orders (po_number,sector,supplier,subtotal,total,status,items) VALUES
   ('PE-OPS','الصيانة والتشغيل','مورد',100,115,'قيد التوريد','[{"desc":"بند","qty":5,"price":20}]'),
   ('PE-LOG','النقليات','مورد',200,230,'قيد التوريد','[{"desc":"بند","qty":5,"price":40}]'),
   ('PE-REV','النقليات','مورد',300,345,'قيد المراجعة','[{"desc":"بند","qty":5,"price":60}]');
  DELETE FROM proc_history WHERE code='PE-1'; DELETE FROM proc_items WHERE code='PE-1'; DELETE FROM proc_suppliers WHERE name='PE مورد';
  INSERT INTO proc_items (code,name,category,unit) VALUES ('PE-1','صنف','فئة','حبة');
  INSERT INTO proc_history (num,code,supplier,price,date,reference) VALUES (990101,'PE-1','مورد',5,'2026-12-01','PE');
  INSERT INTO proc_suppliers (id,name) VALUES ('PE-S1','PE مورد');
END $seed$;

DO $pe0$ BEGIN
  PERFORM pg_temp.ok(
    pg_temp.cnt('pe_closed','SELECT count(*) FROM proc_purchase_orders WHERE po_number LIKE ''PE-%''') = 3
    AND pg_temp.cnt('pe_closed','SELECT count(*) FROM proc_suppliers WHERE name=''PE مورد''') = 1
    AND pg_temp.cnt('pe_closed','SELECT count(*) FROM proc_history WHERE code=''PE-1''') = 1,
    'PE0 [شرط لازم] قبل الهجرة: كل صلاحياته مسحوبة وبلا قطاع ⇒ يقرأ الأوامر والموردين والأسعار كلّها');
END $pe0$;

\i db/system2-permissions-effective.sql
\i db/system2-permissions-effective.sql

SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
-- مستخدم جديد بعد الهجرة لم يُحدَّد له نطاق (السيناريو الذي فتح كل شيء)
INSERT INTO proc_users (username,display_name,role,active,email,permissions,pr_profile_key) VALUES
 ('pe_new','جديد بلا نطاق','user',true,'pe_new@aldeyabi.com','{"can_view_po":true,"can_view_pr":true,"can_view_amounts":true}','requester');
INSERT INTO proc_users (username,display_name,role,active,email,scope_sectors,permissions,pr_profile_key) VALUES
 ('pe_log','مدير النقليات','user',true,'pe_log@aldeyabi.com','["النقليات"]',
  '{"can_view_po":true,"can_view_pr":true,"can_view_sector_pr":true,"can_view_amounts":true,"can_receive_po":true,"can_create_pr":true}','requester');

DO $pe$
DECLARE q_po text := 'SELECT count(*) FROM proc_purchase_orders WHERE po_number LIKE ''PE-%''';
        q_vis text := 'SELECT count(*) FROM proc_po_visible WHERE po_number LIKE ''PE-%''';
        q_sup text := 'SELECT count(*) FROM proc_suppliers WHERE name=''PE مورد''';
        q_it text := 'SELECT count(*) FROM proc_items WHERE code=''PE-1''';
        q_hi text := 'SELECT count(*) FROM proc_history WHERE code=''PE-1''';
        v jsonb; u proc_users%ROWTYPE;
BEGIN
  -- ── الردم: لا يتغيّر على أحد شيء ──
  SELECT * INTO u FROM proc_users WHERE username='pe_office';
  PERFORM pg_temp.ok(u.scope_all AND pg_temp.cnt('pe_office',q_po)=3 AND pg_temp.cnt('pe_office',q_sup)=1
    AND pg_temp.cnt('pe_office',q_it)=1 AND pg_temp.cnt('pe_office',q_hi)=1
    AND pg_temp.cnt('pe_office','SELECT count(*) FROM proc_settings')>=0
    AND pg_temp.wr('pe_office','UPDATE proc_items SET unit=''حبة'' WHERE code=''PE-1''')=1
    AND pg_temp.wr('pe_office','UPDATE proc_purchase_orders SET notes=''x'' WHERE po_number=''PE-OPS''')=1,
    'PE1 موظّف المكتب القائم: نطاقه صار «كل القطاعات» صراحةً وقراءته وكتابته كما كانت');
  SELECT * INTO u FROM proc_users WHERE username='pe_off';
  PERFORM pg_temp.ok(NOT u.scope_all, 'PE2 الحساب الموقوف لا يُمنَح نطاقاً');
  SELECT * INTO u FROM proc_users WHERE username='pe_field';
  PERFORM pg_temp.ok((u.permissions->>'can_edit_po')='false' AND (u.permissions->>'can_use_ai')='false' AND (u.permissions->>'can_view_po')='true'
    AND pg_temp.cnt('pe_field',q_po)=1 AND pg_temp.cnt('pe_field',q_sup)=0 AND pg_temp.cnt('pe_field',q_hi)=0,
    'PE3 صاحب القطاع القائم: قطاعه وحده، ومفتاح مكتبيّ كان بلا أثر لا ينفتح له');

  -- ── البلاغ نفسه ──
  PERFORM pg_temp.setp('pe_closed','{"can_view_suppliers":false,"can_view_po":false,"can_export":false}');
  PERFORM pg_temp.ok(pg_temp.cnt('pe_closed',q_sup)=0 AND pg_temp.cnt('pe_closed',q_po)=0 AND pg_temp.cnt('pe_closed',q_it)=0 AND pg_temp.cnt('pe_closed',q_hi)=0
    AND pg_temp.cnt('pe_closed','SELECT count(*) FROM proc_audit_log')=0
    AND pg_temp.wr('pe_closed','UPDATE proc_items SET unit=''س'' WHERE code=''PE-1''')=0
    AND pg_temp.wr('pe_closed','INSERT INTO proc_suppliers(id,name) VALUES (''PE-S2'',''PE متسلّل'')')=-1,
    'PE4 الصلاحية المسحوبة تمنع فعلاً: لا موردين ولا أصناف ولا أسعار ولا سجلّ ولا كتابة');
  PERFORM pg_temp.ok(pg_temp.cnt('pe_new',q_po)=0 AND pg_temp.cnt('pe_new',q_vis)=0,
    'PE5 حساب بلا نطاق محدَّد لا يرى أمراً واحداً (كان يرى الكل)');
  PERFORM pg_temp.ok(pg_temp.cnt('pe_log',q_po)=2 AND pg_temp.cnt('pe_log',q_vis)=2
    AND pg_temp.cnt('pe_log','SELECT count(*) FROM proc_po_visible WHERE sector<>''النقليات''')=0
    AND pg_temp.cnt('pe_log',q_sup)=0 AND pg_temp.cnt('pe_log',q_hi)=0 AND pg_temp.cnt('pe_log',q_it)=0
    AND pg_temp.cnt('pe_log','SELECT count(*) FROM proc_users')=1,
    'PE6 مدير النقليات: أوامر النقليات وحدها ولا شيء غيرها');

  -- ── المنح والسحب مفتاحاً مفتاحاً ──
  PERFORM pg_temp.setp('pe_log','{"can_view_suppliers":true,"can_view_catalog":true}');
  PERFORM pg_temp.ok(pg_temp.cnt('pe_log',q_sup)=1 AND pg_temp.cnt('pe_log',q_it)=1 AND pg_temp.cnt('pe_log',q_hi)=1
    AND pg_temp.wr('pe_log','UPDATE proc_items SET unit=''س'' WHERE code=''PE-1''')=0
    AND pg_temp.wr('pe_log','UPDATE proc_suppliers SET phone=''1'' WHERE name=''PE مورد''')=0, 'PE7 منح العرض يفتح القراءة وحدها');
  PERFORM pg_temp.setp('pe_log','{"can_view_suppliers":false,"can_view_catalog":false}');
  PERFORM pg_temp.ok(pg_temp.cnt('pe_log',q_sup)=0 AND pg_temp.cnt('pe_log',q_it)=0, 'PE8 وسحبه يُغلقها فوراً');
  PERFORM pg_temp.setp('pe_log','{"can_edit_po":true}');
  PERFORM pg_temp.ok(pg_temp.wr('pe_log','UPDATE proc_purchase_orders SET notes=''y'' WHERE po_number=''PE-LOG''')=1
    AND pg_temp.wr('pe_log','UPDATE proc_purchase_orders SET notes=''y'' WHERE po_number=''PE-OPS''')=0
    AND pg_temp.wr('pe_log','UPDATE proc_purchase_orders SET sector=''الصيانة والتشغيل'' WHERE po_number=''PE-LOG''')=-1,
    'PE9 تعديل الأوامر مُنِح لصاحب قطاع: يعمل داخل قطاعه ولا يتجاوزه');
  PERFORM pg_temp.ok(pg_temp.wr('pe_log','UPDATE proc_purchase_orders SET status=''اعتماد مدير الشراء'' WHERE po_number=''PE-REV''')=-1,
    'PE10 من يعدّل ولا يعتمد لا يُخرِج الأمر من المراجعة');
  PERFORM pg_temp.setp('pe_log','{"can_edit_po":false,"can_approve_po":true}');
  PERFORM pg_temp.ok(pg_temp.wr('pe_log','UPDATE proc_purchase_orders SET supplier=''غيره'' WHERE po_number=''PE-REV''')=-1
    AND pg_temp.wr('pe_log','UPDATE proc_purchase_orders SET status=''اعتماد مدير الشراء'' WHERE po_number=''PE-REV''')=1,
    'PE11 ومن يعتمد ولا يعدّل يغيّر الحالة وحدها');

  -- ── المبالغ محجوبة على الخادم لا في العرض وحده ──
  PERFORM pg_temp.setp('pe_log','{"can_approve_po":false,"can_view_amounts":false}');
  PERFORM pg_temp.ok(pg_temp.cnt('pe_log',q_po)=0 AND pg_temp.cnt('pe_log',q_vis)=2
    AND pg_temp.cnt('pe_log','SELECT count(*) FROM proc_po_visible WHERE total IS NOT NULL OR items::text LIKE ''%price%''')=0,
    'PE12 من لا يرى المبالغ يقرأ الأوامر بلا أسعار، والجدول الأساس مغلق عنه');

  -- ── صلاحية الاستلام الممنوحة تعمل فعلاً (كان الخادم يرفضها للجميع) ──
  PERFORM pg_temp.as_user('pe_log'); SET LOCAL ROLE authenticated;
  v := po_record_receipt('PE-LOG','[{"idx":0,"qty":2}]'::jsonb,NULL); RESET ROLE;
  PERFORM pg_temp.ok((v->>'ok')::boolean AND (v->>'received')::numeric=2, 'PE13 صلاحية «تسجيل الاستلام» الممنوحة يقبلها الخادم');
  PERFORM pg_temp.setp('pe_log','{"can_receive_po":false}');
  PERFORM pg_temp.ok(pg_temp.wr('pe_log','SELECT po_record_receipt(''PE-LOG'',''[{"idx":0,"qty":1}]''::jsonb,NULL)')=-1,
    'PE13ب والمسحوبة يرفضها');

  -- ── لا منح ذاتيّ ولا كتابة من باب خلفيّ ──
  PERFORM pg_temp.ok(pg_temp.wr('pe_log','UPDATE proc_users SET scope_all=true WHERE username=''pe_log''')=-1
    AND pg_temp.wr('pe_log','UPDATE proc_users SET permissions=''{"can_edit_po":true}'' WHERE username=''pe_log''')=-1
    AND pg_temp.wr('pe_log','UPDATE proc_items_lookup SET name=''س'' WHERE code=''PE-1''')=-1
    AND pg_temp.wr('pe_log','DELETE FROM proc_po_visible WHERE po_number=''PE-LOG''')=-1,
    'PE14 لا يوسّع أحد نطاقه بنفسه، وعرضا القراءة لا يُكتَب عبرهما');
  PERFORM pg_temp.ok(pg_temp.cnt('pe_adm',q_po)=3 AND pg_temp.cnt('pe_adm',q_sup)=1 AND pg_temp.cnt('pe_adm',q_hi)=1, 'PE15 الأدمن يرى الكل');
END $pe$;

-- ── طلبات الشراء: «كل الطلبات» لصاحب القطاع = قطاعه ──
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
INSERT INTO proc_purchase_requests (id,title,status,requester,sector) VALUES
 ('PE-R1','صيانة','in_review','someone','الصيانة والتشغيل'),('PE-R2','نقليات','in_review','someone','النقليات')
ON CONFLICT (id) DO NOTHING;
DO $pr$
DECLARE q text := 'SELECT count(*) FROM proc_purchase_requests WHERE id LIKE ''PE-R%''';
BEGIN
  PERFORM pg_temp.ok(pg_temp.cnt('pe_log',q)=1 AND pg_temp.cnt('pe_office',q)=2 AND pg_temp.cnt('pe_field',q)=0,
    'PE16 طلبات قطاعه لمن مُنِحها · الكل للمكتب · طلباته وحدها لغيرهما');
  PERFORM pg_temp.setp('pe_log','{"can_manage_rfq":true}');
  PERFORM pg_temp.ok(pg_temp.cnt('pe_log',q)=1, 'PE17 «كل الطلبات» لا تتجاوز قطاع صاحبها');
  PERFORM pg_temp.setp('pe_log','{"can_view_pr":false}');
  PERFORM pg_temp.ok(pg_temp.cnt('pe_log',q)=0, 'PE18 وسحب شاشة الطلبات يُغلقها على الخادم');
END $pr$;

-- لا سياسة متساهلة بلا شرط ناجية على الجداول المحكومة، ولا تنفيذ لـanon
DO $z$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_policies WHERE schemaname='public' AND permissive='PERMISSIVE'
    AND tablename IN ('proc_items','proc_history','proc_suppliers','proc_purchase_orders') AND (qual='true' OR with_check='true');
  PERFORM pg_temp.ok(n=0, 'PE19 لا سياسة مفتوحة ناجية');
  PERFORM pg_temp.ok(NOT has_function_privilege('anon','proc_has_any(text[])','EXECUTE')
    AND NOT has_table_privilege('anon','proc_po_visible','SELECT'), 'PE20 الزائر بلا وصول');
END $z$;
DELETE FROM proc_purchase_requests WHERE id LIKE 'PE-R%';
