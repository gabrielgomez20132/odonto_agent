# Nginx

`nginx.conf` es la configuración principal y `templates/default.conf.template`
el sitio. El contenedor renderiza la plantilla al arrancar y reemplaza
`${APP_DOMAIN}` con el valor del `.env.prod`.

## Certificados

Montá el directorio con los certificados en `TLS_CERT_DIR`. Nginx espera
encontrar adentro:

```
fullchain.pem
privkey.pem
```

Con certbot en el host, eso suele ser:

```bash
TLS_CERT_DIR=/etc/letsencrypt/live/tu-dominio.com
```

Para renovar por webroot, certbot escribe en `docker/nginx/acme` y Nginx ya
sirve `/.well-known/acme-challenge/` desde ahí:

```bash
certbot certonly --webroot -w ./docker/nginx/acme -d tu-dominio.com
docker compose -f docker-compose.prod.yml exec nginx nginx -s reload
```

## Primer arranque sin certificado

Nginx no levanta si los archivos no existen. Para probar el stack antes de
tener el certificado real, generá uno autofirmado:

```bash
mkdir -p docker/nginx/certs
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout docker/nginx/certs/privkey.pem \
  -out docker/nginx/certs/fullchain.pem \
  -subj "/CN=localhost"
```

El navegador va a avisar que no es de confianza, que es lo esperable.
