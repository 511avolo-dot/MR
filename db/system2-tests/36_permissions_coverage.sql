-- ============================================================================
--  PC0–PC17 — تغطية الصلاحيات والأدوار (db/system2-permissions-coverage.sql)
--  بدور `authenticated` فعليّ. PC0 شرط لازم: يُثبت الثغرات قبل الهجرة.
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
BEGIN IF c IS NOT TRUE THEN RAISE EXCEPTION 'PC إخفاق: %', m; END IF; RAISE NOTICE '  ✓ %', m; END $$;
CREATE OR REPLACE FUNCTION pg_temp.setp(u text, p jsonb) RETURNS void LANGUAGE plpgsql AS $$
BEGIN PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  UPDATE proc_users SET permissions = permissions || p WHERE username=u; END $$;


DO $seed$
BEGIN
  DELETE FROM proc_users WHERE username LIKE 'pc\_%';
  INSERT INTO proc_users (username,display_name,role,active,email,scope_all,scope_sectors,permissions,pr_profile_key) VALUES
   ('pc_adm','أدمن','admin',true,'pc_adm@aldeyabi.com',false,NULL,'{}','module_admin'),
   ('pc_mgr','يدير المستخدمين','user',true,'pc_mgr@aldeyabi.com',true,NULL,'{"can_manage_users":true,"can_view_pr":true}','requester'),
   ('pc_a','صاحب دور','user',true,'pc_a@aldeyabi.com',false,'["النقليات"]','{"can_view_po":true,"can_view_pr":true,"can_create_pr":true,"can_review_registrations":false}','requester'),
   ('pc_b','صاحب دور باستثناء','user',true,'pc_b@aldeyabi.com',false,'["النقليات"]','{"can_view_po":true,"can_view_pr":true,"can_create_pr":false,"can_view_amounts":true}','requester'),
   ('pc_rev','مراجِع','user',true,'pc_rev@aldeyabi.com',true,NULL,'{"can_review_registrations":true}','procurement_manager');
  DELETE FROM proc_pr_templates WHERE name='PC قالب';
  INSERT INTO proc_pr_templates (id,name,owner,sector,items) VALUES ('PC-T1','PC قالب','pc_a','النقليات','[]');
END $seed$;

DO $pc0$ BEGIN
  PERFORM pg_temp.ok(
    pg_temp.wr('pc_mgr','UPDATE proc_users SET role=''admin'' WHERE username=''pc_mgr''') = 1
    AND pg_temp.wr('pc_a','INSERT INTO proc_audit_log(username,action) VALUES (''pc_adm'',''PC مزوّر'')') = 1,
    'PC0 [شرط لازم] قبل الهجرة: من يدير المستخدمين يرقّي نفسه مديراً، وأي حساب يكتب في التدقيق باسم غيره');
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  UPDATE proc_users SET role='user' WHERE username='pc_mgr'; DELETE FROM proc_audit_log WHERE action='PC مزوّر';
END $pc0$;

\i db/system2-permissions-coverage.sql
\i db/system2-permissions-coverage.sql
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);

