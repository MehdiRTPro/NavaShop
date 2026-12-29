-- 002_seed_rbac.down.sql
DELETE FROM role_permissions WHERE role_id LIKE 'role_%';
DELETE FROM roles WHERE id LIKE 'role_%';
DELETE FROM permissions;
DELETE FROM tax_classes WHERE id IN ('tax_standard', 'tax_zero');
DELETE FROM shipping_classes WHERE id IN ('ship_class_standard', 'ship_class_heavy');
