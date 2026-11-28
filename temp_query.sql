
SELECT p.id as product_id, p.name, v.sku, v.size, i.quantity, b.name_en
FROM product_variants v
JOIN products p ON v.product_id = p.id
JOIN inventory i ON i.variant_id = v.id
JOIN branches b ON i.branch_id = b.id
WHERE v.sku = '1807';
