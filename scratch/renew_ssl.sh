set -e
cd /opt/omcs
docker stop omcs-nginx
certbot certonly --standalone --non-interactive --agree-tos --cert-name admin.omcs.com.ly \
  -d admin.omcs.com.ly -d api.omcs.com.ly -d shop.omcs.com.ly --force-renewal 2>&1 | tail -6 || true
cp -L /etc/letsencrypt/live/admin.omcs.com.ly/fullchain.pem nginx/certs/fullchain.pem
cp -L /etc/letsencrypt/live/admin.omcs.com.ly/privkey.pem nginx/certs/privkey.pem
docker start omcs-nginx
openssl x509 -enddate -noout -in nginx/certs/fullchain.pem

# Auto-renew: pre/post hooks free port 80 and copy new certs into nginx
mkdir -p /etc/letsencrypt/renewal-hooks/pre /etc/letsencrypt/renewal-hooks/post
printf '#!/bin/sh\ndocker stop omcs-nginx\n' > /etc/letsencrypt/renewal-hooks/pre/omcs.sh
printf '#!/bin/sh\ncp -L /etc/letsencrypt/live/admin.omcs.com.ly/fullchain.pem /opt/omcs/nginx/certs/fullchain.pem\ncp -L /etc/letsencrypt/live/admin.omcs.com.ly/privkey.pem /opt/omcs/nginx/certs/privkey.pem\ndocker start omcs-nginx\n' > /etc/letsencrypt/renewal-hooks/post/omcs.sh
chmod +x /etc/letsencrypt/renewal-hooks/pre/omcs.sh /etc/letsencrypt/renewal-hooks/post/omcs.sh
systemctl enable --now certbot.timer 2>&1 | tail -1 || true
systemctl list-timers certbot.timer --no-pager | head -3
