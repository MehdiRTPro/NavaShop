-- 002_seed_rbac.sql
-- Seed granular permissions, 9 default system roles, default settings, and baseline tax/shipping classes.

INSERT OR IGNORE INTO permissions (code, module, description) VALUES
  ('dashboard.view', 'reports', 'مشاهده داشبورد و شاخص‌های کلیدی'),
  ('products.view', 'products', 'مشاهده لیست و جزئیات محصولات'),
  ('products.create', 'products', 'ایجاد محصول جدید'),
  ('products.update', 'products', 'ویرایش محصولات'),
  ('products.delete', 'products', 'حذف محصولات'),
  ('products.publish', 'products', 'انتشار یا بایگانی محصولات'),
  ('inventory.view', 'inventory', 'مشاهده موجودی و تاریخچه انبار'),
  ('inventory.adjust', 'inventory', 'ثبت تعدیل دستی موجودی انبار'),
  ('categories.manage', 'categories', 'مدیریت دسته‌بندی‌های فروشگاه'),
  ('attributes.manage', 'attributes', 'مدیریت ویژگی‌ها و مقادیر محصولات'),
  ('orders.view', 'orders', 'مشاهده سفارش‌ها و فاکتورها'),
  ('orders.update', 'orders', 'تغییر وضعیت سفارش و ثبت یادداشت'),
  ('orders.cancel', 'orders', 'لغو سفارش و آزادسازی موجودی'),
  ('orders.refund', 'orders', 'ثبت بازپرداخت دستی سفارش'),
  ('payments.manage', 'payments', 'ثبت و تایید پرداخت دستی سفارش'),
  ('customers.view', 'customers', 'مشاهده لیست و پروفایل مشتریان'),
  ('customers.update', 'customers', 'ویرایش اطلاعات و یادداشت مشتریان'),
  ('coupons.manage', 'coupons', 'مدیریت کدهای تخفیف'),
  ('shipping.manage', 'shipping', 'مدیریت مناطق و روش‌های ارسال'),
  ('tax.manage', 'tax', 'مدیریت کلاس‌ها و نرخ‌های مالیات'),
  ('blog.view', 'blog', 'مشاهده نوشته‌های وبلاگ'),
  ('blog.create', 'blog', 'ایجاد پیش‌نویس نوشته'),
  ('blog.update_own', 'blog', 'ویرایش نوشته‌های خود کاربر'),
  ('blog.update_any', 'blog', 'ویرایش نوشته‌های همه نویسندگان'),
  ('blog.publish', 'blog', 'انتشار و زمان‌بندی نوشته‌ها'),
  ('blog.delete', 'blog', 'حذف نوشته‌های وبلاگ'),
  ('blog.taxonomy_manage', 'blog', 'مدیریت دسته‌بندی‌ها و برچسب‌های وبلاگ'),
  ('blog.comments_moderate', 'blog', 'مدیریت و تایید دیدگاه‌های وبلاگ'),
  ('media.view', 'media', 'مشاهده کتابخانه رسانه'),
  ('media.upload', 'media', 'بارگذاری فایل و تصویر در کتابخانه رسانه'),
  ('media.delete', 'media', 'حذف فایل‌ها از کتابخانه رسانه'),
  ('reports.view', 'reports', 'مشاهده گزارش‌های فروش و خروجی CSV'),
  ('settings.view', 'settings', 'مشاهده تنظیمات فروشگاه'),
  ('settings.update', 'settings', 'تغییر تنظیمات فروشگاه'),
  ('users.view', 'users', 'مشاهده لیست کارکنان'),
  ('users.create', 'users', 'ایجاد کاربر جدید پنل'),
  ('users.update', 'users', 'ویرایش و غیرفعال‌سازی کارکنان'),
  ('users.delete', 'users', 'حذف کاربران پنل'),
  ('users.assign_roles', 'users', 'تخصیص نقش به کاربران'),
  ('roles.manage', 'rbac', 'ایجاد، ویرایش و حذف نقش‌ها و دسترسی‌ها'),
  ('audit.view', 'audit', 'مشاهده گزارش ممیزی و رویدادهای امنیتی');

