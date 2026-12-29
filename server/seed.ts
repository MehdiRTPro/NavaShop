import fs from 'node:fs';
import path from 'node:path';
import type { Clock } from './internal/platform/clock.ts';
import type { AppConfig } from './internal/platform/config.ts';
import { hashPassword } from './internal/platform/crypto.ts';
import type { AppDatabase } from './internal/platform/db.ts';
import { newId } from './internal/platform/idgen.ts';
import { renderAndSanitizeTiptap } from './internal/modules/blog/tiptapRenderer.ts';

function registerLocalImageAsMedia(
  db: AppDatabase,
  uploadDir: string,
  srcRelPath: string,
  altText: string,
  nowIso: string,
): string | null {
  const fullSrc = path.resolve(process.cwd(), srcRelPath);
  if (!fs.existsSync(fullSrc)) return null;
  fs.mkdirSync(uploadDir, { recursive: true });
  const bytes = fs.readFileSync(fullSrc);
  const id = newId('med');
  const key = `${id}.jpg`;
  fs.writeFileSync(path.join(uploadDir, key), bytes);
  db.run(
    `INSERT INTO media (id, filename, original_name, mime_type, size_bytes, width, height, storage_key, alt_text, caption, uploaded_by, created_at)
     VALUES (?, ?, ?, 'image/jpeg', ?, 1024, 1024, ?, ?, '', NULL, ?)`,
    id, key, path.basename(srcRelPath), bytes.length, key, altText, nowIso,
  );
  return id;
}

/**
 * Seeds development catalog, shipping zones, coupons, sample customer, and sample blog data.
 * NEVER creates a default staff/owner password!
 */
