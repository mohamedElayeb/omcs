docker exec omcs-db psql -U omcs_user -d omcs -c "UPDATE users SET username='owner' WHERE email='owner@omcs.com.ly' AND username IS NULL;" >/dev/null
sleep 8
for id in owner@omcs.com.ly owner OWNER; do
  printf "%-20s " "$id"
  curl -s -o /dev/null -w "%{http_code}\n" -X POST https://api.omcs.com.ly/api/auth/login -H "Content-Type: application/json" -d "{\"email\":\"$id\",\"password\":\"Owner@2026!\"}"
done
printf "%-20s " "wrong-pass"; curl -s -o /dev/null -w "%{http_code}\n" -X POST https://api.omcs.com.ly/api/auth/login -H "Content-Type: application/json" -d '{"email":"owner","password":"nope123"}'
for h in admin api shop; do printf "%-6s SSL+HTTP: " $h; curl -s -o /dev/null -w "%{http_code} ssl_verify=%{ssl_verify_result}\n" https://$h.omcs.com.ly/; done
docker exec omcs-db psql -U omcs_user -d omcs -t -A -c "SELECT 'products='||count(*) FROM products UNION ALL SELECT 'active_products='||count(*) FROM products WHERE is_active UNION ALL SELECT 'total_qty='||COALESCE(SUM(quantity),0) FROM inventory;"
