# راهنمای اتصال فروشگاه مستقل به REST API

فروشگاه عمومی (Storefront) توسط توسعه‌دهنده فرانت‌اند به صورت جداگانه پیاده‌سازی می‌شود و از طریق مسیرهای `/api/v1/store/*` و مشخصات کامل `/api/openapi.json` (یا `/api/docs` در توسعه) به بک‌اند متصل می‌گردد.

## ۱. تنظیمات اولیه و کاتالوگ محصولات
- `GET /api/v1/store/settings` — دریافت نام فروشگاه، واحد نمایش ارز (`toman`/`rial`)، ارقام فارسی و تنظیمات سئو
- `GET /api/v1/store/categories` — فهرست دسته‌بندی‌های فروشگاه
- `GET /api/v1/store/attributes` — ویژگی‌های سراسری و مقادیر آن‌ها
- `GET /api/v1/store/products?page=1&limit=20&q=...&category_id=...` — محصولات منتشرشده (با فیلدهای `effective_price_rial` و `is_on_sale` محاسبه‌شده توسط سرور)
- `GET /api/v1/store/products/:slug` — جزئیات کامل محصول همراه با تنوع‌ها (`variations`) و گالری تصاویر (`/api/v1/media/files/:id`)

## ۲. وبلاگ و دیدگاه‌ها
- `GET /api/v1/store/blog/posts` — مقالات منتشرشده (محتوای HTML پاکسازی‌شده در `content_html`)
- `GET /api/v1/store/blog/posts/:slug` — جزئیات مقاله همراه با دیدگاه‌های تاییدشده
- `POST /api/v1/store/blog/posts/:slug/comments` — ارسال دیدگاه (دارای فیلد هانی‌پات `website` برای ضد اسپم و محدودیت نرخ)

## ۳. احراز هویت مشتری و نشانی‌ها
- `POST /api/v1/store/auth/register` — ثبت‌نام مشتری جدید
- `POST /api/v1/store/auth/login` — ورود و دریافت `access_token` و `refresh_token`
- `POST /api/v1/store/auth/refresh` — چرخش توکن با ارسال `refresh_token`
- `POST /api/v1/store/auth/logout` — ابطال `refresh_token`
- `GET / POST / DELETE /api/v1/store/addresses` — مدیریت نشانی‌های پستی مشتری (کد پستی ۱۰ رقمی الزامی)

## ۴. سبد خرید، تخفیف، ارسال و ثبت سفارش
- مهمان‌ها باید یک شناسه یکتای سبد در هدر `X-Cart-Guest-Token` ارسال کنند (یا پس از ورود از توکن مشتری استفاده کنند).
- `GET /api/v1/store/cart` — مشاهده اقلام و جمع‌های محاسبه‌شده در سرور
- `POST /api/v1/store/cart/items` — افزودن کالا (`product_id`, `variation_id`, `qty`)
- `POST /api/v1/store/cart/apply-coupon` — اعمال و بررسی کد تخفیف
- `POST /api/v1/store/cart/merge` — ادغام سبد مهمان با سبد مشتری پس از ورود (`guest_token`)
- `POST /api/v1/store/shipping/quote` — محاسبه روش‌های ارسال و کرایه بر اساس استان/شهر و وزن سبد
- `POST /api/v1/store/checkout` — ثبت نهایی سفارش (ارسال هدر `Idempotency-Key` یکتا برای جلوگیری از ثبت تکراری الزامی است)
- `GET /api/v1/store/orders` و `GET /api/v1/store/orders/:id` — مشاهده سفارش‌های خود مشتری
