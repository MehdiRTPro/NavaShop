-- 003_coupon_customer_targeting.down.sql
ALTER TABLE coupons DROP COLUMN customer_ids_json;