DO $pc$
DECLARE r jsonb; d text; v_today text := to_char(now() AT TIME ZONE 'Asia/Riyadh','YYYY-MM-DD');
BEGIN
  SELECT permissions INTO r FROM proc_users WHERE username='pc_rev';
  PERFORM pg_temp.ok((r->>'can_print')::boolean AND (r->>'can_view_registrations')::boolean AND (r->>'can_manage_departments')::boolean,
    'PC1 المفاتيح الجديدة تأخذ قيمتها الفعليّة اليوم (لا يفقد أحد شيئاً)');
  SELECT permissions INTO r FROM proc_users WHERE username='pc_a';
  PERFORM pg_temp.ok((r->>'can_print')::boolean AND NOT (r->>'can_view_registrations')::boolean AND NOT (r->>'can_manage_departments')::boolean,
    'PC2 ولا يُمنَح ما لم يكن مفتوحاً');

  PERFORM pg_temp.ok(pg_temp.wr('pc_mgr','UPDATE proc_users SET role=''admin'' WHERE username=''pc_mgr''') = -1
    AND pg_temp.wr('pc_mgr','UPDATE proc_users SET permissions=permissions||''{"can_delete_po":true}'' WHERE username=''pc_a''') = -1
    AND pg_temp.wr('pc_mgr','UPDATE proc_users SET temp_access=''{"can_delete_po":"2099-01-01"}'' WHERE username=''pc_mgr''') = -1,
    'PC3 من يدير المستخدمين لا يرقّي نفسه ولا يكتب صلاحية مباشرة');
  PERFORM pg_temp.ok(pg_temp.wr('pc_adm','UPDATE proc_users SET display_name=''صاحب دور '' WHERE username=''pc_a''') = 1
    AND pg_temp.wr('pc_a','UPDATE proc_users SET last_login=now() WHERE username=''pc_a''') = 1
    AND pg_temp.wr('pc_a','UPDATE proc_users SET display_name=''المدير'' WHERE username=''pc_a''') = -1,
    'PC4 المدير يعدّل، والدخول يُسجَّل، ولا يبدّل أحد اسمه الظاهر في الاعتمادات');
  PERFORM pg_temp.ok(pg_temp.wr('pc_a','INSERT INTO proc_audit_log(username,action) VALUES (''pc_adm'',''x'')') = -1
    AND pg_temp.wr('pc_a','INSERT INTO proc_audit_log(username,action) VALUES (''pc_a'',''x'')') = 1, 'PC5 كلٌّ يكتب في التدقيق باسمه');
  PERFORM pg_temp.ok(NOT has_table_privilege('authenticated','proc_purchase_orders','TRUNCATE')
    AND NOT has_table_privilege('anon','proc_users','TRUNCATE') AND has_table_privilege('authenticated','proc_purchase_orders','SELECT'),
    'PC6 لا TRUNCATE لأحد (يتجاوز كل السياسات)');

  -- القوالب تتبع شاشة الطلبات
  PERFORM pg_temp.ok(pg_temp.cnt('pc_a','SELECT count(*) FROM proc_pr_templates WHERE name=''PC قالب''')=1, 'PC7 صاحب الشاشة يقرأ قالبه');
  PERFORM pg_temp.setp('pc_a','{"can_view_pr":false}');
  PERFORM pg_temp.ok(pg_temp.cnt('pc_a','SELECT count(*) FROM proc_pr_templates WHERE name=''PC قالب''')=0, 'PC8 وسحب الشاشة يغلقه');
  PERFORM pg_temp.setp('pc_a','{"can_view_pr":true}');

  -- التسجيلات: الاطّلاع منفصل عن القرار
  PERFORM pg_temp.setp('pc_a','{"can_view_registrations":true}');
  PERFORM pg_temp.as_user('pc_a');
  PERFORM pg_temp.ok(reg_can_read() AND NOT reg_can_review(), 'PC9 الاطّلاع على التسجيلات لا يمنح القرار فيها');
  PERFORM pg_temp.setp('pc_a','{"can_view_registrations":false}');

  -- الأقسام: مربّعها يحكم لا ملفّ الوظيفة
  PERFORM pg_temp.setp('pc_rev','{"can_manage_departments":false}');
  PERFORM pg_temp.as_user('pc_rev');
  PERFORM pg_temp.ok(NOT pr_has_module_perm('pr_manage_workflows'), 'PC10 سحب «الأقسام» يسري ولو كانت وظيفته مدير مشتريات');

  -- الأدوار
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  UPDATE proc_users SET access_role='pc_role' WHERE username IN ('pc_a','pc_b');
  PERFORM pg_temp.as_user('pc_a');
  BEGIN PERFORM proc_role_save('pc_role','x','','sectors','requester','{}'); RAISE EXCEPTION 'PC إخفاق: PC11'; EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'PC إخفاق%' THEN RAISE; END IF; END;
  PERFORM pg_temp.ok(pg_temp.cnt('pc_a','SELECT count(*) FROM proc_access_roles')=0 AND pg_temp.cnt('pc_mgr','SELECT count(*) FROM proc_access_roles')>=5,
    'PC11 غير المدير لا يعدّل دوراً، ولا يقرأ الأدوار إلا من يدير المستخدمين');
  PERFORM pg_temp.as_user('pc_adm');
  PERFORM proc_role_save('pc_role','دور','','sectors','requester','{"can_view_po":true,"can_view_pr":true,"can_create_pr":true}');
  r := proc_role_save('pc_role','دور','','sectors','requester','{"can_view_po":true,"can_view_pr":true,"can_create_pr":false,"can_receive_po":true}');
  PERFORM pg_temp.ok((SELECT (permissions->>'can_receive_po')::boolean AND NOT (permissions->>'can_create_pr')::boolean FROM proc_users WHERE username='pc_a')
    AND r->'members' @> '["pc_a"]', 'PC12 تعديل الدور يغيّر صاحبه: أُضيف الاستلام وسُحب الرفع');
  PERFORM pg_temp.ok((SELECT (permissions->>'can_receive_po')::boolean AND (permissions->>'can_view_amounts')::boolean FROM proc_users WHERE username='pc_b'),
    'PC13 ومن خُصّ بالمبالغ تبقى له ويتبع الباقي');
  SELECT count(*)::text INTO d FROM proc_audit_log WHERE entity_type='user' AND entity_id IN ('pc_a','pc_b') AND meta->>'by_role'='pc_role';
  PERFORM pg_temp.ok(d='2', 'PC14 ولكل مستخدم تغيّر أثرٌ في التدقيق');
  PERFORM pg_temp.as_user('pc_adm');
  BEGIN PERFORM proc_role_delete('pc_role'); RAISE EXCEPTION 'PC إخفاق: PC15'; EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'PC إخفاق%' THEN RAISE; END IF; END;
  PERFORM pg_temp.ok(true, 'PC15 لا يُحذف دور له أصحاب');

  -- الصلاحية المؤقتة وآخر يوم
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  UPDATE proc_users SET temp_access=jsonb_build_object('can_delete_po',v_today,'can_export','2020-01-01') WHERE username='pc_a';
  PERFORM pg_temp.as_user('pc_a');
  PERFORM pg_temp.ok(proc_has_perm('can_delete_po') AND NOT proc_has_perm('can_export'), 'PC16 المؤقتة تعمل حتى آخر يومها ثمّ تسقط وحدها');
  PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
  UPDATE proc_users SET access_until=(now() AT TIME ZONE 'Asia/Riyadh')::date WHERE username='pc_a';
  UPDATE proc_users SET access_until=(now() AT TIME ZONE 'Asia/Riyadh')::date - 1 WHERE username='pc_b';
  PERFORM pg_temp.as_user('pc_a'); d := proc_me();
  PERFORM pg_temp.as_user('pc_b');
  PERFORM pg_temp.ok(d='pc_a' AND proc_me() IS NULL AND NOT proc_has_perm('can_view_po')
    AND pg_temp.cnt('pc_b','SELECT count(*) FROM proc_purchase_orders')=0, 'PC17 الحساب المنتهي تُغلق أمامه كل البيانات');
END $pc$;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
DELETE FROM proc_users WHERE username LIKE 'pc\_%'; DELETE FROM proc_access_roles WHERE key='pc_role'; DELETE FROM proc_pr_templates WHERE name='PC قالب';