INSERT OR IGNORE INTO roles (id, slug, name, description, is_system, created_at) VALUES
  ('role_owner', 'owner', 'مالک', 'دسترسی کامل و غیرقابل حذف به تمام بخش‌های سیستم', 1, '2026-01-01T00:00:00.000Z'),
  ('role_admin', 'admin', 'مدیر کل', 'مدیریت کامل فروشگاه، وبلاگ، کاربران و تنظیمات', 1, '2026-01-01T00:00:00.000Z'),
  ('role_store_manager', 'store_manager', 'مدیر فروشگاه', 'مدیریت محصولات، سفارش‌ها، مشتریان، تخفیف‌ها و ارسال', 1, '2026-01-01T00:00:00.000Z'),
  ('role_product_manager', 'product_manager', 'مدیر محصولات', 'مدیریت کاتالوگ محصولات، دسته‌ها، ویژگی‌ها و انبار', 1, '2026-01-01T00:00:00.000Z'),
  ('role_order_manager', 'order_manager', 'مدیر سفارش‌ها', 'پردازش سفارش‌ها، پرداخت دستی، ارسال و بازپرداخت', 1, '2026-01-01T00:00:00.000Z'),
  ('role_blog_author', 'blog_author', 'نویسنده وبلاگ', 'ایجاد و ویرایش نوشته‌های خود و مشاهده رسانه', 1, '2026-01-01T00:00:00.000Z'),
  ('role_blog_editor', 'blog_editor', 'سردبیر وبلاگ', 'مدیریت کامل وبلاگ، انتشار، دسته‌بندی و دیدگاه‌ها', 1, '2026-01-01T00:00:00.000Z'),
  ('role_customer_support', 'customer_support', 'پشتیبانی مشتریان', 'مشاهده سفارش‌ها، مشتریان و مدیریت دیدگاه‌ها', 1, '2026-01-01T00:00:00.000Z'),
  ('role_analyst', 'analyst', 'تحلیلگر فقط‌خواندنی', 'مشاهده گزارش‌ها، داشبورد، سفارش‌ها و محصولات بدون امکان تغییر', 1, '2026-01-01T00:00:00.000Z');

-- Owner gets every permission
INSERT OR IGNORE INTO role_permissions (role_id, permission_code)
SELECT 'role_owner', code FROM permissions;

-- Admin gets every permission except deleting owner (enforced in service)
INSERT OR IGNORE INTO role_permissions (role_id, permission_code)
SELECT 'role_admin', code FROM permissions;

-- Store Manager
INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES
  ('role_store_manager', 'dashboard.view'),
  ('role_store_manager', 'products.view'), ('role_store_manager', 'products.create'), ('role_store_manager', 'products.update'), ('role_store_manager', 'products.delete'), ('role_store_manager', 'products.publish'),
  ('role_store_manager', 'inventory.view'), ('role_store_manager', 'inventory.adjust'),
  ('role_store_manager', 'categories.manage'), ('role_store_manager', 'attributes.manage'),
  ('role_store_manager', 'orders.view'), ('role_store_manager', 'orders.update'), ('role_store_manager', 'orders.cancel'), ('role_store_manager', 'orders.refund'), ('role_store_manager', 'payments.manage'),
  ('role_store_manager', 'customers.view'), ('role_store_manager', 'customers.update'),
  ('role_store_manager', 'coupons.manage'), ('role_store_manager', 'shipping.manage'), ('role_store_manager', 'tax.manage'),
  ('role_store_manager', 'media.view'), ('role_store_manager', 'media.upload'),
  ('role_store_manager', 'reports.view'), ('role_store_manager', 'settings.view');

-- Product Manager
INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES
  ('role_product_manager', 'dashboard.view'),
  ('role_product_manager', 'products.view'), ('role_product_manager', 'products.create'), ('role_product_manager', 'products.update'), ('role_product_manager', 'products.publish'),
  ('role_product_manager', 'inventory.view'), ('role_product_manager', 'inventory.adjust'),
  ('role_product_manager', 'categories.manage'), ('role_product_manager', 'attributes.manage'),
  ('role_product_manager', 'media.view'), ('role_product_manager', 'media.upload');