export function seedDevelopmentCatalog(db: AppDatabase, config: AppConfig, clock: Clock): boolean {
  const existingProducts = db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM products')?.cnt ?? 0;
  if (existingProducts > 0) {
    const hasDemoOrders = db.get<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM orders WHERE id = 'ord_demo_01'")?.cnt ?? 0;
    const hasFunnelEvents = db.get<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM store_funnel_events')?.cnt ?? 0;
    if (hasDemoOrders > 0 && hasFunnelEvents === 0) {
      seedMockDataFromSql(db, config);
    }
    return false;
  }

  const nowIso = clock.nowIso();

  // Copy local generated images into media storage
  const mugImgId = registerLocalImageAsMedia(db, config.uploadDir, 'src/assets/images/sample_ceramic_mug_1797339704536.jpg', 'ماگ سرامیکی دست‌ساز لعاب آبی', nowIso);
  const bagImgId = registerLocalImageAsMedia(db, config.uploadDir, 'src/assets/images/sample_leather_bag_1797339704884.jpg', 'کیف دوشی چرم طبیعی قهوه‌ای', nowIso);
  const craftImgId = registerLocalImageAsMedia(db, config.uploadDir, 'src/assets/images/sample_blog_craft_1797339706383.jpg', 'کارگاه سفالگری و سرامیک دست‌ساز', nowIso);
  const studioImgId = registerLocalImageAsMedia(db, config.uploadDir, 'src/assets/images/sample_blog_commerce_1797339706581.jpg', 'بسته‌بندی مینیمال محصولات', nowIso);

  // Categories
  const catHome = 'cat_home_ceramic';
  const catLeather = 'cat_leather_goods';
  db.run(
    `INSERT OR IGNORE INTO product_categories (id, name, slug, parent_id, description, image_media_id, sort_order, created_at) VALUES
     (?, 'ظروف سرامیکی و دست‌ساز', 'ظروف-سرامیکی', NULL, 'ظروف سرامیکی پخته‌شده در کوره با لعاب مات', ?, 1, ?),
     (?, 'کیف و محصولات چرمی', 'محصولات-چرمی', NULL, 'چرم طبیعی دست‌دوز با دوام بالا', ?, 2, ?)`,
    catHome, mugImgId, nowIso,
    catLeather, bagImgId, nowIso,
  );

  // Attributes
  db.run(`INSERT OR IGNORE INTO attributes (id, name, slug, created_at) VALUES ('attr_color', 'رنگ', 'color', ?), ('attr_size', 'سایز', 'size', ?)`, nowIso, nowIso);
  db.run(
    `INSERT OR IGNORE INTO attribute_terms (id, attribute_id, name, slug) VALUES
     ('term_slate', 'attr_color', 'آبی سنگی', 'slate-blue'),
     ('term_sand', 'attr_color', 'خاکی روشن', 'sand'),
     ('term_cognac', 'attr_color', 'قهوه‌ای کنیاکی', 'cognac')`,
  );

  // Products (Simple + Variable)
  const mugId = 'prd_ceramic_mug';
  db.run(
    `INSERT INTO products (
      id, product_type, name, slug, sku, short_description, description, status,
      regular_price_rial, sale_price_rial, featured_media_id, manage_stock, stock_qty,
      backorder_policy, low_stock_threshold, weight_grams, tax_class_id, shipping_class_id,
      tags_json, meta_title, meta_description, created_at, updated_at
    ) VALUES (?, 'variable', 'ماگ سرامیکی دست‌ساز سری کوره', 'ماگ-سرامیکی-دست-ساز', 'MUG-ART-01',
      'ماگ ۳۰۰ میلی‌لیتری با لعاب مات و بدنه سنگین مقاوم در برابر حرارت',
      'این ماگ به صورت دست‌ساز روی چرخ سفالگری شکل داده شده و در دمای ۱۲۰۰ درجه پخته شده است.',
      'published', 4800000, 4200000, ?, 0, 0, 'no', 5, 380, 'tax_standard', 'ship_class_standard',
      '["سرامیک","دست‌ساز","قهوه"]', 'ماگ سرامیکی دست‌ساز | نواشاپ', 'خرید ماگ سرامیکی لعاب مات دست‌ساز', ?, ?)`,
    mugId, mugImgId, nowIso, nowIso,
  );
  db.run(`INSERT OR IGNORE INTO product_category_links (product_id, category_id) VALUES (?, ?)`, mugId, catHome);
  db.run(
    `INSERT INTO product_variations (
      id, product_id, sku, attributes_json, regular_price_rial, sale_price_rial,
      manage_stock, stock_qty, backorder_policy, weight_grams, image_media_id, is_active, created_at, updated_at
    ) VALUES
     ('var_mug_slate', ?, 'MUG-ART-01-SLATE', '{"رنگ":"آبی سنگی"}', 4800000, 4200000, 1, 18, 'no', 380, ?, 1, ?, ?),
     ('var_mug_sand', ?, 'MUG-ART-01-SAND', '{"رنگ":"خاکی روشن"}', 4800000, NULL, 1, 4, 'no', 380, ?, 1, ?, ?)`,
    mugId, mugImgId, nowIso, nowIso,
    mugId, mugImgId, nowIso, nowIso,
  );

  const bagId = 'prd_leather_bag';
  db.run(
    `INSERT INTO products (
      id, product_type, name, slug, sku, short_description, description, status,
      regular_price_rial, sale_price_rial, featured_media_id, manage_stock, stock_qty,
      backorder_policy, low_stock_threshold, weight_grams, tax_class_id, shipping_class_id,
      tags_json, meta_title, meta_description, created_at, updated_at
    ) VALUES (?, 'simple', 'کیف دوشی چرم طبیعی دست‌دوز', 'کیف-دوشی-چرم-طبیعی', 'BAG-LTR-09',
      'ساخته شده از چرم گاوی فول‌گرین با یراق‌آلات برنجی آنتیک',
      'مناسب حمل لپ‌تاپ ۱۴ اینچ و اسناد روزانه با دوخت موم‌زده بسیار مقاوم.',
      'published', 38500000, NULL, ?, 1, 9, 'no', 3, 1150, 'tax_standard', 'ship_class_heavy',
      '["چرم طبیعی","کیف دوشی","دست‌دوز"]', 'کیف دوشی چرم طبیعی | نواشاپ', 'خرید کیف دوشی چرم طبیعی دست‌دوز', ?, ?)`,
    bagId, bagImgId, nowIso, nowIso,
  );
  db.run(`INSERT OR IGNORE INTO product_category_links (product_id, category_id) VALUES (?, ?)`, bagId, catLeather);

  // Shipping Zones & Methods
  db.run(
    `INSERT OR IGNORE INTO shipping_zones (id, name, provinces_json, cities_json, sort_order, is_active, created_at) VALUES
     ('zone_tehran', 'تهران بزرگ', '["تهران"]', '["تهران"]', 1, 1, ?),
     ('zone_iran', 'سراسر ایران', '[]', '[]', 2, 1, ?)`,
    nowIso, nowIso,
  );
  db.run(
    `INSERT OR IGNORE INTO shipping_methods (id, zone_id, title, method_type, base_cost_rial, free_threshold_rial, per_kg_cost_rial, class_surcharges_json, is_active, created_at) VALUES
     ('sm_tehran_courier', 'zone_tehran', 'پیک اختصاصی تهران (ارسال رایگان بالای ۵ میلیون تومان)', 'free_above_threshold', 850000, 50000000, 0, '{"ship_class_heavy":200000}', 1, ?),
     ('sm_tehran_pickup', 'zone_tehran', 'تحویل حضوری از کارگاه', 'local_pickup', 0, NULL, 0, '{}', 1, ?),
     ('sm_iran_post', 'zone_iran', 'پست پیشتاز وزنی سراسر کشور', 'weight_based', 650000, NULL, 250000, '{"ship_class_heavy":300000}', 1, ?)`,
    nowIso, nowIso, nowIso,
  );

  // Sample Coupon
  db.run(
    `INSERT OR IGNORE INTO coupons (id, code, discount_type, amount, usage_limit, usage_count, per_customer_limit, min_cart_total_rial, is_active, created_at)
     VALUES ('cpn_welcome', 'KHOSH10', 'percent', 10, 200, 0, 2, 2000000, 1, ?)`,
    nowIso,
  );

  // Sample Customer + Order (only if an owner exists or standalone customer)
  const custId = 'cust_sample_1';
  db.run(
    `INSERT OR IGNORE INTO customers (id, full_name, email, phone, password_hash, is_active, notes, failed_login_attempts, created_at, updated_at)
     VALUES (?, 'سارا محمدی', 'sara.mohammadi@example.com', '09123456789', ?, 1, 'مشتری نمونه جهت آزمایش بخش سفارش‌ها و گزارش‌ها', 0, ?, ?)`,
    custId, hashPassword('SampleCust123!'), nowIso, nowIso,
  );
  db.run(
    `INSERT OR IGNORE INTO customer_addresses (id, customer_id, label, recipient_name, province, city, address_line, postal_code, phone, is_default, created_at)
     VALUES ('addr_sample_1', ?, 'محل کار', 'سارا محمدی', 'تهران', 'تهران', 'خیابان کریم‌خان زند، پلاک ۴۲، طبقه سوم', '1584736111', '09123456789', 1, ?)`,
    custId, nowIso,
  );

  // Blog Category & Tags & Posts (only if a user exists to be author; otherwise attached on first setup or skipped safely)
  db.run(
    `INSERT OR IGNORE INTO blog_categories (id, name, slug, description, created_at) VALUES
     ('bcat_craft', 'روایت کارگاه', 'روایت-کارگاه', 'پشت صحنه ساخت و طراحی محصولات دست‌ساز', ?),
     ('bcat_guide', 'راهنمای خرید و نگهداری', 'راهنمای-نگهداری', 'نکات کاربردی مراقبت از سرامیک و چرم', ?)`,
    nowIso, nowIso,
  );
  db.run(
    `INSERT OR IGNORE INTO blog_tags (id, name, slug, created_at) VALUES
     ('btag_ceramic', 'سفال و سرامیک', 'سفال-و-سرامیک', ?),
     ('btag_leather', 'چرم‌دوزی', 'چرم-دوزی', ?)`,
    nowIso, nowIso,
  );

  const owner = db.get<{ id: string }>('SELECT id FROM users ORDER BY created_at ASC LIMIT 1');
  if (owner) {
    const doc1 = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'از خاک خام تا لعاب مات در دمای ۱۲۰۰ درجه' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'هر ماگ سرامیکی در کارگاه ما طی سه مرحله چرخ‌کاری، خشک‌شدن تدریجی و دو نوبت پخت در کوره آماده می‌شود تا بافتی یکدست و مقاوم برای نوشیدنی‌های گرم روزانه داشته باشد.' }] },
        { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ظرف دست‌ساز تنها یک وسیله نیست؛ رد دست سازنده و آرامش کارگاه را به میز صبحانه می‌آورد.' }] }] },
      ],
    };
    const r1 = renderAndSanitizeTiptap(doc1);
    db.run(
      `INSERT OR IGNORE INTO blog_posts (
        id, title, slug, excerpt, cover_media_id, content_json, content_html, status, published_at, author_id,
        meta_title, meta_description, reading_time_minutes, word_count, created_at, updated_at
      ) VALUES ('post_sample_1', 'پشت صحنه پخت ماگ‌های سرامیکی در کارگاه نواشاپ', 'پشت-صحنه-ماگ-سرامیکی',
        'نگاهی کوتاه به فرآیند انتخاب خاک، لعاب‌کاری مات و کنترل دمای کوره برای ظروف روزمره.',
        ?, ?, ?, 'published', ?, ?, 'پشت صحنه ساخت ماگ سرامیکی', 'آشنایی با مراحل ساخت ظروف سرامیکی دست‌ساز', ?, ?, ?, ?)`,
      craftImgId, JSON.stringify(doc1), r1.html, nowIso, owner.id, r1.readingTimeMinutes, r1.wordCount, nowIso, nowIso,
    );
    db.run(`INSERT OR IGNORE INTO blog_post_categories (post_id, category_id) VALUES ('post_sample_1', 'bcat_craft')`);
    db.run(`INSERT OR IGNORE INTO blog_post_tags (post_id, tag_id) VALUES ('post_sample_1', 'btag_ceramic')`);

    const doc2 = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'بسته‌بندی پایدار بدون پلاستیک‌های یک‌بارمصرف' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'در ارسال سفارش‌های شکستنی و محصولات چرمی از جعبه‌های کرافت بازیافتی و محافظ‌های کاغذی شانه‌ای استفاده می‌کنیم تا امنیت مرسوله هم‌زمان با حفظ محیط زیست تضمین شود.' }] },
      ],
    };
    const r2 = renderAndSanitizeTiptap(doc2);
    db.run(
      `INSERT OR IGNORE INTO blog_posts (
        id, title, slug, excerpt, cover_media_id, content_json, content_html, status, published_at, author_id,
        meta_title, meta_description, reading_time_minutes, word_count, created_at, updated_at
      ) VALUES ('post_sample_2', 'اصول بسته‌بندی ایمن برای ارسال پستی ظروف سرامیکی', 'اصول-بسته-بندی-ایمن',
        'چگونه مرسوله‌های حساس را بدون آسیب تا سراسر کشور ارسال می‌کنیم؟',
        ?, ?, ?, 'draft', NULL, ?, 'اصول بسته‌بندی ایمن', 'استاندارد بسته‌بندی کارگاهی نواشاپ', ?, ?, ?, ?)`,
      studioImgId, JSON.stringify(doc2), r2.html, owner.id, r2.readingTimeMinutes, r2.wordCount, nowIso, nowIso,
    );
  }

  seedMockDataFromSql(db, config);

  return true;
}

