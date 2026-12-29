-- seeds/mock_data.sql
-- Comprehensive idempotent Persian mock dataset covering all admin panel pages:
-- Users, Custom Roles, Media, Tax, Shipping, Categories, Attributes, Products,
-- Variations, Inventory Movements, Customers, Addresses, Coupons, Orders,
-- Payments, Order Events, Blog Posts, Revisions, Taxonomies, Comments, and Audit Logs.

-- ============================================================================
-- 1. CUSTOM ROLE & DEMO STAFF USERS (never creates an owner account)
-- ============================================================================
INSERT OR IGNORE INTO roles (id, slug, name, description, is_system, created_at) VALUES
  ('role_warehouse_operator', 'warehouse_operator', 'انباردار و آماده‌سازی ارسال', 'کنترل موجودی انبار، ثبت تعدیل‌ها و آماده‌سازی بسته‌های پستی', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days'));

INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES
  ('role_warehouse_operator', 'dashboard.view'),
  ('role_warehouse_operator', 'products.view'),
  ('role_warehouse_operator', 'inventory.view'),
  ('role_warehouse_operator', 'inventory.adjust'),
  ('role_warehouse_operator', 'orders.view'),
  ('role_warehouse_operator', 'orders.update'),
  ('role_warehouse_operator', 'shipping.manage');

INSERT OR IGNORE INTO users (id, full_name, email, password_hash, is_active, failed_login_attempts, locked_until, created_at, updated_at) VALUES
  ('usr_staff_admin', 'مهرداد کاظمی', 'mehrdad.kazemi@novashop.local', 'scrypt$16384$8$1$16ddcf7efb8656c3fe6e0639327d901b$645db6071f9f41277fe13937194e5933b205b1c7e855663af3f46a4606b3b41f25750ab123c7dc5217aef151d83a0b3802d8795671d10ef37c34b61e5d49d91b', 1, 0, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-28 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 days')),
  ('usr_staff_store_mgr', 'نیلوفر شریفی', 'niloufar.sharifi@novashop.local', 'scrypt$16384$8$1$16ddcf7efb8656c3fe6e0639327d901b$645db6071f9f41277fe13937194e5933b205b1c7e855663af3f46a4606b3b41f25750ab123c7dc5217aef151d83a0b3802d8795671d10ef37c34b61e5d49d91b', 1, 0, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-24 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),
  ('usr_staff_editor', 'پویا رادمنش', 'pouya.radmanesh@novashop.local', 'scrypt$16384$8$1$16ddcf7efb8656c3fe6e0639327d901b$645db6071f9f41277fe13937194e5933b205b1c7e855663af3f46a4606b3b41f25750ab123c7dc5217aef151d83a0b3802d8795671d10ef37c34b61e5d49d91b', 1, 0, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-21 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days')),
  ('usr_staff_author', 'الناز بهرامی', 'elnaz.bahrami@novashop.local', 'scrypt$16384$8$1$16ddcf7efb8656c3fe6e0639327d901b$645db6071f9f41277fe13937194e5933b205b1c7e855663af3f46a4606b3b41f25750ab123c7dc5217aef151d83a0b3802d8795671d10ef37c34b61e5d49d91b', 1, 0, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-18 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('usr_staff_support', 'سهراب احمدی', 'sohrab.ahmadi@novashop.local', 'scrypt$16384$8$1$16ddcf7efb8656c3fe6e0639327d901b$645db6071f9f41277fe13937194e5933b205b1c7e855663af3f46a4606b3b41f25750ab123c7dc5217aef151d83a0b3802d8795671d10ef37c34b61e5d49d91b', 1, 0, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-14 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('usr_staff_warehouse', 'رضا فلاحی', 'reza.falahi@novashop.local', 'scrypt$16384$8$1$16ddcf7efb8656c3fe6e0639327d901b$645db6071f9f41277fe13937194e5933b205b1c7e855663af3f46a4606b3b41f25750ab123c7dc5217aef151d83a0b3802d8795671d10ef37c34b61e5d49d91b', 0, 0, NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-40 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'));

INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES
  ('usr_staff_admin', 'role_admin'),
  ('usr_staff_store_mgr', 'role_store_manager'),
  ('usr_staff_editor', 'role_blog_editor'),
  ('usr_staff_author', 'role_blog_author'),
  ('usr_staff_support', 'role_customer_support'),
  ('usr_staff_warehouse', 'role_warehouse_operator');

-- ============================================================================
-- 2. MEDIA LIBRARY ASSETS
-- ============================================================================
INSERT OR IGNORE INTO media (id, filename, original_name, mime_type, size_bytes, width, height, storage_key, alt_text, caption, uploaded_by, created_at) VALUES
  ('med_demo_bowls', 'med_demo_bowls.jpg', 'sample_ceramic_bowls_1797416737647.jpg', 'image/jpeg', 667779, 1024, 1024, 'med_demo_bowls.jpg', 'سرویس دوعددی کاسه سرامیکی لعاب سبز مریم‌گلی و کرم', 'کاسه سرامیکی دست‌ساز روی سنگ تراورتن', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 days')),
  ('med_demo_lamp', 'med_demo_lamp.jpg', 'sample_brass_lamp_1797416738125.jpg', 'image/jpeg', 676379, 1024, 1024, 'med_demo_lamp.jpg', 'چراغ رومیزی برنجی با حباب شیشه‌ای مات', 'چراغ مطالعه مینیمال دست‌ساز', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-16 days')),
  ('med_demo_wallet', 'med_demo_wallet.jpg', 'sample_leather_wallet_1797416739428.jpg', 'image/jpeg', 1155835, 1024, 1024, 'med_demo_wallet.jpg', 'ست کیف پول و دفترچه یادداشت چرم گاوی دست‌دوز', 'چرم طبیعی قهوه‌ای کنیاکی با دوخت موم‌زده', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 days')),
  ('med_demo_runner', 'med_demo_runner.jpg', 'sample_woven_runner_1797416737319.jpg', 'image/jpeg', 894592, 1280, 960, 'med_demo_runner.jpg', 'رانر رومیزی دست‌بافت نخی با نقوش هندسی آجری', 'منسوجات دست‌بافت کارگاه یزد و کاشان', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-8 days'));

-- ============================================================================
-- 3. TAX & SHIPPING CONFIGURATION
-- ============================================================================
INSERT OR IGNORE INTO tax_classes (id, name, slug, rate_percent, is_default, created_at) VALUES
  ('tax_standard', 'نرخ استاندارد (۱۰٪)', 'standard', 10, 1, '2026-01-01T00:00:00.000Z'),
  ('tax_zero', 'معاف از مالیات (۰٪)', 'zero-rate', 0, 0, '2026-01-01T00:00:00.000Z'),
  ('tax_cultural', 'محصولات هنری و صنایع‌دستی (۵٪)', 'handicraft-5', 5, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 days'));

INSERT OR IGNORE INTO shipping_classes (id, name, slug, created_at) VALUES
  ('ship_class_standard', 'بسته استاندارد', 'standard', '2026-01-01T00:00:00.000Z'),
  ('ship_class_heavy', 'بسته سنگین / شکستنی', 'heavy', '2026-01-01T00:00:00.000Z'),
  ('ship_class_express', 'ارسال ویژه و هدیه', 'express-gift', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 days'));

INSERT OR IGNORE INTO shipping_zones (id, name, provinces_json, cities_json, sort_order, is_active, created_at) VALUES
  ('zone_tehran', 'تهران بزرگ', '["تهران"]', '["تهران"]', 1, 1, '2026-01-01T00:00:00.000Z'),
  ('zone_metropolis', 'کلان‌شهرها (اصفهان، شیراز، مشهد، تبریز)', '["اصفهان","فارس","خراسان رضوی","آذربایجان شرقی"]', '["اصفهان","شیراز","مشهد","تبریز"]', 2, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 days')),
  ('zone_iran', 'سراسر ایران', '[]', '[]', 3, 1, '2026-01-01T00:00:00.000Z'),
  ('zone_international', 'ارسال منطقه‌ای (آزمایشی)', '[]', '[]', 4, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-15 days'));

INSERT OR IGNORE INTO shipping_methods (id, zone_id, title, method_type, base_cost_rial, free_threshold_rial, per_kg_cost_rial, class_surcharges_json, is_active, created_at) VALUES
  ('sm_tehran_courier', 'zone_tehran', 'پیک اختصاصی تهران (ارسال رایگان بالای ۵ میلیون تومان)', 'free_above_threshold', 850000, 50000000, 0, '{"ship_class_heavy":200000}', 1, '2026-01-01T00:00:00.000Z'),
  ('sm_tehran_pickup', 'zone_tehran', 'تحویل حضوری از کارگاه', 'local_pickup', 0, NULL, 0, '{}', 1, '2026-01-01T00:00:00.000Z'),
  ('sm_metro_tipax', 'zone_metropolis', 'ارسال سریع بین‌شهری (نرخ ثابت)', 'flat_rate', 1150000, NULL, 0, '{"ship_class_heavy":250000,"ship_class_express":150000}', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 days')),
  ('sm_iran_post', 'zone_iran', 'پست پیشتاز وزنی سراسر کشور', 'weight_based', 650000, NULL, 250000, '{"ship_class_heavy":300000}', 1, '2026-01-01T00:00:00.000Z');

-- ============================================================================
-- 4. PRODUCT CATEGORIES & ATTRIBUTES
-- ============================================================================
INSERT OR IGNORE INTO product_categories (id, name, slug, parent_id, description, image_media_id, sort_order, created_at) VALUES
  ('cat_home_ceramic', 'ظروف سرامیکی و دست‌ساز', 'ظروف-سرامیکی', NULL, 'ظروف سرامیکی پخته‌شده در کوره با لعاب مات و مقاوم', COALESCE((SELECT id FROM media WHERE original_name LIKE 'sample_ceramic_mug%' LIMIT 1), 'med_demo_bowls'), 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')),
  ('cat_ceramic_mugs', 'ماگ و فنجان قهوه', 'ماگ-و-فنجان', 'cat_home_ceramic', 'ماگ‌ها و فنجان‌های اسپرسو و دمی با بدنه سنگین سرامیکی', COALESCE((SELECT id FROM media WHERE original_name LIKE 'sample_ceramic_mug%' LIMIT 1), 'med_demo_bowls'), 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-29 days')),
  ('cat_ceramic_bowls', 'کاسه و بشقاب سرو', 'کاسه-و-بشقاب', 'cat_home_ceramic', 'ست‌های سرو سالاد، سوپ و پیش‌غذا با لعاب معدنی', 'med_demo_bowls', 2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-28 days')),
  ('cat_leather_goods', 'کیف و محصولات چرمی', 'محصولات-چرمی', NULL, 'چرم طبیعی دست‌دوز با یراق‌آلات برنجی و دوام بالا', COALESCE((SELECT id FROM media WHERE original_name LIKE 'sample_leather_bag%' LIMIT 1), 'med_demo_wallet'), 2, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')),
  ('cat_leather_accessories', 'کیف پول و اکسسوری چرمی', 'اکسسوری-چرمی', 'cat_leather_goods', 'جاکارتی، کیف پول جیبی و جلد دفترچه از چرم فول‌گرین', 'med_demo_wallet', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 days')),
  ('cat_lighting_decor', 'نورپردازی و دکوراسیون', 'نورپردازی-و-دکوراسیون', NULL, 'چراغ‌های رومیزی برنجی، آباژورهای مینیمال و اکسسوری میز کار', 'med_demo_lamp', 3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-22 days')),
  ('cat_handwoven_textiles', 'منسوجات دست‌بافت', 'منسوجات-دست-بافت', NULL, 'رانر رومیزی، رومیزی کتان و بافت‌های سنتی با الیاف طبیعی', 'med_demo_runner', 4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 days'));

INSERT OR IGNORE INTO attributes (id, name, slug, created_at) VALUES
  ('attr_color', 'رنگ', 'color', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')),
  ('attr_size', 'سایز', 'size', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')),
  ('attr_material', 'جنس', 'material', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 days')),
  ('attr_capacity', 'ظرفیت', 'capacity', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 days'));

INSERT OR IGNORE INTO attribute_terms (id, attribute_id, name, slug) VALUES
  ('term_slate', 'attr_color', 'آبی سنگی', 'slate-blue'),
  ('term_sand', 'attr_color', 'خاکی روشن', 'sand'),
  ('term_cognac', 'attr_color', 'قهوه‌ای کنیاکی', 'cognac'),
  ('term_sage', 'attr_color', 'سبز مریم‌گلی', 'sage-green'),
  ('term_cream', 'attr_color', 'کرم سنگی', 'stone-cream'),
  ('term_charcoal', 'attr_color', 'مشکی ذغالی', 'charcoal'),
  ('term_small', 'attr_size', 'کوچک (۱۵۰ سانتی‌متر)', 'small-150'),
  ('term_large', 'attr_size', 'بزرگ (۲۲۰ سانتی‌متر)', 'large-220'),
  ('term_ceramic', 'attr_material', 'سرامیک دست‌ساز', 'handmade-ceramic'),
  ('term_leather', 'attr_material', 'چرم گاوی طبیعی', 'full-grain-leather'),
  ('term_brass', 'attr_material', 'برنج برس‌خورده', 'brushed-brass'),
  ('term_cotton', 'attr_material', 'پنبه دست‌بافت', 'handwoven-cotton'),
  ('term_300ml', 'attr_capacity', '۳۰۰ میلی‌لیتر', '300ml'),
  ('term_450ml', 'attr_capacity', '۴۵۰ میلی‌لیتر', '450ml');

-- ============================================================================
-- 5. PRODUCTS, VARIATIONS & GALLERY IMAGES
-- ============================================================================
INSERT OR IGNORE INTO products (
  id, product_type, name, slug, sku, short_description, description, status,
  regular_price_rial, sale_price_rial, featured_media_id, manage_stock, stock_qty,
  backorder_policy, low_stock_threshold, weight_grams, length_cm, width_cm, height_cm,
  tax_class_id, shipping_class_id, tags_json, custom_attributes_json, meta_title, meta_description, created_at, updated_at
) VALUES
  ('prd_ceramic_mug', 'variable', 'ماگ سرامیکی دست‌ساز سری کوره', 'ماگ-سرامیکی-دست-ساز', 'MUG-ART-01',
    'ماگ ۳۰۰ میلی‌لیتری با لعاب مات و بدنه سنگین مقاوم در برابر حرارت',
    'این ماگ به صورت دست‌ساز روی چرخ سفالگری شکل داده شده و در دمای ۱۲۰۰ درجه پخته شده است.',
    'published', 4800000, 4200000, COALESCE((SELECT id FROM media WHERE original_name LIKE 'sample_ceramic_mug%' LIMIT 1), 'med_demo_bowls'), 0, 0,
    'no', 5, 380, 11, 9, 10, 'tax_standard', 'ship_class_standard',
    '["سرامیک","دست‌ساز","قهوه"]', '[{"name":"قابلیت شستشو","value":"ماشین ظرفشویی"}]',
    'ماگ سرامیکی دست‌ساز | نواشاپ', 'خرید ماگ سرامیکی لعاب مات دست‌ساز',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days')),

  ('prd_leather_bag', 'simple', 'کیف دوشی چرم طبیعی دست‌دوز', 'کیف-دوشی-چرم-طبیعی', 'BAG-LTR-09',
    'ساخته شده از چرم گاوی فول‌گرین با یراق‌آلات برنجی آنتیک',
    'مناسب حمل لپ‌تاپ ۱۴ اینچ و اسناد روزانه با دوخت موم‌زده بسیار مقاوم.',
    'published', 38500000, NULL, COALESCE((SELECT id FROM media WHERE original_name LIKE 'sample_leather_bag%' LIMIT 1), 'med_demo_wallet'), 1, 9,
    'no', 3, 1150, 36, 10, 28, 'tax_standard', 'ship_class_heavy',
    '["چرم طبیعی","کیف دوشی","دست‌دوز"]', '[{"name":"گارانتی دوخت","value":"۲۴ ماه"}]',
    'کیف دوشی چرم طبیعی | نواشاپ', 'خرید کیف دوشی چرم طبیعی دست‌دوز',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-22 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),

  ('prd_ceramic_bowl_set', 'variable', 'ست دوتایی کاسه سرامیکی لعاب مات', 'ست-کاسه-سرامیکی-لعاب-مات', 'BWL-CRM-02',
    'ست دوعددی کاسه سرو سرامیکی مناسب سالاد، پاستا و صبحانه',
    'ساخته‌شده از خاک رس تصفیه‌شده با لعاب غیرسمی و لبه طبیعی پخته‌شده در کوره گازی.',
    'published', 7900000, 6900000, 'med_demo_bowls', 0, 0,
    'no', 5, 920, 18, 18, 12, 'tax_cultural', 'ship_class_heavy',
    '["سرامیک","کاسه سرو","جهیزیه"]', '[{"name":"قطر دهانه","value":"۱۶ سانتی‌متر"}]',
    'ست کاسه سرامیکی دست‌ساز | نواشاپ', 'خرید ست دوتایی کاسه سرامیکی با لعاب مات',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-19 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),

  ('prd_brass_globe_lamp', 'simple', 'چراغ رومیزی برنجی حباب اوپال', 'چراغ-رومیزی-برنجی-اوپال', 'LMP-BRS-04',
    'پایه برنجی تراش‌خورده با حباب شیشه‌ای مات و نور گرم ملایم',
    'طراحی‌شده برای میز مطالعه و کنسول پذیرایی همراه با سیم کنفی بافته‌شده و کلید برنجی.',
    'published', 26500000, 23900000, 'med_demo_lamp', 1, 3,
    'notify', 4, 1650, 22, 22, 38, 'tax_standard', 'ship_class_heavy',
    '["چراغ رومیزی","برنج","دکوراسیون"]', '[{"name":"سرپیچ","value":"E14 LED نور آفتابی"}]',
    'چراغ رومیزی برنجی اوپال | نواشاپ', 'خرید چراغ رومیزی مدرن پایه برنجی با حباب شیشه‌ای',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-15 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),

  ('prd_leather_wallet_set', 'variable', 'ست کیف پول و دفترچه چرم کنیاکی', 'ست-کیف-پول-دفترچه-چرم', 'WLT-LTR-07',
    'کیف پول جیبی دو‌لت به همراه جلد دفترچه یادداشت A6 تمام‌چرم',
    'برش‌خورده از چرم طبیعی گیاهی‌دباغی با بند چرمی و لبه‌پردازی دست‌ساز.',
    'published', 14800000, NULL, 'med_demo_wallet', 0, 0,
    'no', 4, 420, 20, 15, 4, 'tax_standard', 'ship_class_express',
    '["هدیه","چرم طبیعی","کیف پول"]', '[{"name":"بسته‌بندی","value":"جعبه هدیه کتان"}]',
    'ست کیف پول و دفترچه چرم دست‌دوز | نواشاپ', 'ست هدیه چرم طبیعی دست‌دوز کیف پول و دفترچه',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),

  ('prd_woven_runner', 'variable', 'رانر رومیزی دست‌بافت طرح هندسی یزد', 'رانر-رومیزی-دست-بافت-یزد', 'TXT-WVN-11',
    'رانر نخی دست‌بافت با نقوش سنتی آجری و آبی سرمه‌ای و ریشه‌های گره‌خورده',
    'بافته‌شده با نخ پنبه صددرصد طبیعی و رنگ‌های گیاهی ثابت، قابل شستشو با آب سرد.',
    'published', 11200000, 9800000, 'med_demo_runner', 0, 0,
    'no', 4, 540, 35, 25, 5, 'tax_cultural', 'ship_class_standard',
    '["منسوجات","دست‌بافت","رانر"]', '[{"name":"نحوه شستشو","value":"شستشوی دستی با آب سرد"}]',
    'رانر رومیزی دست‌بافت پنبه | نواشاپ', 'خرید رانر رومیزی دست‌بافت طرح هندسی',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),

  ('prd_espresso_cup_duo', 'simple', 'جفت فنجان اسپرسو سرامیکی لعاب سبز', 'جفت-فنجان-اسپرسو-سرامیکی', 'CUP-ESP-03',
    'دو عدد فنجان ۱۱۰ میلی‌لیتری بدون دسته با عایق حرارتی دو‌جداره',
    'ایده‌آل برای سرو اسپرسو، کورتادو و قهوه ترک؛ ساخت محدود کارگاهی.',
    'published', 3400000, NULL, 'med_demo_bowls', 1, 0,
    'no', 5, 290, 14, 14, 8, 'tax_standard', 'ship_class_standard',
    '["قهوه","اسپرسو","سرامیک"]', '[{"name":"حجم هر فنجان","value":"۱۱۰ میلی‌لیتر"}]',
    'فنجان اسپرسو سرامیکی دست‌ساز | نواشاپ', 'خرید جفت فنجان اسپرسو سرامیکی لعاب مات',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-9 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days')),

  ('prd_walnut_tray_draft', 'simple', 'سینی سرو چوب گردو و برنج (پیش‌نویس)', 'سینی-سرو-چوب-گردو', 'TRY-WLN-05',
    'سینی پذیرایی مستطیلی از چوب گردوی سیاه روغن‌خورده با دسته‌های برنجی',
    'در حال آماده‌سازی عکاسی استودیویی برای عرضه در مجموعه پاییزی.',
    'draft', 18900000, NULL, 'med_demo_runner', 1, 6,
    'no', 3, 1300, 42, 28, 4, 'tax_cultural', 'ship_class_heavy',
    '["چوب گردو","سینی سرو"]', '[]',
    'سینی سرو چوب گردو | نواشاپ', 'سینی چوب گردو دست‌ساز',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),

  ('prd_beeswax_candle_arch', 'simple', 'شمع موم عسل دست‌ریخته‌شده ظرف سرامیکی', 'شمع-موم-عسل-سرامیکی', 'CND-Bwx-01',
    'نسخه محدود زمستانی با رایحه چوب سدر و دارچین',
    'این نسخه فصلی به اتمام رسیده و در آرشیو محصولات قرار گرفته است.',
    'archived', 2900000, NULL, 'med_demo_lamp', 1, 2,
    'no', 3, 410, 10, 10, 11, 'tax_standard', 'ship_class_standard',
    '["شمع","موم عسل"]', '[]',
    'شمع موم عسل | نواشاپ', 'شمع دست‌ساز در ظرف سرامیکی',
    strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-45 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 days'));

INSERT OR IGNORE INTO product_category_links (product_id, category_id) VALUES
  ('prd_ceramic_mug', 'cat_home_ceramic'),
  ('prd_ceramic_mug', 'cat_ceramic_mugs'),
  ('prd_leather_bag', 'cat_leather_goods'),
  ('prd_ceramic_bowl_set', 'cat_home_ceramic'),
  ('prd_ceramic_bowl_set', 'cat_ceramic_bowls'),
  ('prd_brass_globe_lamp', 'cat_lighting_decor'),
  ('prd_leather_wallet_set', 'cat_leather_goods'),
  ('prd_leather_wallet_set', 'cat_leather_accessories'),
  ('prd_woven_runner', 'cat_handwoven_textiles'),
  ('prd_espresso_cup_duo', 'cat_home_ceramic'),
  ('prd_espresso_cup_duo', 'cat_ceramic_mugs'),
  ('prd_walnut_tray_draft', 'cat_lighting_decor'),
  ('prd_beeswax_candle_arch', 'cat_lighting_decor');

INSERT OR IGNORE INTO product_images (product_id, media_id, sort_order) VALUES
  ('prd_ceramic_bowl_set', 'med_demo_bowls', 1),
  ('prd_ceramic_bowl_set', 'med_demo_runner', 2),
  ('prd_brass_globe_lamp', 'med_demo_lamp', 1),
  ('prd_leather_wallet_set', 'med_demo_wallet', 1),
  ('prd_woven_runner', 'med_demo_runner', 1),
  ('prd_woven_runner', 'med_demo_bowls', 2);

INSERT OR IGNORE INTO product_variations (
  id, product_id, sku, attributes_json, regular_price_rial, sale_price_rial,
  manage_stock, stock_qty, backorder_policy, weight_grams, image_media_id, is_active, created_at, updated_at
) VALUES
  ('var_mug_slate', 'prd_ceramic_mug', 'MUG-ART-01-SLATE', '{"رنگ":"آبی سنگی"}', 4800000, 4200000, 1, 18, 'no', 380, COALESCE((SELECT id FROM media WHERE original_name LIKE 'sample_ceramic_mug%' LIMIT 1), 'med_demo_bowls'), 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days')),
  ('var_mug_sand', 'prd_ceramic_mug', 'MUG-ART-01-SAND', '{"رنگ":"خاکی روشن"}', 4800000, NULL, 1, 4, 'no', 380, 'med_demo_bowls', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('var_bowl_sage', 'prd_ceramic_bowl_set', 'BWL-CRM-02-SAGE', '{"رنگ":"سبز مریم‌گلی"}', 7900000, 6900000, 1, 14, 'no', 920, 'med_demo_bowls', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-19 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('var_bowl_cream', 'prd_ceramic_bowl_set', 'BWL-CRM-02-CREAM', '{"رنگ":"کرم سنگی"}', 7900000, 6900000, 1, 2, 'no', 920, 'med_demo_bowls', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-19 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('var_wallet_cognac', 'prd_leather_wallet_set', 'WLT-LTR-07-COG', '{"رنگ":"قهوه‌ای کنیاکی"}', 14800000, NULL, 1, 11, 'no', 420, 'med_demo_wallet', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('var_wallet_charcoal', 'prd_leather_wallet_set', 'WLT-LTR-07-CHR', '{"رنگ":"مشکی ذغالی"}', 15200000, 13900000, 1, 3, 'notify', 420, 'med_demo_wallet', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('var_runner_150', 'prd_woven_runner', 'TXT-WVN-11-150', '{"سایز":"کوچک (۱۵۰ سانتی‌متر)"}', 11200000, 9800000, 1, 8, 'no', 540, 'med_demo_runner', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('var_runner_220', 'prd_woven_runner', 'TXT-WVN-11-220', '{"سایز":"بزرگ (۲۲۰ سانتی‌متر)"}', 14500000, 12900000, 1, 5, 'no', 760, 'med_demo_runner', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days'));

-- ============================================================================
-- 6. CUSTOMERS & ADDRESSES
-- ============================================================================
INSERT OR IGNORE INTO customers (id, full_name, email, phone, password_hash, is_active, notes, failed_login_attempts, created_at, updated_at) VALUES
  ('cust_sample_1', 'سارا محمدی', 'sara.mohammadi@example.com', '09123456789', 'scrypt$16384$8$1$495036cb7ce0d89cefbf5aa5503ac4be$88eb2bb2a12ea7dd2f17fab4940be210ab3dcf29ba0720021ec962bdf25cca1601604f74b345e459514f31eb959bf99632d34743f1a17a47bc770a110c489fca', 1, 'مشتری وفادار محصولات سرامیکی؛ ترجیح ارسال در ساعات عصر', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('cust_demo_2', 'امیرحسین رضایی', 'amir.rezaei@example.com', '09131122334', 'scrypt$16384$8$1$495036cb7ce0d89cefbf5aa5503ac4be$88eb2bb2a12ea7dd2f17fab4940be210ab3dcf29ba0720021ec962bdf25cca1601604f74b345e459514f31eb959bf99632d34743f1a17a47bc770a110c489fca', 1, 'خریدار سازمانی ست‌های هدیه چرم', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-21 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours')),
  ('cust_demo_3', 'مریم ناصری', 'maryam.naseri@example.com', '09172233445', 'scrypt$16384$8$1$495036cb7ce0d89cefbf5aa5503ac4be$88eb2bb2a12ea7dd2f17fab4940be210ab3dcf29ba0720021ec962bdf25cca1601604f74b345e459514f31eb959bf99632d34743f1a17a47bc770a110c489fca', 1, 'ارسال‌های شیراز با بسته‌بندی ضدضربه اضافه', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-18 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('cust_demo_4', 'کیارش طاهری', 'kiarash.taheri@example.com', '09153344556', 'scrypt$16384$8$1$495036cb7ce0d89cefbf5aa5503ac4be$88eb2bb2a12ea7dd2f17fab4940be210ab3dcf29ba0720021ec962bdf25cca1601604f74b345e459514f31eb959bf99632d34743f1a17a47bc770a110c489fca', 1, '', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),
  ('cust_demo_5', 'هانیه صادقی', 'hanieh.sadeghi@example.com', '09144455667', 'scrypt$16384$8$1$495036cb7ce0d89cefbf5aa5503ac4be$88eb2bb2a12ea7dd2f17fab4940be210ab3dcf29ba0720021ec962bdf25cca1601604f74b345e459514f31eb959bf99632d34743f1a17a47bc770a110c489fca', 1, 'درخواست صدور فاکتور رسمی', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-9 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 hours')),
  ('cust_demo_6', 'پدرام موسوی', 'pedram.mousavi@example.com', '09125566778', 'scrypt$16384$8$1$495036cb7ce0d89cefbf5aa5503ac4be$88eb2bb2a12ea7dd2f17fab4940be210ab3dcf29ba0720021ec962bdf25cca1601604f74b345e459514f31eb959bf99632d34743f1a17a47bc770a110c489fca', 1, 'تحویل حضوری از کارگاه تهران', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days')),
  ('cust_demo_7', 'نگار کریمی', 'negar.karimi@example.com', '09116677889', 'scrypt$16384$8$1$495036cb7ce0d89cefbf5aa5503ac4be$88eb2bb2a12ea7dd2f17fab4940be210ab3dcf29ba0720021ec962bdf25cca1601604f74b345e459514f31eb959bf99632d34743f1a17a47bc770a110c489fca', 1, '', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('cust_demo_8', 'بهنام شفیعی', 'behnam.shafiei@example.com', '09357788990', 'scrypt$16384$8$1$495036cb7ce0d89cefbf5aa5503ac4be$88eb2bb2a12ea7dd2f17fab4940be210ab3dcf29ba0720021ec962bdf25cca1601604f74b345e459514f31eb959bf99632d34743f1a17a47bc770a110c489fca', 0, 'حساب غیرفعال‌شده بنا به درخواست مشتری', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-38 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-15 days'));

INSERT OR IGNORE INTO customer_addresses (id, customer_id, label, recipient_name, province, city, address_line, postal_code, phone, is_default, created_at) VALUES
  ('addr_sample_1', 'cust_sample_1', 'محل کار', 'سارا محمدی', 'تهران', 'تهران', 'خیابان کریم‌خان زند، پلاک ۴۲، طبقه سوم', '1584736111', '09123456789', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 days')),
  ('addr_demo_1b', 'cust_sample_1', 'منزل', 'سارا محمدی', 'تهران', 'تهران', 'شهرک غرب، بلوار دادمان، خیابان فخار مقدم، پلاک ۱۸', '1467853214', '09123456789', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-14 days')),
  ('addr_demo_2', 'cust_demo_2', 'دفتر مرکزی', 'امیرحسین رضایی', 'اصفهان', 'اصفهان', 'خیابان چهارباغ بالا، مجتمع اداری پارسیان، واحد ۱۲', '8163714521', '09131122334', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-21 days')),
  ('addr_demo_3', 'cust_demo_3', 'منزل', 'مریم ناصری', 'فارس', 'شیراز', 'بلوار معالی‌آباد، کوچه ۱۷، ساختمان سرو، واحد ۴', '7188743125', '09172233445', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-18 days')),
  ('addr_demo_4', 'cust_demo_4', 'استودیو', 'کیارش طاهری', 'خراسان رضوی', 'مشهد', 'بلوار سجاد، خیابان بهارستان، پلاک ۲۹', '9187854211', '09153344556', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 days')),
  ('addr_demo_5', 'cust_demo_5', 'منزل', 'هانیه صادقی', 'آذربایجان شرقی', 'تبریز', 'ولیعصر، خیابان همافر غربی، پلاک ۷۶', '5157941236', '09144455667', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-9 days')),
  ('addr_demo_6', 'cust_demo_6', 'منزل', 'پدرام موسوی', 'تهران', 'تهران', 'یوسف‌آباد، خیابان جهان‌آرا، نبش کوچه بیست‌ودوم، پلاک ۵', '1437892145', '09125566778', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 days')),
  ('addr_demo_7', 'cust_demo_7', 'منزل', 'نگار کریمی', 'گیلان', 'رشت', 'گلسار، بلوار دیلمان، کوچه شقایق، پلاک ۱۱', '4166832147', '09116677889', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days'));

-- ============================================================================
-- 7. COUPONS
-- ============================================================================
INSERT OR IGNORE INTO coupons (id, code, discount_type, amount, starts_at, expires_at, usage_limit, usage_count, per_customer_limit, min_cart_total_rial, max_cart_total_rial, product_ids_json, category_ids_json, exclude_sale_items, free_shipping, is_active, created_at) VALUES
  ('cpn_welcome', 'KHOSH10', 'percent', 10, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+60 days'), 200, 3, 2, 2000000, NULL, '[]', '[]', 0, 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')),
  ('cpn_yalda_fixed', 'YALDA500', 'fixed_rial', 5000000, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-15 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+20 days'), 50, 2, 1, 20000000, NULL, '[]', '[]', 0, 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-15 days')),
  ('cpn_freepost', 'FREEPOST', 'percent', 5, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+45 days'), 100, 1, 1, 5000000, NULL, '[]', '[]', 0, 1, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 days')),
  ('cpn_ceramic_vip', 'VIPCERAMIC', 'percent', 15, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+30 days'), 30, 1, 1, 4000000, 80000000, '[]', '["cat_home_ceramic"]', 1, 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days')),
  ('cpn_nowruz_upcoming', 'NOWRUZ20', 'percent', 20, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+10 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+75 days'), 150, 0, 1, 10000000, NULL, '[]', '[]', 0, 1, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),
  ('cpn_expired', 'SUMMER99', 'fixed_rial', 3000000, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-60 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-15 days'), 40, 18, 1, 8000000, NULL, '[]', '[]', 0, 0, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-60 days'));

-- ============================================================================
-- 8. ORDERS, ORDER ITEMS, PAYMENTS, EVENTS & COUPON REDEMPTIONS
--    Spread across today, last 7 days, and last 30+ days for rich KPI & Reports
-- ============================================================================
INSERT OR IGNORE INTO orders (
  id, order_number, customer_id, status, idempotency_key, subtotal_rial, discount_rial, shipping_rial,
  tax_rial, total_rial, refunded_rial, coupon_code, shipping_method_id, shipping_method_title,
  shipping_address_json, customer_note, internal_note, stock_reserved, paid_at, created_at, updated_at
) VALUES
  -- Order 1: Today, completed (paid manually)
  ('ord_demo_01', 'NV-1405-100101', 'cust_demo_2', 'completed', 'idem_demo_ord_01',
   38500000, 5000000, 1400000, 3500000, 34900000, 0, 'YALDA500', 'sm_metro_tipax', 'ارسال سریع بین‌شهری (نرخ ثابت)',
   '{"recipient_name":"امیرحسین رضایی","province":"اصفهان","city":"اصفهان","address_line":"خیابان چهارباغ بالا، مجتمع اداری پارسیان، واحد ۱۲","postal_code":"8163714521","phone":"09131122334"}',
   'لطفا با جعبه کادویی ارسال شود.', 'بسته‌بندی ویژه انجام و به تیپاکس تحویل داده شد.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hours')),

  -- Order 2: Today, processing (paid via dev_mock)
  ('ord_demo_02', 'NV-1405-100102', 'cust_demo_5', 'processing', 'idem_demo_ord_02',
   23900000, 0, 1400000, 2172727, 25300000, 0, NULL, 'sm_metro_tipax', 'ارسال سریع بین‌شهری (نرخ ثابت)',
   '{"recipient_name":"هانیه صادقی","province":"آذربایجان شرقی","city":"تبریز","address_line":"ولیعصر، خیابان همافر غربی، پلاک ۷۶","postal_code":"5157941236","phone":"09144455667"}',
   'نیاز به فاکتور چاپی داخل بسته دارم.', 'آماده ارسال با کارتن حباب‌دار دو لایه.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 hours')),

  -- Order 3: Today, pending_payment (ready for admin to test Manual Payment Confirmation!)
  ('ord_demo_03', 'NV-1405-100103', 'cust_sample_1', 'pending_payment', 'idem_demo_ord_03',
   18000000, 1800000, 850000, 1472727, 17050000, 0, 'KHOSH10', 'sm_tehran_courier', 'پیک اختصاصی تهران (ارسال رایگان بالای ۵ میلیون تومان)',
   '{"recipient_name":"سارا محمدی","province":"تهران","city":"تهران","address_line":"خیابان کریم‌خان زند، پلاک ۴۲، طبقه سوم","postal_code":"1584736111","phone":"09123456789"}',
   'رسید کارت به کارت تا ساعتی دیگر ارسال می‌شود.', 'در انتظار تایید فیش واریزی در حساب بانکی.', 1,
   NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hours')),

  -- Order 4: 1 day ago, processing (with partial refund!)
  ('ord_demo_04', 'NV-1405-100104', 'cust_demo_3', 'processing', 'idem_demo_ord_04',
   29600000, 0, 1150000, 2690909, 30750000, 4200000, NULL, 'sm_metro_tipax', 'ارسال سریع بین‌شهری (نرخ ثابت)',
   '{"recipient_name":"مریم ناصری","province":"فارس","city":"شیراز","address_line":"بلوار معالی‌آباد، کوچه ۱۷، ساختمان سرو، واحد ۴","postal_code":"7188743125","phone":"09172233445"}',
   '', 'یک عدد ماگ به دلیل کسری رنگ با هماهنگی مشتری مسترد شد.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 hours')),

  -- Order 5: 2 days ago, completed
  ('ord_demo_05', 'NV-1405-100105', 'cust_demo_6', 'completed', 'idem_demo_ord_05',
   19600000, 980000, 0, 1692727, 18620000, 0, 'FREEPOST', 'sm_tehran_pickup', 'تحویل حضوری از کارگاه',
   '{"recipient_name":"پدرام موسوی","province":"تهران","city":"تهران","address_line":"یوسف‌آباد، خیابان جهان‌آرا، نبش کوچه بیست‌ودوم، پلاک ۵","postal_code":"1437892145","phone":"09125566778"}',
   'خودم ساعت ۱۷ مراجعه می‌کنم.', 'تحویل حضوری با امضای رسید انجام شد.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),

  -- Order 6: 4 days ago, on_hold
  ('ord_demo_06', 'NV-1405-100106', 'cust_demo_7', 'on_hold', 'idem_demo_ord_06',
   13800000, 0, 900000, 657142, 14700000, 0, NULL, 'sm_iran_post', 'پست پیشتاز وزنی سراسر کشور',
   '{"recipient_name":"نگار کریمی","province":"گیلان","city":"رشت","address_line":"گلسار، بلوار دیلمان، کوچه شقایق، پلاک ۱۱","postal_code":"4166832147","phone":"09116677889"}',
   'شماره پیگیری شبا ثبت شد.', 'نیاز به استعلام واریز شبا از امور مالی.', 1,
   NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),

  -- Order 7: 6 days ago, completed
  ('ord_demo_07', 'NV-1405-100107', 'cust_demo_4', 'completed', 'idem_demo_ord_07',
   53300000, 5000000, 1400000, 4390909, 49700000, 0, 'YALDA500', 'sm_metro_tipax', 'ارسال سریع بین‌شهری (نرخ ثابت)',
   '{"recipient_name":"کیارش طاهری","province":"خراسان رضوی","city":"مشهد","address_line":"بلوار سجاد، خیابان بهارستان، پلاک ۲۹","postal_code":"9187854211","phone":"09153344556"}',
   'بسته اداری و شخصی با هم ارسال شوند.', 'مرسوله در مشهد تحویل گیرنده شد.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 days')),

  -- Order 8: 10 days ago, completed
  ('ord_demo_08', 'NV-1405-100108', 'cust_sample_1', 'completed', 'idem_demo_ord_08',
   11100000, 1665000, 850000, 857727, 10285000, 0, 'VIPCERAMIC', 'sm_tehran_courier', 'پیک اختصاصی تهران (ارسال رایگان بالای ۵ میلیون تومان)',
   '{"recipient_name":"سارا محمدی","province":"تهران","city":"تهران","address_line":"شهرک غرب، بلوار دادمان، خیابان فخار مقدم، پلاک ۱۸","postal_code":"1467853214","phone":"09123456789"}',
   '', 'تحویل با پیک عصر.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-9 days')),

  -- Order 9: 14 days ago, completed
  ('ord_demo_09', 'NV-1405-100109', 'cust_demo_2', 'completed', 'idem_demo_ord_09',
   27800000, 2780000, 1150000, 2274545, 26170000, 0, 'KHOSH10', 'sm_metro_tipax', 'ارسال سریع بین‌شهری (نرخ ثابت)',
   '{"recipient_name":"امیرحسین رضایی","province":"اصفهان","city":"اصفهان","address_line":"خیابان چهارباغ بالا، مجتمع اداری پارسیان، واحد ۱۲","postal_code":"8163714521","phone":"09131122334"}',
   'هدیه مدیران بخش طراحی.', 'فاکتور رسمی پیوست شد.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-14 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-14 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-13 days')),

  -- Order 10: 19 days ago, refunded
  ('ord_demo_10', 'NV-1405-100110', 'cust_demo_4', 'refunded', 'idem_demo_ord_10',
   9800000, 0, 900000, 466667, 10700000, 10700000, NULL, 'sm_iran_post', 'پست پیشتاز وزنی سراسر کشور',
   '{"recipient_name":"کیارش طاهری","province":"خراسان رضوی","city":"مشهد","address_line":"بلوار سجاد، خیابان بهارستان، پلاک ۲۹","postal_code":"9187854211","phone":"09153344556"}',
   '', 'عودت کامل وجه به درخواست مشتری پیش از ارسال مرسوله.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-19 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-19 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-18 days')),

  -- Order 11: 23 days ago, cancelled (stock_reserved = 0)
  ('ord_demo_11', 'NV-1405-100111', 'cust_demo_7', 'cancelled', 'idem_demo_ord_11',
   8400000, 0, 900000, 763636, 9300000, 0, NULL, 'sm_iran_post', 'پست پیشتاز وزنی سراسر کشور',
   '{"recipient_name":"نگار کریمی","province":"گیلان","city":"رشت","address_line":"گلسار، بلوار دیلمان، کوچه شقایق، پلاک ۱۱","postal_code":"4166832147","phone":"09116677889"}',
   '', 'انقضای مهلت ۶۰ دقیقه‌ای پرداخت و آزادسازی خودکار موجودی.', 0,
   NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-23 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-23 days')),

  -- Order 12: 27 days ago, failed (stock_reserved = 0)
  ('ord_demo_12', 'NV-1405-100112', 'cust_demo_8', 'failed', 'idem_demo_ord_12',
   4200000, 0, 850000, 381818, 5050000, 0, NULL, 'sm_tehran_courier', 'پیک اختصاصی تهران (ارسال رایگان بالای ۵ میلیون تومان)',
   '{"recipient_name":"بهنام شفیعی","province":"تهران","city":"تهران","address_line":"اندرزگو، کوچه ساسان، پلاک ۱۰","postal_code":"1937812345","phone":"09357788990"}',
   '', 'تراکنش آزمایشی ناموفق و برگشت موجودی.', 0,
   NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-27 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-27 days')),

  -- Historical Orders across past 5 months for monthly revenue trend chart
  ('ord_demo_13', 'NV-1405-100098', 'cust_sample_1', 'completed', 'idem_demo_ord_13',
   42000000, 2000000, 0, 3636364, 40000000, 0, 'KHOSH10', 'sm_tehran_courier', 'پیک اختصاصی تهران',
   '{"recipient_name":"سارا محمدی","province":"تهران","city":"تهران","address_line":"خیابان کریم‌خان زند، پلاک ۴۲","postal_code":"1584736111","phone":"09123456789"}',
   '', 'تحویل تکمیل‌شده ماه گذشته.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-42 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-42 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-41 days')),

  ('ord_demo_14', 'NV-1405-100094', 'cust_demo_2', 'completed', 'idem_demo_ord_14',
   64500000, 0, 1400000, 5863636, 65900000, 0, NULL, 'sm_metro_tipax', 'ارسال سریع بین‌شهری',
   '{"recipient_name":"امیرحسین رضایی","province":"اصفهان","city":"اصفهان","address_line":"چهارباغ بالا، پلاک ۱۲","postal_code":"8163714521","phone":"09131122334"}',
   '', 'سفارش سازمانی دو ماه پیش.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-72 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-72 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-70 days')),

  ('ord_demo_15', 'NV-1405-100089', 'cust_demo_3', 'completed', 'idem_demo_ord_15',
   31000000, 1500000, 1150000, 2681818, 30650000, 0, NULL, 'sm_metro_tipax', 'ارسال سریع بین‌شهری',
   '{"recipient_name":"مریم ناصری","province":"فارس","city":"شیراز","address_line":"معالی‌آباد، کوچه ۱۷","postal_code":"7188743125","phone":"09172233445"}',
   '', 'تحویل تکمیل‌شده سه ماه پیش.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-102 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-102 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-100 days')),

  ('ord_demo_16', 'NV-1405-100083', 'cust_demo_4', 'completed', 'idem_demo_ord_16',
   51800000, 0, 1400000, 4709091, 53200000, 0, NULL, 'sm_metro_tipax', 'ارسال سریع بین‌شهری',
   '{"recipient_name":"کیارش طاهری","province":"خراسان رضوی","city":"مشهد","address_line":"بلوار سجاد، پلاک ۲۹","postal_code":"9187854211","phone":"09153344556"}',
   '', 'تحویل تکمیل‌شده چهار ماه پیش.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-132 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-132 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-130 days')),

  ('ord_demo_17', 'NV-1405-100076', 'cust_demo_6', 'completed', 'idem_demo_ord_17',
   28400000, 0, 0, 2581818, 28400000, 0, NULL, 'sm_tehran_pickup', 'تحویل حضوری از کارگاه',
   '{"recipient_name":"پدرام موسوی","province":"تهران","city":"تهران","address_line":"یوسف‌آباد، پلاک ۵","postal_code":"1437892145","phone":"09125566778"}',
   '', 'تحویل تکمیل‌شده پنج ماه پیش.', 1,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-162 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-162 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-160 days'));

INSERT OR IGNORE INTO order_items (id, order_id, product_id, variation_id, product_name, sku, attributes_json, qty, unit_price_rial, tax_amount_rial, line_total_rial) VALUES
  ('oi_demo_01_1', 'ord_demo_01', 'prd_leather_bag', NULL, 'کیف دوشی چرم طبیعی دست‌دوز', 'BAG-LTR-09', '{}', 1, 38500000, 3500000, 38500000),
  ('oi_demo_02_1', 'ord_demo_02', 'prd_brass_globe_lamp', NULL, 'چراغ رومیزی برنجی حباب اوپال', 'LMP-BRS-04', '{}', 1, 23900000, 2172727, 23900000),
  ('oi_demo_03_1', 'ord_demo_03', 'prd_ceramic_mug', 'var_mug_slate', 'ماگ سرامیکی دست‌ساز سری کوره', 'MUG-ART-01-SLATE', '{"رنگ":"آبی سنگی"}', 1, 4200000, 381818, 4200000),
  ('oi_demo_03_2', 'ord_demo_03', 'prd_ceramic_bowl_set', 'var_bowl_sage', 'ست دوتایی کاسه سرامیکی لعاب مات', 'BWL-CRM-02-SAGE', '{"رنگ":"سبز مریم‌گلی"}', 2, 6900000, 657142, 13800000),
  ('oi_demo_04_1', 'ord_demo_04', 'prd_leather_wallet_set', 'var_wallet_cognac', 'ست کیف پول و دفترچه چرم کنیاکی', 'WLT-LTR-07-COG', '{"رنگ":"قهوه‌ای کنیاکی"}', 1, 14800000, 1345454, 14800000),
  ('oi_demo_04_2', 'ord_demo_04', 'prd_ceramic_mug', 'var_mug_slate', 'ماگ سرامیکی دست‌ساز سری کوره', 'MUG-ART-01-SLATE', '{"رنگ":"آبی سنگی"}', 2, 4200000, 763636, 8400000),
  ('oi_demo_04_3', 'ord_demo_04', 'prd_espresso_cup_duo', NULL, 'جفت فنجان اسپرسو سرامیکی لعاب سبز', 'CUP-ESP-03', '{}', 2, 3200000, 581818, 6400000),
  ('oi_demo_05_1', 'ord_demo_05', 'prd_woven_runner', 'var_runner_150', 'رانر رومیزی دست‌بافت طرح هندسی یزد', 'TXT-WVN-11-150', '{"سایز":"کوچک (۱۵۰ سانتی‌متر)"}', 2, 9800000, 933333, 19600000),
  ('oi_demo_06_1', 'ord_demo_06', 'prd_ceramic_bowl_set', 'var_bowl_cream', 'ست دوتایی کاسه سرامیکی لعاب مات', 'BWL-CRM-02-CREAM', '{"رنگ":"کرم سنگی"}', 2, 6900000, 657142, 13800000),
  ('oi_demo_07_1', 'ord_demo_07', 'prd_leather_bag', NULL, 'کیف دوشی چرم طبیعی دست‌دوز', 'BAG-LTR-09', '{}', 1, 38500000, 3500000, 38500000),
  ('oi_demo_07_2', 'ord_demo_07', 'prd_leather_wallet_set', 'var_wallet_cognac', 'ست کیف پول و دفترچه چرم کنیاکی', 'WLT-LTR-07-COG', '{"رنگ":"قهوه‌ای کنیاکی"}', 1, 14800000, 1345454, 14800000),
  ('oi_demo_08_1', 'ord_demo_08', 'prd_ceramic_mug', 'var_mug_slate', 'ماگ سرامیکی دست‌ساز سری کوره', 'MUG-ART-01-SLATE', '{"رنگ":"آبی سنگی"}', 1, 4200000, 381818, 4200000),
  ('oi_demo_08_2', 'ord_demo_08', 'prd_ceramic_bowl_set', 'var_bowl_sage', 'ست دوتایی کاسه سرامیکی لعاب مات', 'BWL-CRM-02-SAGE', '{"رنگ":"سبز مریم‌گلی"}', 1, 6900000, 328571, 6900000),
  ('oi_demo_09_1', 'ord_demo_09', 'prd_leather_wallet_set', 'var_wallet_charcoal', 'ست کیف پول و دفترچه چرم کنیاکی', 'WLT-LTR-07-CHR', '{"رنگ":"مشکی ذغالی"}', 2, 13900000, 2274545, 27800000),
  ('oi_demo_10_1', 'ord_demo_10', 'prd_woven_runner', 'var_runner_150', 'رانر رومیزی دست‌بافت طرح هندسی یزد', 'TXT-WVN-11-150', '{"سایز":"کوچک (۱۵۰ سانتی‌متر)"}', 1, 9800000, 466667, 9800000),
  ('oi_demo_11_1', 'ord_demo_11', 'prd_ceramic_mug', 'var_mug_slate', 'ماگ سرامیکی دست‌ساز سری کوره', 'MUG-ART-01-SLATE', '{"رنگ":"آبی سنگی"}', 2, 4200000, 763636, 8400000),
  ('oi_demo_12_1', 'ord_demo_12', 'prd_ceramic_mug', 'var_mug_slate', 'ماگ سرامیکی دست‌ساز سری کوره', 'MUG-ART-01-SLATE', '{"رنگ":"آبی سنگی"}', 1, 4200000, 381818, 4200000),
  ('oi_demo_13_1', 'ord_demo_13', 'prd_leather_bag', NULL, 'کیف دوشی چرم طبیعی دست‌دوز', 'BAG-LTR-09', '{}', 1, 38500000, 3500000, 38500000),
  ('oi_demo_14_1', 'ord_demo_14', 'prd_brass_globe_lamp', NULL, 'چراغ رومیزی برنجی حباب اوپال', 'LMP-BRS-04', '{}', 2, 23900000, 4345454, 47800000),
  ('oi_demo_15_1', 'ord_demo_15', 'prd_woven_runner', 'var_runner_220', 'رانر رومیزی دست‌بافت طرح هندسی یزد', 'TXT-WVN-11-220', '{"سایز":"بزرگ (۲۲۰ سانتی‌متر)"}', 2, 12900000, 2345454, 25800000),
  ('oi_demo_16_1', 'ord_demo_16', 'prd_leather_wallet_set', 'var_wallet_cognac', 'ست کیف پول و دفترچه چرم کنیاکی', 'WLT-LTR-07-COG', '{"رنگ":"قهوه‌ای کنیاکی"}', 3, 14800000, 4036363, 44400000),
  ('oi_demo_17_1', 'ord_demo_17', 'prd_ceramic_bowl_set', 'var_bowl_sage', 'ست دوتایی کاسه سرامیکی لعاب مات', 'BWL-CRM-02-SAGE', '{"رنگ":"سبز مریم‌گلی"}', 4, 6900000, 2509090, 27600000);

INSERT OR IGNORE INTO payments (id, order_id, provider, status, amount_rial, refunded_rial, reference_code, callback_idempotency_key, raw_meta_json, recorded_by_user_id, created_at, updated_at) VALUES
  ('pay_demo_01', 'ord_demo_01', 'manual', 'paid', 34900000, 0, 'MAN-884210', NULL, '{"mode":"manual","bank":"ملت"}', 'usr_staff_store_mgr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours')),
  ('pay_demo_02', 'ord_demo_02', 'dev_mock', 'paid', 25300000, 0, 'MOCK-992104', 'cb_demo_02', '{"dev_mock":true}', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 hours')),
  ('pay_demo_03', 'ord_demo_03', 'manual', 'pending', 17050000, 0, '', NULL, '{"mode":"manual"}', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hours')),
  ('pay_demo_04', 'ord_demo_04', 'manual', 'partially_refunded', 30750000, 4200000, 'MAN-881092', NULL, '{"mode":"manual","bank":"سامان"}', 'usr_staff_store_mgr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 hours')),
  ('pay_demo_05', 'ord_demo_05', 'manual', 'paid', 18620000, 0, 'POS-412098', NULL, '{"mode":"manual","pos":true}', 'usr_staff_store_mgr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days')),
  ('pay_demo_06', 'ord_demo_06', 'manual', 'pending', 14700000, 0, 'SHB-33019', NULL, '{"mode":"manual"}', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 days')),
  ('pay_demo_07', 'ord_demo_07', 'manual', 'paid', 49700000, 0, 'MAN-773011', NULL, '{"mode":"manual","bank":"پاسارگاد"}', 'usr_staff_admin', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 days')),
  ('pay_demo_08', 'ord_demo_08', 'dev_mock', 'paid', 10285000, 0, 'MOCK-710294', 'cb_demo_08', '{"dev_mock":true}', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days')),
  ('pay_demo_09', 'ord_demo_09', 'manual', 'paid', 26170000, 0, 'MAN-664219', NULL, '{"mode":"manual"}', 'usr_staff_admin', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-14 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-14 days')),
  ('pay_demo_10', 'ord_demo_10', 'manual', 'refunded', 10700000, 10700000, 'MAN-519082', NULL, '{"mode":"manual"}', 'usr_staff_store_mgr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-19 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-18 days')),
  ('pay_demo_11', 'ord_demo_11', 'manual', 'failed', 9300000, 0, '', NULL, '{"expired":true}', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-23 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-23 days')),
  ('pay_demo_12', 'ord_demo_12', 'dev_mock', 'failed', 5050000, 0, 'MOCK-ERR-12', 'cb_demo_12', '{"dev_mock":true,"success":false}', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-27 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-27 days'));

INSERT OR IGNORE INTO order_events (id, order_id, event_type, from_status, to_status, note, actor_type, actor_id, created_at) VALUES
  ('oev_demo_01_1', 'ord_demo_01', 'order_created', NULL, 'pending_payment', 'سفارش ثبت و موجودی کالاها رزرو شد.', 'customer', 'cust_demo_2', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 hours')),
  ('oev_demo_01_2', 'ord_demo_01', 'manual_payment_confirmed', 'pending_payment', 'processing', 'تایید پرداخت دستی با کد پیگیری: MAN-884210', 'staff', 'usr_staff_store_mgr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours')),
  ('oev_demo_01_3', 'ord_demo_01', 'status_changed', 'processing', 'completed', 'مرسوله به تیپاکس تحویل داده شد.', 'staff', 'usr_staff_store_mgr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hours')),
  ('oev_demo_02_1', 'ord_demo_02', 'order_created', NULL, 'pending_payment', 'سفارش ثبت و موجودی کالاها رزرو شد.', 'customer', 'cust_demo_5', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 hours')),
  ('oev_demo_02_2', 'ord_demo_02', 'dev_mock_callback', 'pending_payment', 'processing', 'تایید پرداخت آزمایشی: MOCK-992104', 'system', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 hours')),
  ('oev_demo_03_1', 'ord_demo_03', 'order_created', NULL, 'pending_payment', 'سفارش ثبت و موجودی کالاها رزرو شد.', 'customer', 'cust_sample_1', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hours')),
  ('oev_demo_04_1', 'ord_demo_04', 'order_created', NULL, 'pending_payment', 'سفارش ثبت و موجودی کالاها رزرو شد.', 'customer', 'cust_demo_3', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('oev_demo_04_2', 'ord_demo_04', 'manual_payment_confirmed', 'pending_payment', 'processing', 'تایید پرداخت دستی با کد پیگیری: MAN-881092', 'staff', 'usr_staff_store_mgr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 hours')),
  ('oev_demo_04_3', 'ord_demo_04', 'manual_refund', 'processing', 'processing', 'بازپرداخت دستی مبلغ ۴,۲۰۰,۰۰۰ ریال — دلیل: کسری یک عدد ماگ از بسته', 'staff', 'usr_staff_store_mgr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 hours')),
  ('oev_demo_06_1', 'ord_demo_06', 'order_created', NULL, 'pending_payment', 'سفارش ثبت و موجودی کالاها رزرو شد.', 'customer', 'cust_demo_7', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 days')),
  ('oev_demo_06_2', 'ord_demo_06', 'status_changed', 'pending_payment', 'on_hold', 'در انتظار تایید واریز پایا از سوی بانک', 'staff', 'usr_staff_support', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days')),
  ('oev_demo_10_1', 'ord_demo_10', 'order_created', NULL, 'pending_payment', 'سفارش ثبت و موجودی کالاها رزرو شد.', 'customer', 'cust_demo_4', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-19 days')),
  ('oev_demo_10_2', 'ord_demo_10', 'manual_refund', 'processing', 'refunded', 'بازپرداخت کامل وجه به درخواست مشتری پیش از ارسال', 'staff', 'usr_staff_store_mgr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-18 days')),
  ('oev_demo_11_1', 'ord_demo_11', 'order_expired', 'pending_payment', 'cancelled', 'مهلت پرداخت سفارش به پایان رسید و موجودی آزاد شد.', 'system', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-23 days')),
  ('oev_demo_12_1', 'ord_demo_12', 'status_changed', 'pending_payment', 'failed', 'تراکنش پرداخت ناموفق بود و موجودی آزاد شد.', 'system', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-27 days'));

INSERT OR IGNORE INTO coupon_redemptions (id, coupon_id, customer_id, order_id, created_at) VALUES
  ('crd_demo_01', 'cpn_yalda_fixed', 'cust_demo_2', 'ord_demo_01', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 hours')),
  ('crd_demo_02', 'cpn_welcome', 'cust_sample_1', 'ord_demo_03', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hours')),
  ('crd_demo_03', 'cpn_freepost', 'cust_demo_6', 'ord_demo_05', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days')),
  ('crd_demo_04', 'cpn_yalda_fixed', 'cust_demo_4', 'ord_demo_07', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 days')),
  ('crd_demo_05', 'cpn_ceramic_vip', 'cust_sample_1', 'ord_demo_08', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days')),
  ('crd_demo_06', 'cpn_welcome', 'cust_demo_2', 'ord_demo_09', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-14 days'));

-- ============================================================================
-- 9. INVENTORY MOVEMENTS
-- ============================================================================
INSERT OR IGNORE INTO inventory_movements (id, product_id, variation_id, delta, before_qty, after_qty, reason, order_id, actor_type, actor_id, created_at) VALUES
  ('inv_demo_01', 'prd_leather_bag', NULL, 12, 0, 12, 'شارژ اولیه موجودی کارگاه چرم', NULL, 'staff', 'usr_staff_admin', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-22 days')),
  ('inv_demo_02', 'prd_ceramic_mug', 'var_mug_slate', 22, 0, 22, 'تحویل پخت جدید کوره شماره ۲', NULL, 'staff', 'usr_staff_store_mgr', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 days')),
  ('inv_demo_03', 'prd_ceramic_mug', 'var_mug_slate', -2, 22, 20, 'رزرو برای سفارش', 'ord_demo_11', 'customer', 'cust_demo_7', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-23 days')),
  ('inv_demo_04', 'prd_ceramic_mug', 'var_mug_slate', 2, 20, 22, 'آزادسازی موجودی پس از انقضای سفارش NV-1405-100111', 'ord_demo_11', 'system', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-23 days')),
  ('inv_demo_05', 'prd_ceramic_bowl_set', 'var_bowl_cream', 6, 0, 6, 'ورود سری جدید کاسه‌های کرم سنگی', NULL, 'staff', 'usr_staff_admin', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-18 days')),
  ('inv_demo_06', 'prd_brass_globe_lamp', NULL, 5, 0, 5, 'ثبت موجودی چراغ‌های برنجی بازرسی‌شده', NULL, 'staff', 'usr_staff_admin', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-15 days')),
  ('inv_demo_07', 'prd_brass_globe_lamp', NULL, -1, 5, 4, 'آسیب‌دیدگی حباب در انبارگردانی ماهانه', NULL, 'staff', 'usr_staff_warehouse', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-11 days')),
  ('inv_demo_08', 'prd_leather_bag', NULL, -1, 11, 10, 'رزرو برای سفارش', 'ord_demo_07', 'customer', 'cust_demo_4', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 days')),
  ('inv_demo_09', 'prd_ceramic_bowl_set', 'var_bowl_cream', -2, 4, 2, 'رزرو برای سفارش', 'ord_demo_06', 'customer', 'cust_demo_7', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 days')),
  ('inv_demo_10', 'prd_espresso_cup_duo', NULL, -2, 2, 0, 'رزرو برای سفارش', 'ord_demo_04', 'customer', 'cust_demo_3', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),
  ('inv_demo_11', 'prd_brass_globe_lamp', NULL, -1, 4, 3, 'رزرو برای سفارش', 'ord_demo_02', 'customer', 'cust_demo_5', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 hours')),
  ('inv_demo_12', 'prd_leather_bag', NULL, -1, 10, 9, 'رزرو برای سفارش', 'ord_demo_01', 'customer', 'cust_demo_2', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 hours'));

-- ============================================================================
-- 10. BLOG CATEGORIES, TAGS, POSTS, REVISIONS & COMMENTS
-- ============================================================================
INSERT OR IGNORE INTO blog_categories (id, name, slug, description, created_at) VALUES
  ('bcat_craft', 'روایت کارگاه', 'روایت-کارگاه', 'پشت صحنه ساخت، کوره و طراحی محصولات دست‌ساز', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')),
  ('bcat_guide', 'راهنمای خرید و نگهداری', 'راهنمای-نگهداری', 'نکات کاربردی مراقبت از سرامیک، چرم طبیعی و برنج', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')),
  ('bcat_decor', 'سبک زندگی و دکوراسیون', 'سبک-زندگی-دکوراسیون', 'ایده‌های چیدمان مینیمال برای خانه و میز کار', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-20 days')),
  ('bcat_news', 'اخبار فروشگاه', 'اخبار-فروشگاه', 'معرفی مجموعه‌های فصلی و همکاری با هنرمندان مستقل', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-15 days'));

INSERT OR IGNORE INTO blog_tags (id, name, slug, created_at) VALUES
  ('btag_ceramic', 'سفال و سرامیک', 'سفال-و-سرامیک', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')),
  ('btag_leather', 'چرم‌دوزی', 'چرم-دوزی', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-30 days')),
  ('btag_packaging', 'بسته‌بندی پایدار', 'بسته-بندی-پایدار', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-22 days')),
  ('btag_minimal', 'طراحی مینیمال', 'طراحی-مینیمال', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-18 days')),
  ('btag_coffee', 'فرهنگ قهوه', 'فرهنگ-قهوه', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-14 days'));

INSERT OR IGNORE INTO blog_posts (
  id, title, slug, excerpt, cover_media_id, content_json, content_html, status, published_at, author_id,
  meta_title, meta_description, canonical_url, og_image_id, reading_time_minutes, word_count, deleted_at, created_at, updated_at
) VALUES
  ('post_demo_1',
   'پشت صحنه پخت ماگ‌های سرامیکی در کارگاه نواشاپ',
   'پشت-صحنه-پخت-ماگ-سرامیکی',
   'نگاهی کوتاه به فرآیند انتخاب خاک، لعاب‌کاری مات و کنترل دمای ۱۲۰۰ درجه در کوره کارگاه.',
   COALESCE((SELECT id FROM media WHERE original_name LIKE 'sample_blog_craft%' LIMIT 1), 'med_demo_bowls'),
   '{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"از خاک خام تا لعاب مات در دمای ۱۲۰۰ درجه"}]},{"type":"paragraph","content":[{"type":"text","text":"هر ماگ سرامیکی در کارگاه ما طی سه مرحله چرخ‌کاری، خشک‌شدن تدریجی در هوای کارگاه و دو نوبت پخت دقیق آماده می‌شود تا بافتی یکدست و مقاوم برای نوشیدنی‌های گرم روزانه داشته باشد."}]},{"type":"blockquote","content":[{"type":"paragraph","content":[{"type":"text","text":"ظرف دست‌ساز تنها یک وسیله نیست؛ رد دست سازنده و آرامش کارگاه را به میز صبحانه می‌آورد."}]}]},{"type":"heading","attrs":{"level":3},"content":[{"type":"text","text":"چرا لعاب مات طبیعی انتخاب می‌کنیم؟"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"فاقد سرب و فلزات سنگین در تماس با نوشیدنی داغ"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"ایجاد حس لمس گرم و سنگی هنگام در دست گرفتن فنجان"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"مقاومت بالا در شستشوی روزمره و تغییر دما"}]}]}]}]}',
   '<h2>از خاک خام تا لعاب مات در دمای ۱۲۰۰ درجه</h2><p>هر ماگ سرامیکی در کارگاه ما طی سه مرحله چرخ‌کاری، خشک‌شدن تدریجی در هوای کارگاه و دو نوبت پخت دقیق آماده می‌شود تا بافتی یکدست و مقاوم برای نوشیدنی‌های گرم روزانه داشته باشد.</p><blockquote><p>ظرف دست‌ساز تنها یک وسیله نیست؛ رد دست سازنده و آرامش کارگاه را به میز صبحانه می‌آورد.</p></blockquote><h3>چرا لعاب مات طبیعی انتخاب می‌کنیم؟</h3><ul><li><p>فاقد سرب و فلزات سنگین در تماس با نوشیدنی داغ</p></li><li><p>ایجاد حس لمس گرم و سنگی هنگام در دست گرفتن فنجان</p></li><li><p>مقاومت بالا در شستشوی روزمره و تغییر دما</p></li></ul>',
   'published',
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 days'),
   COALESCE((SELECT owner_user_id FROM setup_state WHERE id = 1 AND owner_user_id IS NOT NULL), 'usr_staff_editor'),
   'پشت صحنه ساخت ماگ سرامیکی | مجله نواشاپ',
   'آشنایی با مراحل ساخت، لعاب‌کاری و پخت ظروف سرامیکی دست‌ساز در کارگاه.',
   '', NULL, 4, 185, NULL,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-14 days'),
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 days')),

  ('post_demo_2',
   'راهنمای کامل مراقبت و واکس‌زنی چرم طبیعی در چهار فصل',
   'راهنمای-مراقبت-چرم-طبیعی',
   'چگونه دوام و درخشش طبیعی کیف‌های چرم گاوی را بدون خشک‌شدن یا ترک‌خوردگی حفظ کنیم؟',
   'med_demo_wallet',
   '{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"چرم زنده است و نیاز به تنفس دارد"}]},{"type":"paragraph","content":[{"type":"text","text":"چرم فول‌گرین گیاهی‌دباغی با گذشت زمان پتینه زیبایی پیدا می‌کند؛ به شرط آن‌که در مجاورت مستقیم بخاری یا نور شدید آفتاب نگهداری نشود و هر شش ماه یک‌بار با کرم موم عسل تغذیه گردد."}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"پس از باران رطوبت سطحی را با دستمال نخی خشک کنید."}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"از کیسه‌های پارچه‌ای تنفس‌پذیر برای نگهداری در کمد استفاده نمایید."}]}]}]}]}',
   '<h2>چرم زنده است و نیاز به تنفس دارد</h2><p>چرم فول‌گرین گیاهی‌دباغی با گذشت زمان پتینه زیبایی پیدا می‌کند؛ به شرط آن‌که در مجاورت مستقیم بخاری یا نور شدید آفتاب نگهداری نشود و هر شش ماه یک‌بار با کرم موم عسل تغذیه گردد.</p><ul><li><p>پس از باران رطوبت سطحی را با دستمال نخی خشک کنید.</p></li><li><p>از کیسه‌های پارچه‌ای تنفس‌پذیر برای نگهداری در کمد استفاده نمایید.</p></li></ul>',
   'published',
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days'),
   'usr_staff_author',
   'نگهداری از چرم طبیعی دست‌دوز | مجله نواشاپ',
   'روش‌های اصولی تمیزکاری، واکس‌زنی و نگهداری کیف پول و کیف دوشی چرم طبیعی.',
   '', NULL, 3, 140, NULL,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-8 days'),
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')),

  ('post_demo_3',
   'چیدمان میز ناهارخوری با منسوجات دست‌بافت و ظروف خاکی',
   'چیدمان-میز-با-منسوجات-دست-بافت',
   'ترکیب رانرهای پنبه‌ای یزد با ظروف سرامیکی لعاب‌دار برای ایجاد فضایی گرم و دعوت‌کننده.',
   'med_demo_runner',
   '{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"هماهنگی بافت پارچه و سرامیک"}]},{"type":"paragraph","content":[{"type":"text","text":"استفاده از رنگ‌های خاکی، سبز مریم‌گلی و آجری در کنار چوب بلوط یا گردو تعادل بصری آرامی می‌سازد و حس صمیمیت بیشتری به میز شام می‌دهد."}]}]}',
   '<h2>هماهنگی بافت پارچه و سرامیک</h2><p>استفاده از رنگ‌های خاکی، سبز مریم‌گلی و آجری در کنار چوب بلوط یا گردو تعادل بصری آرامی می‌سازد و حس صمیمیت بیشتری به میز شام می‌دهد.</p>',
   'published',
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days'),
   'usr_staff_editor',
   'چیدمان میز با منسوجات دست‌بافت | نواشاپ',
   'ایده‌هایی ساده برای ست کردن رانر رومیزی سنتی با ظروف مدرن سرامیکی.',
   '', NULL, 2, 98, NULL,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days'),
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days')),

  ('post_demo_4',
   'نقش نورپردازی نقطه‌ای با حباب‌های اوپال در آرامش اتاق کار',
   'نقش-نورپردازی-نقطه-ای-اوپال',
   'مقاله زمان‌بندی‌شده: چرا دمای رنگ ۲۷۰۰ کلوین در چراغ‌های مطالعه خستگی چشم را کاهش می‌دهد؟',
   'med_demo_lamp',
   '{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"نور نرم و پخش‌شونده در ساعات عصر"}]},{"type":"paragraph","content":[{"type":"text","text":"شیشه سندبلاست‌شده اوپال درخشندگی خیره‌کننده لامپ را به نوری یکنواخت تبدیل می‌کند و سایه‌های تند روی میز کار را از بین می‌برد."}]}]}',
   '<h2>نور نرم و پخش‌شونده در ساعات عصر</h2><p>شیشه سندبلاست‌شده اوپال درخشندگی خیره‌کننده لامپ را به نوری یکنواخت تبدیل می‌کند و سایه‌های تند روی میز کار را از بین می‌برد.</p>',
   'scheduled',
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+3 days'),
   'usr_staff_editor',
   'نورپردازی نقطه‌ای با حباب اوپال',
   'بررسی علمی و زیبایی‌شناختی چراغ‌های رومیزی برنجی با شیشه مات.',
   '', NULL, 3, 125, NULL,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days'),
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days')),

  ('post_demo_5',
   'اصول بسته‌بندی ایمن و بدون پلاستیک برای ارسال پستی سرامیک',
   'اصول-بسته-بندی-ایمن-سرامیک',
   'چگونه مرسوله‌های شکستنی را با کاغذ شانه‌ای و مقوای بازیافتی تا سراسر کشور ارسال می‌کنیم؟',
   COALESCE((SELECT id FROM media WHERE original_name LIKE 'sample_blog_commerce%' LIMIT 1), 'med_demo_bowls'),
   '{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"بسته‌بندی پایدار بدون نایلون حباب‌دار"}]},{"type":"paragraph","content":[{"type":"text","text":"پیش‌نویس در حال تکمیل: در کارگاه بسته‌بندی نواشاپ از پوشال چوب، کاغذ کرافت شانه‌ای و جعبه‌های دولایه تقویت‌شده استفاده می‌کنیم تا ضمن حذف پلاستیک، نرخ سلامت مرسولات به بیش از ۹۹.۸ درصد برسد."}]}]}',
   '<h2>بسته‌بندی پایدار بدون نایلون حباب‌دار</h2><p>پیش‌نویس در حال تکمیل: در کارگاه بسته‌بندی نواشاپ از پوشال چوب، کاغذ کرافت شانه‌ای و جعبه‌های دولایه تقویت‌شده استفاده می‌کنیم تا ضمن حذف پلاستیک، نرخ سلامت مرسولات به بیش از ۹۹.۸ درصد برسد.</p>',
   'draft',
   NULL,
   'usr_staff_author',
   'بسته‌بندی ایمن و بدون پلاستیک',
   'تجربه نواشاپ در بسته‌بندی دوستدار محیط زیست برای ظروف شکستنی.',
   '', NULL, 2, 110, NULL,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 days'),
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 hours')),

  ('post_demo_6',
   'گزارش نمایشگاه پاییزه صنایع‌دستی ۱۴۰۴',
   'گزارش-نمایشگاه-پاییزه-۱۴۰۴',
   'مروری بر غرفه کارگاه نواشاپ و دیدار با مشتریان در رویداد سال گذشته.',
   'med_demo_bowls',
   '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"این مطلب مربوط به رویداد سال گذشته بوده و جهت نگهداری سوابق در بایگانی قرار گرفته است."}]}]}',
   '<p>این مطلب مربوط به رویداد سال گذشته بوده و جهت نگهداری سوابق در بایگانی قرار گرفته است.</p>',
   'archived',
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-90 days'),
   'usr_staff_editor',
   'گزارش نمایشگاه پاییزه',
   'بایگانی رویدادهای پیشین کارگاه.',
   '', NULL, 1, 45, NULL,
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-95 days'),
   strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-60 days'));

INSERT OR IGNORE INTO blog_post_categories (post_id, category_id) VALUES
  ('post_demo_1', 'bcat_craft'),
  ('post_demo_2', 'bcat_guide'),
  ('post_demo_3', 'bcat_decor'),
  ('post_demo_4', 'bcat_decor'),
  ('post_demo_5', 'bcat_craft'),
  ('post_demo_5', 'bcat_news'),
  ('post_demo_6', 'bcat_news');

INSERT OR IGNORE INTO blog_post_tags (post_id, tag_id) VALUES
  ('post_demo_1', 'btag_ceramic'),
  ('post_demo_1', 'btag_coffee'),
  ('post_demo_2', 'btag_leather'),
  ('post_demo_3', 'btag_minimal'),
  ('post_demo_4', 'btag_minimal'),
  ('post_demo_5', 'btag_packaging'),
  ('post_demo_5', 'btag_ceramic');

INSERT OR IGNORE INTO blog_post_revisions (id, post_id, title, excerpt, content_json, content_html, editor_id, created_at) VALUES
  ('rev_demo_1', 'post_demo_1', 'پشت صحنه پخت ماگ‌های سرامیکی (نسخه اولیه)', 'پیش‌نویس نخست مقاله معرفی مراحل کوره.', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"نسخه نخست مقاله پیش از افزودن بخش مزایای لعاب مات."}]}]}', '<p>نسخه نخست مقاله پیش از افزودن بخش مزایای لعاب مات.</p>', 'usr_staff_author', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-13 days')),
  ('rev_demo_2', 'post_demo_1', 'پشت صحنه پخت ماگ‌های سرامیکی در کارگاه نواشاپ', 'بازبینی نهایی توسط سردبیر پیش از انتشار.', '{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"از خاک خام تا لعاب مات در دمای ۱۲۰۰ درجه"}]},{"type":"paragraph","content":[{"type":"text","text":"بازبینی نهایی متن توسط سردبیر."}]}]}', '<h2>از خاک خام تا لعاب مات در دمای ۱۲۰۰ درجه</h2><p>بازبینی نهایی متن توسط سردبیر.</p>', 'usr_staff_editor', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 days')),
  ('rev_demo_3', 'post_demo_5', 'اصول بسته‌بندی ایمن سرامیک', 'ذخیره خودکار پیش‌نویس در ویرایشگر.', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"متن اولیه درباره حذف پلاستیک در بسته‌بندی مرسولات."}]}]}', '<p>متن اولیه درباره حذف پلاستیک در بسته‌بندی مرسولات.</p>', 'usr_staff_author', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 days'));

INSERT OR IGNORE INTO blog_comments (id, post_id, parent_id, customer_id, author_name, author_email, body, status, ip, created_at, updated_at) VALUES
  ('cmt_demo_1', 'post_demo_1', NULL, 'cust_sample_1', 'سارا محمدی', 'sara.mohammadi@example.com', 'من ماگ آبی سنگی را ماه گذشته سفارش دادم، نگهداشتن گرمای قهوه و بافت لعاب مات آن فوق‌العاده است.', 'approved', '185.120.11.42', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-9 days')),
  ('cmt_demo_2', 'post_demo_1', 'cmt_demo_1', NULL, 'پویا رادمنش', 'pouya.radmanesh@novashop.local', 'سپاس از همراهی و اعتماد شما سارا خانم! خوشحالیم که از کیفیت پخت کوره راضی هستید.', 'approved', '127.0.0.1', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-9 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-9 days')),
  ('cmt_demo_3', 'post_demo_2', NULL, 'cust_demo_2', 'امیرحسین رضایی', 'amir.rezaei@example.com', 'ممنون بابت راهنمای کاربردی واکس موم عسل. آیا کرم مراقبت چرم را هم جداگانه در فروشگاه عرضه می‌کنید؟', 'pending', '91.98.44.12', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 hours')),
  ('cmt_demo_4', 'post_demo_3', NULL, 'cust_demo_3', 'مریم ناصری', 'maryam.naseri@example.com', 'رنگ آجری این رانر با کاسه‌های کرم سنگی روی میز چوبی فوق‌العاده ست می‌شود. منتظر ابعاد بزرگ‌تر هم هستم.', 'pending', '5.160.202.8', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours')),
  ('cmt_demo_5', 'post_demo_1', NULL, NULL, 'نیما فرهادی', 'nima.farhadi@example.com', 'امکان بازدید حضوری از کارگاه سفالگری در آخر هفته‌ها هم وجود دارد؟', 'pending', '188.210.90.15', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-45 minutes'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-45 minutes')),
  ('cmt_demo_6', 'post_demo_2', NULL, 'cust_demo_6', 'پدرام موسوی', 'pedram.mousavi@example.com', 'کیف دوشی چرم را دو سال است استفاده می‌کنم و الان پتینه بسیار زیبایی گرفته است.', 'approved', '78.38.12.90', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 days')),
  ('cmt_demo_7', 'post_demo_1', NULL, NULL, 'تبلیغات ارزان', 'spam.bot@invalid.example', 'فروش ویژه فالوور و سئو تضمینی در ۲۴ ساعت از این لینک دیدن کنید.', 'spam', '45.142.19.10', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 days')),
  ('cmt_demo_8', 'post_demo_3', NULL, NULL, 'کاربر مهمان', 'guest.deleted@example.com', 'دیدگاه تکراری ارسال‌شده با خطای شبکه.', 'trash', '109.125.77.2', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-3 days'));

-- ============================================================================
-- 11. AUDIT LOGS (for Audit Trail page)
-- ============================================================================
INSERT OR IGNORE INTO audit_logs (id, actor_type, actor_id, actor_email, action, resource_type, resource_id, ip, request_id, diff_json, created_at) VALUES
  ('aud_demo_01', 'staff', 'usr_staff_admin', 'mehrdad.kazemi@novashop.local', 'auth.login', 'session', 'usr_staff_admin', '185.143.232.10', 'req-demo-1001', '{"user_agent":"Mozilla/5.0"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 days')),
  ('aud_demo_02', 'staff', 'usr_staff_admin', 'mehrdad.kazemi@novashop.local', 'products.created', 'product', 'prd_brass_globe_lamp', '185.143.232.10', 'req-demo-1002', '{"name":"چراغ رومیزی برنجی حباب اوپال","sku":"LMP-BRS-04"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-11 days')),
  ('aud_demo_03', 'staff', 'usr_staff_admin', 'mehrdad.kazemi@novashop.local', 'roles.created', 'role', 'role_warehouse_operator', '185.143.232.10', 'req-demo-1003', '{"slug":"warehouse_operator","permissions_count":7}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-10 days')),
  ('aud_demo_04', 'staff', 'usr_staff_warehouse', 'reza.falahi@novashop.local', 'inventory.adjusted', 'product', 'prd_brass_globe_lamp', '5.120.44.81', 'req-demo-1004', '{"before_qty":5,"after_qty":4,"delta":-1,"reason":"آسیب‌دیدگی حباب در انبارگردانی ماهانه"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-9 days')),
  ('aud_demo_05', 'staff', 'usr_staff_admin', 'mehrdad.kazemi@novashop.local', 'users.updated', 'user', 'usr_staff_warehouse', '185.143.232.10', 'req-demo-1005', '{"is_active":false}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-8 days')),
  ('aud_demo_06', 'staff', 'usr_staff_editor', 'pouya.radmanesh@novashop.local', 'blog.published', 'blog_post', 'post_demo_2', '2.180.19.55', 'req-demo-1006', '{"title":"راهنمای کامل مراقبت و واکس‌زنی چرم طبیعی در چهار فصل"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')),
  ('aud_demo_07', 'staff', 'usr_staff_store_mgr', 'niloufar.sharifi@novashop.local', 'coupons.created', 'coupon', 'cpn_ceramic_vip', '91.99.104.22', 'req-demo-1007', '{"code":"VIPCERAMIC","discount_type":"percent","amount":15}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-6 days')),
  ('aud_demo_08', 'staff', 'usr_staff_store_mgr', 'niloufar.sharifi@novashop.local', 'orders.manual_refund', 'order', 'ord_demo_10', '91.99.104.22', 'req-demo-1008', '{"amount_rial":10700000,"total_refunded_rial":10700000,"reason":"عودت کامل وجه پیش از ارسال"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 days')),
  ('aud_demo_09', 'staff', NULL, 'unknown.attempt@example.com', 'auth.login_failed', 'user', NULL, '194.5.175.33', 'req-demo-1009', '{"attempts":3}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-4 days')),
  ('aud_demo_10', 'staff', 'usr_staff_store_mgr', 'niloufar.sharifi@novashop.local', 'orders.manual_refund', 'order', 'ord_demo_04', '91.99.104.22', 'req-demo-1010', '{"amount_rial":4200000,"total_refunded_rial":4200000,"reason":"کسری یک عدد ماگ از بسته"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-12 hours')),
  ('aud_demo_11', 'staff', 'usr_staff_store_mgr', 'niloufar.sharifi@novashop.local', 'orders.manual_payment_confirmed', 'order', 'ord_demo_01', '91.99.104.22', 'req-demo-1011', '{"reference_code":"MAN-884210","amount_rial":34900000}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours')),
  ('aud_demo_12', 'staff', 'usr_staff_store_mgr', 'niloufar.sharifi@novashop.local', 'orders.status_changed', 'order', 'ord_demo_01', '91.99.104.22', 'req-demo-1012', '{"from":"processing","to":"completed","note":"تحویل به تیپاکس"}', strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 hours'));

-- ============================================================================
-- 12. STORE CONVERSION FUNNEL EVENTS (Product View -> Cart -> Checkout -> Paid)
-- ============================================================================
INSERT OR IGNORE INTO store_funnel_events (id, session_key, customer_id, stage, product_id, order_id, meta_json, created_at)
WITH RECURSIVE cnt(n) AS (
  SELECT 1
  UNION ALL
  SELECT n + 1 FROM cnt WHERE n < 240
)
SELECT
  printf('fnl_demo_pv_%03d', n),
  printf('sess_demo_%03d', ((n - 1) % 120) + 1),
  CASE WHEN n % 3 = 0 THEN 'cust_sample_1' WHEN n % 5 = 0 THEN 'cust_demo_2' ELSE NULL END,
  'product_view',
  CASE (n % 6)
    WHEN 0 THEN 'prd_ceramic_mug'
    WHEN 1 THEN 'prd_leather_bag'
    WHEN 2 THEN 'prd_ceramic_bowl_set'
    WHEN 3 THEN 'prd_brass_globe_lamp'
    WHEN 4 THEN 'prd_leather_wallet_set'
    ELSE 'prd_woven_runner'
  END,
  NULL,
  '{"source":"seed"}',
  CASE
    WHEN n <= 32 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now', printf('-%d minutes', n * 10))
    WHEN n <= 90 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now', printf('-%d days', ((n - 32) % 6) + 1))
    WHEN n <= 160 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now', printf('-%d days', ((n - 90) % 24) + 7))
    ELSE strftime('%Y-%m-%dT%H:%M:%fZ', 'now', printf('-%d days', ((n - 160) % 140) + 32))
  END
FROM cnt;

INSERT OR IGNORE INTO store_funnel_events (id, session_key, customer_id, stage, product_id, order_id, meta_json, created_at)
WITH RECURSIVE cnt(n) AS (
  SELECT 1
  UNION ALL
  SELECT n + 1 FROM cnt WHERE n < 96
)
SELECT
  printf('fnl_demo_atc_%03d', n),
  printf('sess_demo_%03d', ((n - 1) % 80) + 1),
  CASE WHEN n % 2 = 0 THEN 'cust_sample_1' ELSE 'cust_demo_3' END,
  'add_to_cart',
  CASE (n % 5)
    WHEN 0 THEN 'prd_ceramic_mug'
    WHEN 1 THEN 'prd_leather_bag'
    WHEN 2 THEN 'prd_ceramic_bowl_set'
    WHEN 3 THEN 'prd_brass_globe_lamp'
    ELSE 'prd_leather_wallet_set'
  END,
  NULL,
  '{"source":"seed"}',
  CASE
    WHEN n <= 14 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now', printf('-%d minutes', n * 15))
    WHEN n <= 36 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now', printf('-%d days', ((n - 14) % 6) + 1))
    WHEN n <= 62 THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now', printf('-%d days', ((n - 36) % 24) + 7))
    ELSE strftime('%Y-%m-%dT%H:%M:%fZ', 'now', printf('-%d days', ((n - 62) % 140) + 32))
  END
FROM cnt;