-- Order Manager
INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES
  ('role_order_manager', 'dashboard.view'),
  ('role_order_manager', 'orders.view'), ('role_order_manager', 'orders.update'), ('role_order_manager', 'orders.cancel'), ('role_order_manager', 'orders.refund'), ('role_order_manager', 'payments.manage'),
  ('role_order_manager', 'customers.view'), ('role_order_manager', 'shipping.manage'),
  ('role_order_manager', 'products.view'), ('role_order_manager', 'inventory.view'),
  ('role_order_manager', 'reports.view');

-- Blog Author (own posts only)
INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES
  ('role_blog_author', 'dashboard.view'),
  ('role_blog_author', 'blog.view'), ('role_blog_author', 'blog.create'), ('role_blog_author', 'blog.update_own'),
  ('role_blog_author', 'media.view'), ('role_blog_author', 'media.upload');

-- Blog Editor
INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES
  ('role_blog_editor', 'dashboard.view'),
  ('role_blog_editor', 'blog.view'), ('role_blog_editor', 'blog.create'), ('role_blog_editor', 'blog.update_own'), ('role_blog_editor', 'blog.update_any'),
  ('role_blog_editor', 'blog.publish'), ('role_blog_editor', 'blog.delete'), ('role_blog_editor', 'blog.taxonomy_manage'), ('role_blog_editor', 'blog.comments_moderate'),
  ('role_blog_editor', 'media.view'), ('role_blog_editor', 'media.upload'), ('role_blog_editor', 'media.delete');

-- Customer Support
INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES
  ('role_customer_support', 'dashboard.view'),
  ('role_customer_support', 'orders.view'), ('role_customer_support', 'orders.update'),
  ('role_customer_support', 'customers.view'), ('role_customer_support', 'customers.update'),
  ('role_customer_support', 'blog.view'), ('role_customer_support', 'blog.comments_moderate');

-- Read-Only Analyst
INSERT OR IGNORE INTO role_permissions (role_id, permission_code) VALUES
  ('role_analyst', 'dashboard.view'),
  ('role_analyst', 'products.view'), ('role_analyst', 'inventory.view'),
  ('role_analyst', 'orders.view'), ('role_analyst', 'customers.view'),
  ('role_analyst', 'blog.view'), ('role_analyst', 'reports.view'), ('role_analyst', 'settings.view');

-- Baseline default settings (non-secret operational defaults)
INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES
  ('store_name', 'فروشگاه نواشاپ', '2026-01-01T00:00:00.000Z'),
  ('currency_display', 'toman', '2026-01-01T00:00:00.000Z'),
  ('persian_digits', 'true', '2026-01-01T00:00:00.000Z'),
  ('timezone', 'Asia/Tehran', '2026-01-01T00:00:00.000Z'),
  ('allow_guest_comments', 'true', '2026-01-01T00:00:00.000Z'),
  ('require_comment_approval', 'true', '2026-01-01T00:00:00.000Z'),
  ('low_stock_threshold', '5', '2026-01-01T00:00:00.000Z'),
  ('order_hold_minutes', '60', '2026-01-01T00:00:00.000Z'),
  ('prices_include_tax', 'true', '2026-01-01T00:00:00.000Z'),
  ('tax_rounding_mode', 'half_up', '2026-01-01T00:00:00.000Z'),
  ('seo_title', 'فروشگاه نواشاپ', '2026-01-01T00:00:00.000Z'),
  ('seo_description', 'فروشگاه اینترنتی محصولات دست‌ساز و مجله تخصصی', '2026-01-01T00:00:00.000Z');

-- Default tax class & shipping class
INSERT OR IGNORE INTO tax_classes (id, name, slug, rate_percent, is_default, created_at) VALUES
  ('tax_standard', 'نرخ استاندارد (۱۰٪)', 'standard', 10, 1, '2026-01-01T00:00:00.000Z'),
  ('tax_zero', 'معاف از مالیات (۰٪)', 'zero-rate', 0, 0, '2026-01-01T00:00:00.000Z');

INSERT OR IGNORE INTO shipping_classes (id, name, slug, created_at) VALUES
  ('ship_class_standard', 'بسته استاندارد', 'standard', '2026-01-01T00:00:00.000Z'),
  ('ship_class_heavy', 'بسته سنگین / شکستنی', 'heavy', '2026-01-01T00:00:00.000Z');
