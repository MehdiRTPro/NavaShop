-- 003_coupon_customer_targeting.sql
-- Support restricting coupons to specific customer allowlists alongside products and categories.

ALTER TABLE coupons ADD COLUMN customer_ids_json TEXT NOT NULL DEFAULT '[]';
