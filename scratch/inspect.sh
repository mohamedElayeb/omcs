grep -n -A12 "omcs-nginx:" /opt/omcs/docker-compose.prod.yml
openssl x509 -noout -ext subjectAltName -in /etc/letsencrypt/live/admin.omcs.com.ly/cert.pem
which certbot
for d in admin api shop store; do echo "$d -> $(getent hosts $d.omcs.com.ly)"; done
ls -la /opt/omcs/nginx /opt/omcs/nginx/certs 2>&1