const DEMO_MEDIA_FILES: Array<{ srcRelPath: string; targetFilename: string }> = [
  { srcRelPath: 'src/assets/images/sample_ceramic_bowls_1797416737647.jpg', targetFilename: 'med_demo_bowls.jpg' },
  { srcRelPath: 'src/assets/images/sample_brass_lamp_1797416738125.jpg', targetFilename: 'med_demo_lamp.jpg' },
  { srcRelPath: 'src/assets/images/sample_leather_wallet_1797416739428.jpg', targetFilename: 'med_demo_wallet.jpg' },
  { srcRelPath: 'src/assets/images/sample_woven_runner_1797416737319.jpg', targetFilename: 'med_demo_runner.jpg' },
];

export function seedMockDataFromSql(
  db: AppDatabase,
  config: AppConfig,
  sqlFilePath = path.resolve(process.cwd(), 'seeds/mock_data.sql'),
): boolean {
  if (!fs.existsSync(sqlFilePath)) return false;

  fs.mkdirSync(config.uploadDir, { recursive: true });
  for (const item of DEMO_MEDIA_FILES) {
    const src = path.resolve(process.cwd(), item.srcRelPath);
    const dest = path.join(config.uploadDir, item.targetFilename);
    if (fs.existsSync(src) && !fs.existsSync(dest)) {
      fs.copyFileSync(src, dest);
    }
  }

  const sql = fs.readFileSync(sqlFilePath, 'utf8');
  db.withTx(() => {
    db.exec(sql);
  });
  return true;
}

