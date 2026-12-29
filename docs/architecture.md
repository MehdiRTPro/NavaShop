# معماری سامانه و راهنمای ماژول‌ها

## ساختار پوشه‌ها

```text
/migrations                    # فایل‌های SQL نسخه‌بندی‌شده (up / down)
/openapi/openapi.yaml          # قرارداد OpenAPI 3.0.3 همگام با مسیرهای سرور
/server
  app.ts                       # تزریق وابستگی دستی و مونتاژ تمام ماژول‌ها
  seed.ts                      # داده‌های نمونه توسعه (بدون کاربر پیش‌فرض)
  /cmd/cli.ts                  # ابزار خط فرمان (مایگریشن، بکاپ، ریست رمز، setup)
  /internal
    /platform                  # زیرساخت مشترک (config, db, clock, logger, errors, middleware, crypto, persian)
    /modules                   # ماژول‌های دامنه (handler -> service -> repository)
/src
  /app                         # کانتکست احراز هویت و وضعیت نصب
  /components                  # کامپوننت‌های پایه UI، تقویم جلالی، انتخابگر رسانه و پوسته پنل
  /features                    # صفحات هر ماژول در پنل مدیریت
  /lib                         # کلاینت API، توابع پول (ریال/تومان) و تاریخ جلالی
```

## قوانین مرز ماژول‌ها

1. **Handler ها نازک هستند**: فقط بدنه درخواست را می‌خوانند، اعتبارسنجی اولیه انجام می‌دهند، سرویس را صدا می‌زنند و پاسخ JSON را برمی‌گردانند.
2. **منطق کسب‌وکار در Service هاست**: قوانین انتقال وضعیت سفارش، بررسی مالکیت نویسنده، محاسبه تخفیف، مالیات و کنترل دسترسی در سرویس‌ها قرار دارد.
3. **کوئری‌های SQL فقط در Repository هاست**: هیچ ماژولی مستقیماً به جدول یا ریپازیتوری ماژول دیگر دسترسی ندارد و ارتباط بین ماژول‌ها از طریق رابط‌های کوچک سرویس انجام می‌شود.
4. **نگاشت متمرکز خطاها (`AppError`)**: هر خطا دارای کد ماشینی پایدار (مانند `VALIDATION_ERROR`، `FORBIDDEN`، `INSUFFICIENT_STOCK`، `INVALID_STATE_TRANSITION`)، کد HTTP مناسب و پیام فارسی است و در `errorMiddleware` همراه با `request_id` برگردانده می‌شود.

## جدول ماژول‌ها، جداول و مجوزها

| ماژول | مسئولیت | جداول اصلی | مجوزهای کلیدی |
|---|---|---|---|
| `setup` | نصب یک‌باره مالک نخستین و قفل دائمی نصب | `system_state`, `users`, `user_roles` | عمومی تا قبل از نصب، سپس `410` |
| `auth` | نشست کارکنان (Cookie + CSRF) و مشتریان (Bearer + Refresh) | `staff_sessions`, `customer_refresh_tokens`, `login_attempts` | بدون مجوز خاص (معتبر) |
| `users` | مدیریت کارکنان پنل و تغییر نقش | `users`, `user_roles` | `users.view`, `users.create`, `users.update`, `users.delete`, `users.assign_roles` |
| `rbac` | نقش‌های سیستمی/سفارشی و ماتریس دسترسی | `roles`, `permissions`, `role_permissions` | `roles.manage` |
| `settings` | تنظیمات فروشگاه (نام، واحد پول، مالیات، مهلت نگهداری سفارش) | `settings` | `settings.view`, `settings.update` |
| `audit` | ثبت تغییرناپذیر رویدادهای حساس امنیتی و تجاری | `audit_logs` | `audit.view` |
| `media` | آپلود محلی خارج از ریشه وب با بررسی Magic Bytes | `media` | `media.view`, `media.upload`, `media.delete` |
| `blog` | نوشته‌ها، نسخه‌های تاریخی، دسته‌ها، برچسب‌ها، دیدگاه‌ها | `blog_posts`, `blog_post_revisions`, `blog_categories`, `blog_tags`, `blog_comments` | `blog.view`, `blog.create`, `blog.update_own`, `blog.update_any`, `blog.publish`, `blog.delete`, `blog.taxonomy_manage`, `blog.comments_moderate` |
| `categories` | دسته‌بندی درختی کالا با جلوگیری از حلقه والد | `product_categories` | `categories.manage` |
| `attributes` | ویژگی‌های سراسری کالا و مقادیر آن‌ها | `attributes`, `attribute_terms` | `attributes.manage` |
| `products` | محصولات ساده و متغیر، گالری و تولید تنوع‌ها | `products`, `product_variations`, `product_category_links`, `product_images` | `products.view`, `products.create`, `products.update`, `products.delete`, `products.publish` |
| `inventory` | کسر/آزادسازی اتمیک موجودی و دفتر گردش انبار | `inventory_movements` | `inventory.view`, `inventory.adjust` |
| `customers` | پرونده مشتریان فروشگاه و نشانی‌های ایرانی | `customers`, `customer_addresses` | `customers.view`, `customers.update` |
| `tax` | کلاس‌ها و نرخ‌های مالیات با قوانین گرد کردن | `tax_classes` | `tax.manage` |
| `shipping` | مناطق جغرافیایی ارسال و روش‌های محاسبه کرایه | `shipping_zones`, `shipping_methods`, `shipping_classes` | `shipping.manage` |
| `coupons` | کدهای تخفیف، محدودیت سبد/کاربر و مصرف اتمیک | `coupons`, `coupon_redemptions` | `coupons.manage` |
| `cart` | سبد خرید مهمان و مشتری + ادغام سبد هنگام ورود | `carts`, `cart_items` | عمومی / مشتری |
| `orders` | ثبت سفارش با Idempotency، ماشین وضعیت و فاکتور | `orders`, `order_items`, `order_events` | `orders.view`, `orders.update`, `orders.cancel`, `orders.refund` |
| `payments` | رابط درگاه پرداخت + تایید پرداخت دستی و dev mock | `payments` | `payments.manage` |
| `reports` | شاخص‌های داشبورد، گزارش فروش شمسی و خروجی CSV | کوئری روی `orders`, `order_items`, `customers` | `dashboard.view`, `reports.view` |

## مدل هم‌زمانی SQLite و مسیر مهاجرت به PostgreSQL

- اتصال SQLite در `server/internal/platform/db.ts` با تنظیمات `PRAGMA journal_mode = WAL`، `PRAGMA foreign_keys = ON` و `PRAGMA busy_timeout = 5000` پیکربندی شده است.
- تمام عملیات نوشتن چندمرحله‌ای (ثبت سفارش + کسر موجودی + مصرف کد تخفیف، نصب اولیه، تعدیل انبار) درون `db.withTx(...)` با `BEGIN IMMEDIATE` اجرا می‌شوند تا از خطای `SQLITE_BUSY` و تداخل هم‌زمان جلوگیری شود.
- **محدودیت هم‌زمانی SQLite**: SQLite در هر لحظه یک نویسنده فعال را پشتیبانی می‌کند؛ برای بارهای سنگین با نوشتن هم‌زمان بالا (مثلاً هزاران سفارش در دقیقه)، تمام SQLها در ریپازیتوری‌ها ایزوله شده‌اند و با جایگزینی پیاده‌سازی ریپازیتوری‌ها با `pg` یا `sqlc` روی PostgreSQL بدون تغییر سرویس‌ها و هندلرها می‌توان سیستم را ارتقا داد.
