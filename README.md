# Odonto — sistema de gestión para consultorios odontológicos

Monorepo con dos aplicaciones que se despliegan por separado:

```
NEXT/
├── be/                      @odonto/be  → API REST (NestJS) + capa de datos
├── fe/                      @odonto/fe  → aplicación web (Next.js)
├── docker/nginx/            configuración del proxy para producción
├── docker-compose.yml       desarrollo: todo en contenedores con hot reload
├── docker-compose.prod.yml  producción: + Nginx, migraciones y respaldos
├── .env                     configuración de desarrollo
└── .env.prod                configuración del servidor (no va al repo)
```

`be/` es el único que habla con PostgreSQL. `fe/` no tiene driver de base de
datos: todo lo pide por HTTP a la API, lo que deja la puerta abierta para una
app móvil o un portal del paciente sin duplicar lógica.

Lo único que comparten en código es el **contrato**: los schemas Zod y los tipos
de `be/src/contract/`, que `fe` importa como `@odonto/be/contract`. Así el mismo
schema valida el formulario en el navegador y el body en el servidor.

## Stack

| Capa | Tecnología |
| --- | --- |
| API | NestJS 11, Route Handlers REST bajo `/api/v1`, Swagger en `/docs` |
| Datos | Drizzle ORM + PostgreSQL 16 |
| Validación | Zod, compartido entre API y frontend |
| Frontend | Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript |
| Estilos | Tailwind CSS v4 + componentes shadcn/ui (Radix + cva) |
| Formularios | React Hook Form + Zod |
| Auth | Auth.js v5 en `fe/`, que firma un token de servicio (JWT HS256) para `be/` |
| Cache / colas | Redis (previsto para rate limiting y el worker de recordatorios) |

## Puesta en marcha con Docker (recomendado)

Es lo único que necesitás instalado: **Docker Desktop**. No hace falta Node ni
PostgreSQL en tu máquina.

```bash
cp .env.example .env
```

Completá los dos secretos del `.env` (cualquier cadena larga sirve en
desarrollo; si tenés Node a mano, `npx auth secret` y `openssl rand -base64 48`
los generan bien). Después:

```bash
docker compose up --build
```

Eso levanta cuatro contenedores: PostgreSQL, Redis, la API y la web. Las
migraciones se aplican solas antes de que arranque la API. Cuando veas que la
web está lista, cargá los datos de ejemplo **una vez**:

```bash
docker compose --profile seed run --rm seed
```

- Web: http://localhost:3000
- API: http://localhost:4000/api/v1
- Documentación de la API: http://localhost:4000/docs
- Usuario: `admin@odonto.local` / `admin1234`

El código está montado dentro de los contenedores: **guardás un archivo y se
recarga solo**, tanto en la API como en la web.

| Comando | Qué hace |
| --- | --- |
| `docker compose up` | Levanta todo (agregá `-d` para dejarlo en segundo plano) |
| `docker compose logs -f api web` | Ver los logs |
| `docker compose down` | Apaga. Los datos quedan en el volumen |
| `docker compose down -v` | Apaga y **borra la base** |
| `docker compose exec api sh` | Una terminal dentro de la API |
| `docker compose --profile seed run --rm seed` | Datos de ejemplo |

### Si preferís correr Node en tu máquina

Levantá sólo la base y el cache, y el resto con npm:

```bash
docker compose up -d postgres redis
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

## Despliegue en el servidor

Mismo repo, otro compose. En el servidor:

```bash
git clone <tu-repo> odonto && cd odonto
cp .env.prod.example .env.prod
chmod 600 .env.prod
```

Completá `.env.prod`:

- `APP_DOMAIN` — el dominio, sin `https://` y sin barra final. El DNS tiene que
  apuntar a este servidor.
- `TLS_CERT_DIR` — carpeta del host con `fullchain.pem` y `privkey.pem`. Con
  certbot suele ser `/etc/letsencrypt/live/tu-dominio`.
- `AUTH_SECRET`, `SERVICE_JWT_SECRET`, `POSTGRES_PASSWORD` — generalos con
  `openssl rand -base64 48`.

Y levantá:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

Eso construye las dos imágenes, aplica las migraciones, arranca API y web sin
exponer ningún puerto al exterior, y publica Nginx en 80 y 443. Sólo Nginx
mira a internet: la base, Redis, la API y la web viven en la red interna.

En una instalación nueva, creá el usuario inicial una única vez:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod --profile seed run --rm seed
```

> El seed carga la clínica de ejemplo completa. Si sólo querés el usuario
> administrador, corré el seed en una base vacía y borrá después los datos de
> prueba, o escribí tu propio script de alta.

### Actualizar una versión

```bash
git pull
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

Las migraciones nuevas se aplican solas antes de arrancar la API. Si una falla,
la API no levanta y la versión anterior sigue en pie.

### Respaldos

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod --profile backup run --rm backup
```

Deja **dos** archivos en `./backups`, con la misma marca de tiempo:

| Archivo | Qué trae |
| --- | --- |
| `odonto-AAAAMMDD-HHMMSS.dump` | La base entera: pacientes, turnos, odontogramas, cobros, conversaciones del asistente |
| `storage-AAAAMMDD-HHMMSS.tar` | El disco: radiografías, fotos clínicas y los PDF de los consentimientos firmados |

**Los dos van juntos o no sirven.** Restaurar sólo la base deja el sistema
mintiendo: la ficha del paciente sigue listando sus estudios y sus
consentimientos, y al abrirlos no hay nada. Está probado, más abajo.

Para volver atrás, con la marca de tiempo del respaldo que querés:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod \
  --profile restore run --rm -e STAMP=AAAAMMDD-HHMMSS restore
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
```

Sin `STAMP` no hace nada: te lista los respaldos que hay y sale. Es a propósito,
porque restaurar pisa todo lo que haya.

#### Esto está probado, no supuesto

Con una base de 13 MB (67 pacientes, 423 turnos, 145 notas) y 209 MB de
imágenes y consentimientos —más o menos un año de un consultorio chico—, se
borró la base entera y el disco completo, y se restauró desde cero:

| Paso | Tiempo | Tamaño |
| --- | --- | --- |
| Respaldar la base | 0,3 s | 232 KB |
| Respaldar el disco | 0,2 s | 208 MB |
| Restaurar la base | 0,5 s | |
| Restaurar el disco | 0,5 s | |

Después de restaurar: los conteos idénticos, los 434 archivos byte por byte
iguales, los consentimientos firmados abren como PDF válidos, y la aplicación
pasa sus 399 verificaciones de API y las suites de navegador contra la base
restaurada. Volver al aire toma **menos de un minuto**, casi todo en levantar
los contenedores.

El tiempo de la base crece con los datos; el del disco, con los GB de
radiografías. Para dimensionar: son ~1 s por cada 200 MB de imágenes.

#### Lo que falta hacer (y no es opcional)

El respaldo queda en `./backups`, **en el mismo servidor**. Si se muere ese
disco, se muere con él. Antes de abrirle el sistema al primer paciente:

1. Engancharlo a un cron diario.
2. Copiar los dos archivos **fuera de la máquina** (otro proveedor, no otro
   directorio).
3. Probar una restauración de verdad cada tanto, en un servidor aparte. Un
   respaldo que nunca se restauró no es un respaldo.

Una historia clínica es un documento legal y hay que conservarla diez años.

### Conectar WhatsApp

El mismo número y el mismo webhook sirven para los recordatorios y para el
asistente: Meta sólo acepta una URL de callback por aplicación, y la API
reparte adentro (si el mensaje es respuesta a un recordatorio sigue ese camino,
si no lo atiende el asistente).



Por defecto los recordatorios corren en **modo simulado**: se encolan y se
registran en el log, pero no sale ningún mensaje. Para activarlo:

1. En Meta for Developers, creá una app de **WhatsApp Business** y conseguí el
   `Phone number ID` y un token permanente.
2. Cargá las **plantillas de mensaje** en Meta (una por cada recordatorio) y
   esperá a que las aprueben. Anotá el nombre de cada una en su plantilla del
   sistema, junto con el orden de sus variables.
3. Configurá el webhook apuntando a `https://TU-DOMINIO/api/v1/reminders/webhook`
   con el `WHATSAPP_VERIFY_TOKEN` que elijas, y suscribí el campo `messages`.
4. Completá en `.env.prod`:

   ```
   REMINDERS_DRIVER=whatsapp
   WHATSAPP_PHONE_NUMBER_ID=...
   WHATSAPP_TOKEN=...
   WHATSAPP_APP_SECRET=...     # el de la app, valida la firma del webhook
   WHATSAPP_VERIFY_TOKEN=...   # el que pusiste en el paso 3
   ```

Desde **Recordatorios → Probar envío** podés mandarte un mensaje a vos mismo
para verificar que todo esté bien antes de que salga el primer turno.

### Conectar Google Calendar

Por defecto el calendario corre en **modo simulado**: los turnos se encolan y
se registran en el log, pero no salen a ningún lado. Sirve para probar todo el
circuito sin cuenta de Google. Para activarlo de verdad:

1. En Google Cloud Console, creá un proyecto, habilitá la **Google Calendar
   API** y generá credenciales OAuth de tipo *aplicación web*.
2. Autorizá la URI de redirección
   `https://TU-DOMINIO/api/google/calendar/callback`
   (en desarrollo, `http://localhost:3000/api/google/calendar/callback`).
3. Completá en `.env.prod`:

   ```
   CALENDAR_DRIVER=google
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   ENCRYPTION_KEY=...        # openssl rand -base64 48
   ```

4. Cada profesional entra en **Configuración → Calendario** y conecta el suyo.

`ENCRYPTION_KEY` cifra los tokens en la base: si la perdés hay que volver a
conectar los calendarios, y si se filtra alguien puede escribir en ellos.
Guardala en el gestor de secretos junto con `SERVICE_JWT_SECRET`.

### Certificados

Nginx no arranca si no encuentra los certificados. Para probar el stack antes
de tener el real, generá uno autofirmado (ver `docker/nginx/README.md`).
Para renovar por webroot, Nginx ya sirve `/.well-known/acme-challenge/` desde
`docker/nginx/acme`.

### Qué revisar antes de abrirlo al público

- `SWAGGER_ENABLED=false` en `.env.prod` (viene así por defecto).
- Descomentá el header `Strict-Transport-Security` en
  `docker/nginx/templates/default.conf.template` cuando estés seguro del HTTPS.
- Cambiá la contraseña del usuario administrador apenas entres.
- El puerto 5432 **no** está publicado en producción: si necesitás entrar a la
  base, hacelo por un túnel SSH.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Levanta la API y la web en paralelo |
| `npm run dev:be` / `npm run dev:fe` | Cada una por separado |
| `npm run build` | Compila la API y después la web |
| `npm run typecheck` | TypeScript en ambos paquetes |
| `npm run lint` | ESLint en la web |
| `npm run test:api` | Prueba de humo de la API contra la base real |
| `npm run db:generate` | Genera una migración a partir de cambios en el schema |
| `npm run db:migrate` | Aplica las migraciones pendientes |
| `npm run db:push` | Sincroniza el schema sin migración (solo desarrollo) |
| `npm run db:studio` | Abre Drizzle Studio |
| `npm run db:seed` | Carga datos de ejemplo |
| `npm run db:reset` | Borra el esquema completo (solo desarrollo) |

Y los atajos de Docker, por si preferís npm a escribir `docker compose`:

| Comando | Qué hace |
| --- | --- |
| `npm run docker:up` | Levanta todo el stack de desarrollo |
| `npm run docker:down` | Lo apaga |
| `npm run docker:reset` | Lo apaga y borra la base |
| `npm run docker:logs` | Logs de la API y la web |
| `npm run docker:seed` | Datos de ejemplo |
| `npm run docker:psql` | Consola de PostgreSQL |
| `npm run prod:up` | Despliega en el servidor |
| `npm run prod:logs` | Logs de producción |
| `npm run prod:backup` | Respaldo de la base |

## Cómo se autentica

1. El usuario entra en `fe/`. Auth.js manda las credenciales a
   `POST /auth/verify-credentials`, autenticado con `SERVICE_JWT_SECRET` en el
   header `x-service-key` (en ese momento todavía no hay usuario).
2. La API valida el hash con bcrypt y devuelve el usuario con su rol, su
   clínica y, si corresponde, su id de profesional.
3. Auth.js arma la sesión y la guarda en una cookie httpOnly.
4. En cada llamada a la API, `fe/` firma un JWT HS256 de **60 segundos** con los
   datos de esa sesión y lo manda como `Bearer`. `JwtAuthGuard` lo verifica y
   deja el usuario en el request.

**Esto significa que `SERVICE_JWT_SECRET` es una credencial de máxima
confianza**: quien la tenga puede firmar un token para cualquier usuario de
cualquier clínica. Va en el gestor de secretos, nunca en el repo, y sólo lo
conocen los dos procesos.

Para una app móvil habría que agregar en `be/` un login propio que emita
access + refresh tokens; el resto de la API ya está lista para recibirlos.

## Endpoints

Todos cuelgan de `/api/v1` y exigen `Authorization: Bearer <token>`, salvo
`/health` y `/auth/verify-credentials`.

| Método | Ruta | Notas |
| --- | --- | --- |
| `POST` | `/auth/verify-credentials` | Requiere `x-service-key` |
| `GET` | `/clinic/context` | Clínica, sedes, sillones, profesionales y prácticas |
| `GET` | `/patients` | Paginado, con `q`, `orderBy`, `order`, `onlyActive` |
| `GET` | `/patients/search` | Búsqueda rápida, mínimo 2 caracteres |
| `POST` | `/patients` | 409 si el documento ya existe |
| `GET` | `/patients/:id` | Ficha con cobertura, antecedentes y alertas |
| `PATCH` | `/patients/:id` | Parcial: sólo toca los campos enviados |
| `DELETE` | `/patients/:id` | Baja lógica. Rol mínimo: `admin` |
| `GET` | `/patients/:id/timeline` | Evolución cronológica unificada |
| `GET`/`POST` | `/patients/:id/notes` | Notas clínicas |
| `PUT` | `/patients/:id/medical-record` | Antecedentes |
| `GET` | `/appointments` | Por rango `from`/`to` y filtros de agenda |
| `POST` | `/appointments` | 409 con `conflicts` si se superpone; `force: true` lo agenda igual |
| `PATCH` | `/appointments/:id` | Editar |
| `PATCH` | `/appointments/:id/status` | Cambiar estado |
| `DELETE` | `/appointments/:id` | Eliminar |
| `GET`/`POST` | `/patients/:id/treatment-plans` | Presupuestos del paciente |
| `GET`/`PATCH`/`DELETE` | `/treatment-plans/:id` | Un plan con sus prácticas |
| `POST` | `/treatment-plans/:id/items` | Agregar una práctica al plan |
| `PATCH`/`DELETE` | `/treatment-items/:id` | Editar o marcar como realizada |
| `GET` | `/patients/:id/price` | Precio sugerido según la cobertura |
| `GET` | `/patients/:id/account` | Saldo y movimientos de la cuenta |
| `GET`/`POST` | `/patients/:id/payments` | Cobros y devoluciones |
| `GET` | `/patients/:id/odontogram` | Estado de las piezas y hallazgos |
| `PUT` | `/patients/:id/odontogram/teeth/:n` | Estado general de una pieza |
| `POST` | `/patients/:id/odontogram/findings` | Cargar caries, obturación, corona... |
| `PATCH`/`DELETE` | `/odontogram/findings/:id` | Editar (pasar a realizado) o borrar |
| `GET`/`POST` | `/patients/:id/periodontal` | Periodontogramas del paciente |
| `GET`/`DELETE` | `/periodontal/:examId` | Un relevamiento con sus mediciones |
| `GET` | `/org/settings` | Consultorio, sedes, sillones y profesionales. Rol mínimo: `admin` |
| `PUT` | `/org/clinic` | Datos del consultorio y preferencias de agenda |
| `GET`/`POST` | `/locations` | Sedes con sus sillones |
| `PATCH`/`DELETE` | `/locations/:id` | Editar o borrar una sede sin turnos |
| `POST` | `/locations/:id/chairs` | Agregar un sillón |
| `PATCH`/`DELETE` | `/chairs/:id` | Editar, mover de sede o borrar un sillón sin turnos |
| `GET`/`POST` | `/professionals` | Profesionales del consultorio |
| `PATCH`/`DELETE` | `/professionals/:id` | Editar (incluye sus sedes) o borrar sin turnos |
| `GET` | `/slots` | Huecos libres reales, listos para agendar. Filtros `locationId`, `professionalId`, `durationMin`, `days` |
| `GET` | `/bot/status` | Conversaciones del asistente y cómo está configurado |
| `POST` | `/bot/simulate` | Hablarle al asistente como si fueras el paciente, sin mandar nada afuera |
| `PUT` | `/bot/conversations/:id/handoff` | Tomar la conversación o devolvérsela al bot. Rol mínimo: `admin` |
| `POST` | `/bot/conversations/:id/reply` | Contestarle al paciente a mano |
| `GET` | `/cash/day` | Caja de un día: totales, desglose por medio de pago y movimientos. Filtros `date`, `locationId` |
| `POST` | `/cash/closures` | Cerrar la caja de un día en una sede |
| `DELETE` | `/cash/closures/:id` | Reabrir un cierre. Rol mínimo: `admin` |
| `GET` | `/schedule` | Horarios de atención y bloqueos, todo junto. Rol mínimo: `admin` |
| `PUT` | `/professionals/:id/working-hours` | Reemplaza la semana entera de un profesional |
| `GET`/`POST` | `/schedule-blocks` | Bloqueos de agenda. Leer: cualquier rol |
| `PUT`/`DELETE` | `/schedule-blocks/:id` | Editar o sacar un bloqueo |
| `GET`/`POST` | `/users` | Usuarios del consultorio. Rol mínimo: `admin` |
| `PATCH`/`DELETE` | `/users/:id` | Editar nombre, rol, estado o profesional vinculado; borrar sólo a quien nunca entró |
| `PUT` | `/users/:id/password` | Ponerle una contraseña nueva a otra persona |
| `PUT` | `/me/password` | Cambiar la propia, sabiendo la actual. Cualquier rol |
| `GET`/`POST` | `/practices` | Nomenclador. Filtros `q`, `category`, `includeInactive`. Escribir: rol mínimo `admin` |
| `GET`/`PATCH`/`DELETE` | `/practices/:id` | Una práctica. Sólo se borra la que nunca se usó |
| `POST` | `/practices/import` | Importar una planilla pegada. `dryRun: true` previsualiza sin escribir |
| `GET`/`POST` | `/insurers` | Obras sociales con sus planes |
| `PATCH`/`DELETE` | `/insurers/:id` | Editar o borrar una obra social sin pacientes |
| `POST` | `/insurers/:id/plans` | Agregar un plan |
| `PATCH`/`DELETE` | `/insurance-plans/:id` | Editar o borrar un plan sin pacientes |
| `GET`/`PUT` | `/insurance-plans/:id/prices` | Arancel del plan / pactar el precio de una práctica |
| `POST` | `/insurance-plans/:id/prices/bulk` | Cargar el arancel como un % del propio |
| `DELETE` | `/insurance-plans/:id/prices/:practiceId` | Sacar el precio pactado |
| `GET` | `/calendar/status` | Driver configurado y calendarios conectados |
| `GET`/`POST` | `/calendar/accounts` | Conectar o reconectar el calendario de un profesional |
| `PATCH`/`DELETE` | `/calendar/accounts/:id` | Pausar, cambiar privacidad, o desconectar |
| `POST` | `/calendar/accounts/:id/resync` | Volver a publicar la agenda futura |
| `GET` | `/calendar/queue` | Cola de sincronización |
| `POST` | `/calendar/sync`, `/calendar/retry` | Correr la cola ahora / reencolar lo fallido |
| `GET`/`POST` | `/consent-templates` | Plantillas de consentimiento. Crear/editar: rol mínimo `admin` |
| `PATCH`/`DELETE` | `/consent-templates/:id` | Editar el texto sube la versión; sólo se borra la que nunca se usó |
| `GET`/`POST` | `/patients/:id/consents` | Consentimientos del paciente / emitir uno |
| `GET`/`DELETE` | `/consents/:id` | El documento con su texto y su firma |
| `POST` | `/consents/:id/sign` | Firma en pantalla: arma el PDF y lo archiva |
| `POST` | `/consents/:id/revoke` | Anular dejando el motivo |
| `GET` | `/consents/:id/pdf` | Descarga del PDF firmado |
| `GET` | `/reminders/status` | Driver configurado y resumen de la cola |
| `GET`/`POST` | `/reminders/templates` | Plantillas. Crear/editar: rol mínimo `admin` |
| `PATCH`/`DELETE` | `/reminders/templates/:id` | Editar o borrar una plantilla sin usar |
| `GET` | `/reminders` | Cola de envío |
| `POST` | `/reminders/send` | Mandar ahora lo que ya venció |
| `POST` | `/reminders/:id/cancel`, `/reminders/:id/retry`, `/reminders/retry` | Dar de baja o reencolar |
| `POST` | `/reminders/test` | Mensaje suelto para verificar la configuración |
| `GET`/`POST` | `/reminders/webhook` | **Público.** Lo llama Meta: verificación, estados y respuestas |
| `GET` | `/patient-files` | Galería de estudios con filtros por paciente, tipo y fecha |
| `POST` | `/patients/:id/files` | Subir una radiografía, foto clínica o documento (multipart) |
| `GET`/`PATCH`/`DELETE` | `/patient-files/:id` | Ver, editar o borrar un estudio |
| `GET` | `/patient-files/:id/content` | El binario o su miniatura (`variant=thumbnail`) |
| `GET` | `/analytics/today`, `/analytics/today-agenda` | Todos los roles |
| `GET` | `/analytics/month`, `/production-by-professional`, `/top-practices`, `/monthly-activity`, `/recurrence` | Rol mínimo: `admin` |

## Modelo de datos

Todo cuelga de `clinics` (el tenant) y **toda consulta filtra por la clínica del
token**. Las tablas principales:

- **Organización** — `clinics`, `locations` (sedes), `chairs` (sillones),
  `professionals`, `professional_locations`, `working_hours`, `schedule_blocks`.
- **Usuarios** — `users` (roles: owner, admin, odontólogo, asistente,
  recepción) más las tablas del adapter de Auth.js.
- **Catálogos** — `practices` (nomenclador con duración y arancel), `insurers`,
  `insurance_plans`, `plan_practices` (precio pactado por plan).
- **Pacientes** — `patients`, `patient_coverages`, `medical_records`
  (antecedentes), `medical_alerts` (la banda roja de la ficha).
- **Turnos** — `appointments` (sede + profesional + sillón + práctica + rango
  horario + estado), `waitlist_entries`.
- **Clínica** — `clinical_notes` (evolución), `tooth_states`, `tooth_findings`
  (odontograma y registro cronológico), `periodontal_exams` +
  `periodontal_measurements` (periodontograma con 6 sitios por pieza).
- **Producción** — `treatment_plans`, `treatment_items`, `payments`.
- **Consentimientos** — `consent_templates` (el texto con marcas `{{...}}`) y
  `consents` (el documento emitido, con su copia del texto, los trazos de la
  firma, la fecha, la hora y la IP, y el PDF archivado).
- **Imágenes** — `patient_files`.
- **Calendario** — `calendar_accounts` (el calendario que conectó cada
  profesional, con los tokens cifrados) y `calendar_events` (una fila por turno
  con el id del evento externo y qué queda pendiente de hacer).
- **Recordatorios** — `reminder_templates`, `reminders` (cola de envío).
- **Auditoría** — `audit_log`: la historia clínica es un documento legal, así
  que queda registrado quién tocó qué y cuándo.

Las piezas usan numeración FDI (11-48 permanentes, 51-85 temporarias); los
helpers están en `be/src/constants/teeth.ts`.

## Estado de los módulos

| Módulo | Estado |
| --- | --- |
| Pacientes | Listado con búsqueda y orden, alta y edición, ficha con cobertura, antecedentes, alertas, notas rápidas y evolución cronológica |
| Turnos y agenda | Vistas día (columnas por sillón o profesional), semana y mes; filtros por sede, profesional y práctica; alta y edición con detección de superposiciones |
| Plan de tratamiento | Presupuestos con precio del nomenclador y cobertura, estados del plan, marcado de prácticas realizadas y vínculo automático con el odontograma |
| Cuenta corriente | Cargos al realizar una práctica, cobros y devoluciones, saldo del paciente y movimientos, todo dentro de la evolución |
| Panel administrativo | Turnos del día, producción del mes, ausentismo, producción por odontólogo, prácticas más realizadas, actividad mensual y recurrencia (gated por plan Profesional) |
| Recordatorios por WhatsApp | Plantillas editables, encolado automático al agendar, worker que envía con reintentos, normalización de celulares, y webhook que registra entregado/leído y las respuestas: un "sí" confirma el turno y un "no" lo cancela. Modo simulado para desarrollo |
| Odontograma | Las 32 piezas con sus 5 caras clicables, estados (corona, sellador, extracción, conducto, implante...), dentición temporaria, periodontograma con gráfico visual y registro cronológico |
| Google Calendar | Sincronización en un sentido: cada profesional conecta su calendario por OAuth y sus turnos se publican solos al crearlos, moverlos, cancelarlos o borrarlos. Cola con reintentos, worker en la API y modo simulado para desarrollo |
| Consentimiento informado | Plantillas editables con marcas que se resuelven solas, firma manuscrita en pantalla (tablet o mouse), PDF generado y archivado en la historia con fecha, hora e IP, y anulación con motivo |
| Imágenes y radiografías | Subida desde el celular (con la cámara) o la PC, miniatura generada en el navegador, galería con filtros por paciente, tipo de estudio y fecha, visor, descarga y borrado. Los consentimientos firmados aparecen en la galería pero no se editan ni se borran |
| Nomenclador | ABM de prácticas con búsqueda, categorías, duración, arancel, color de agenda e importación desde una planilla con vista previa |
| Coberturas | ABM de obras sociales y planes, arancel pactado por plan (cobertura + coseguro + autorización) y carga masiva por porcentaje |
| Asistente de WhatsApp | El paciente saca, mueve y consulta sus turnos escribiendo. Menú determinístico con interpretación del primer mensaje (por reglas, o con un modelo si se configura la clave); a un número desconocido le pide nombre y DNI y le crea la ficha. Recepción puede leer cada charla, tomarla y contestar a mano. Simulador adentro del sistema para probarlo sin número de WhatsApp |
| Caja diaria | Cobros del día por medio de pago, movimientos con quién los cargó, y cierre por sede: se cuenta el efectivo, se registra la diferencia y queda asentado quién cerró. Vista imprimible para archivar |
| Horarios y bloqueos | Semana de atención por profesional y sede, con tramos partidos y copiado al resto de la semana; bloqueos por vacaciones, feriados o mantenimiento, con alcance por sede, profesional o sillón. La agenda avisa antes de agendar fuera de hora o sobre un bloqueo, y deja seguir igual |
| Usuarios y permisos | Alta de usuarios con rol, contraseña y vínculo con un profesional; reseteo de contraseña, activación y baja. Cada uno cambia la suya desde la misma pantalla |
| Configuración | ABM completo: datos del consultorio y preferencias de agenda, sedes, sillones, profesionales (con las sedes donde atiende cada uno), nomenclador, coberturas, consentimientos y calendario |

## Decisiones que conviene conocer

- **El respaldo son dos archivos, no uno.** La base y el disco de imágenes se
  respaldan juntos y con la misma marca de tiempo, porque restaurar sólo la base
  deja fichas que listan estudios que ya no existen. Probado: se borró todo y se
  restauró de cero, con los 434 archivos idénticos byte por byte.

- **El asistente toca turnos y nada más.** Un número de teléfono no es una
  identidad: se reciclan y se roban. Que alguien saque o mueva un turno
  reconociendo el número es un riesgo aceptable; que vea la historia clínica o
  la deuda, no. El bot no contesta nada clínico ni de plata.
- **El menú es determinístico; la IA sólo clasifica el primer mensaje.** El
  modelo devuelve una etiqueta de una lista cerrada y nada más: no redacta las
  respuestas ni decide qué agendar. Si falla o tarda, se cae a las reglas y la
  conversación sigue igual.
- **El bot nunca ofrece un horario que la agenda vaya a rechazar.** Los huecos
  salen de `GET /slots`, que aplica los mismos horarios de atención, bloqueos y
  superposiciones que la pantalla, y el turno se crea por el mismo servicio.
- **Lo que hace el asistente queda firmado.** Agenda con una cuenta propia
  ("Asistente de WhatsApp"), que no entra con contraseña y no se edita desde la
  pantalla de usuarios, así en la ficha se sabe qué cargó el bot y qué una
  persona.

- **La hora del turno se interpreta en la zona horaria del servidor.** Un turno
  cargado como "16:20" se guarda leyendo esa hora en la zona del proceso, y el
  navegador la vuelve a mostrar en la suya. Si no coinciden, el turno aparece
  corrido: por eso los contenedores fijan `TZ` (por defecto
  `America/Argentina/Buenos_Aires`) tanto en desarrollo como en producción. Para
  soportar de verdad a alguien mirando la agenda desde otro huso hay que
  formatear con la zona de la clínica, que ya está guardada pero todavía no se
  usa para esto.

- **El efectivo esperado lo calcula el servidor.** Al cerrar la caja, el número
  contra el que se compara el cajón se recalcula en la API: nunca se toma del
  navegador. Lo único que viaja es lo que la persona contó.
- **Cada cobro guarda en qué sede entró.** El Server Action completa la sede
  activa si el formulario no la manda. Sin eso, con dos mostradores no hay forma
  de saber a qué caja pertenece un cobro.
- **Reabrir borra el cierre.** No se edita: el día vuelve a estar abierto y se
  cierra de nuevo. Sólo administración puede hacerlo.

- **La agenda avisa, no prohíbe.** Fuera de horario, sobre un bloqueo o pisando
  otro turno, la respuesta es un 409 con un código (`AppointmentOutsideHours`,
  `AppointmentBlocked`, `AppointmentConflict`) y la pantalla ofrece "Agendar
  igual". En un consultorio real las excepciones existen: una urgencia entra
  aunque sea domingo.
- **Sin horario cargado no se valida nada.** Un profesional sin tramos se puede
  agendar a cualquier hora: preferimos no molestar a quien todavía no configuró
  su semana antes que inventarle un horario.
- **El bloqueo no cancela lo que ya estaba agendado.** Se cuentan los turnos que
  quedaron adentro y se muestran en la tarjeta para reprogramarlos a mano: que
  el sistema cancele turnos solo es peor que el problema que resuelve.

- **Nadie reparte un rol más alto que el propio.** Un `admin` no crea ni asciende
  a un `owner`, y no toca la cuenta de alguien por encima suyo. Si no, cualquier
  administrador se fabrica un dueño y se queda con el consultorio.
- **El consultorio nunca se queda sin administrador.** No se puede desactivar,
  bajar de rol ni borrar al único `owner`/`admin` activo, ni sacarse el acceso a
  uno mismo. Antes hay que darle ese rol a otra persona.
- **Un usuario que ya entró no se borra, se desactiva.** Igual que con las sedes:
  detrás quedan notas, cobros y turnos que no queremos huérfanos. Sólo se borra
  a quien nunca inició sesión, que es el caso del alta equivocada.

- **Multi-tenant por `clinic_id`.** El `clinicId` viaja en el token y ningún
  endpoint acepta que el cliente lo elija. `PatientsService`, `AppointmentsService`
  y compañía lo reciben como primer argumento y lo aplican siempre.
- **Los schemas Zod son la fuente de verdad.** `be/src/contract/` los define,
  la API los aplica con `ZodValidationPipe` y `fe/` los usa en los formularios.
  Un cliente manipulado no puede saltear la validación.
- **Los Server Actions son una capa fina.** Validan para dar feedback rápido y
  traducen los errores de la API al formato del formulario, pero la lógica y la
  autorización viven en `be/`.
- **La sede activa vive en una cookie** (`odonto_sede`), no en la URL, para que
  recepción no la pierda al navegar.
- **Errores uniformes.** Todo error sale como `{ statusCode, error, message }`,
  con `fieldErrors` en los 400 de validación. Los errores inesperados se loguean
  completos y afuera sale un mensaje genérico: un stack de Postgres revela la
  estructura de la base.
- **Tipografía del sistema.** No se cargan Google Fonts: el build no depende de
  la red y no salen pedidos a terceros desde una app con datos de salud.
- **La plata la calcula Postgres.** Los saldos se suman en SQL con `numeric`:
  acumular importes en punto flotante arrastra centavos de error. Un cargo nace
  sólo cuando la práctica pasa a *realizada*; lo presupuestado no genera deuda.
- **Presupuestar marca el odontograma.** Una práctica sobre una pieza crea el
  hallazgo en estado *planificado* (rojo) y pasa a *realizado* (azul) cuando se
  ejecuta, así el gráfico y el presupuesto no se contradicen. El mapeo de
  práctica a hallazgo es una heurística sobre el nombre: si no reconoce ninguna,
  no marca nada, porque una marca equivocada en una historia clínica es peor que
  ninguna marca.
- **Nada de borrar lo cobrado.** Una práctica realizada o un plan con prácticas
  hechas no se borran: se cancelan. Son parte de la cuenta y de la historia.
- **Nada que ya se usó se borra.** Una sede, un sillón o un profesional con
  turnos agendados se desactivan, nunca se eliminan: borrarlos dejaría la agenda
  histórica sin sede ni dueño. La API contesta 409 y la pantalla ni siquiera
  ofrece el botón. Vale lo mismo para prácticas, obras sociales y planes.
- **Un profesional sin sedes asignadas atiende en todas.** Es el valor por
  defecto a propósito: un consultorio de una sola dirección no tiene que
  configurar nada, y uno con varias filtra las columnas de la agenda marcando
  dónde atiende cada uno.
- **La miniatura la genera el navegador.** La imagen ya está en memoria del
  celular: redimensionarla ahí ahorra datos de la conexión, la galería carga con
  archivos de unos kilobytes, y el servidor no necesita una librería de
  procesamiento de imágenes. Si el navegador no puede decodificar el archivo (un
  HEIC de iPhone, un PDF, un DICOM) no hay miniatura y la galería muestra el
  original o un ícono.
- **Los binarios no se sirven directo.** Cada imagen sale por la API con el
  token de la sesión: la ruta del storage nunca se expone y sin sesión no se ve
  nada. En producción nginx acepta hasta 45 MB por subida (`client_max_body_size`),
  porque una tomografía no entra en el megabyte que trae por defecto.
- **Un recordatorio de turno sale como plantilla aprobada.** WhatsApp no deja
  mandar texto libre a alguien que no escribió en las últimas 24 horas, y un
  aviso de turno casi nunca cae dentro de esa ventana. Por eso cada plantilla
  del sistema guarda el nombre de su plantilla aprobada en Meta y el orden de
  sus variables; el texto libre queda para contestarle a quien escribió recién.
- **La respuesta del paciente mueve el turno.** Un "sí" lo confirma y un "no" lo
  cancela y da de baja los avisos que faltaban, que es lo que hace que el
  recordatorio sirva de verdad. La interpretación se queda corta a propósito:
  ante la duda no toca nada, porque cancelar un turno por error es peor que no
  entender un mensaje.
- **El webhook se valida por firma.** Se compara el HMAC-SHA256 que manda Meta
  contra `WHATSAPP_APP_SECRET`, en tiempo constante y sobre los bytes originales
  del cuerpo. Sin ese secreto el webhook rechaza todo: cualquiera que conociera
  la URL podría cancelar turnos ajenos.
- **Los celulares se normalizan al encolar.** "+54 9 11 1234-5678", "011 15
  1234-5678" y "11 1234 5678" terminan todos en `5491112345678`, que es lo que
  espera WhatsApp: el 0 de larga distancia y el 15 de celular sobran en el
  formato internacional.
- **El calendario va en un solo sentido.** Del consultorio al calendario
  personal, nunca al revés. Un cambio hecho en Google no vuelve a la agenda:
  la fuente de verdad es el sistema, y el evento externo lo dice en su propia
  descripción para que nadie lo use como agenda de ida y vuelta.
- **El nombre del paciente no sale por defecto.** Un turno odontológico con
  nombre y apellido es un dato de salud, y una vez que llega a un servicio de
  terceros deja de estar bajo control del consultorio. Por eso el evento viaja
  con las iniciales y la práctica, y mandar el nombre completo es un interruptor
  que el profesional prende sabiendo lo que hace.
- **Los tokens de Google se guardan cifrados.** AES-256-GCM con `ENCRYPTION_KEY`
  (`be/src/common/crypto.ts`): un refresh token en claro es acceso permanente al
  calendario de esa persona. Sin esa variable la API se niega a guardar la
  conexión en vez de guardarla insegura, y los tokens nunca vuelven a salir por
  la API.
- **La cola sobrevive a la caída.** Cada turno que cambia deja una fila en
  `calendar_events`; un worker dentro de la API la procesa cada minuto con
  reintentos de espera creciente (1, 5, 15, 60 y 180 minutos). Un error
  definitivo — credenciales revocadas, turno inexistente — se marca fallido de
  una en vez de golpear la API de Google en vano. Sin credenciales configuradas
  corre un driver simulado que registra todo sin salir a la red: el circuito
  completo se puede probar sin cuenta de Google.
- **El nomenclador no se borra, se desactiva.** Una práctica que ya se usó en
  un turno o en un presupuesto deja huecos si desaparece: la API devuelve 409 y
  la pantalla ofrece desactivarla. Lo mismo con una obra social o un plan que
  tenga pacientes.
- **El importador previsualiza siempre.** El mismo parser corre en el navegador
  y en el servidor, y con `dryRun` la API contesta exactamente qué iba a hacer
  sin escribir nada. El código de la práctica es la clave: si ya existe se
  actualiza, si no se crea.
- **Los importes se leen como los escribe la gente.** `18.500,50`, `18500.5`,
  `$ 28.500` y `1,234.56` entran todos. Cuando hay un solo separador seguido de
  tres dígitos se asume que separa miles: en un arancel, `28.500` son
  veintiocho mil quinientos.
- **El precio pactado gana sobre el arancel propio.** Al presupuestarle a un
  paciente, si su plan tiene precio pactado para esa práctica se usa ese (y se
  marca si requiere autorización); si no, vale el arancel del consultorio.
- **El consentimiento firmado es inmutable.** Cada documento guarda su propia
  copia del texto y la versión de la plantilla con la que se emitió, así que
  editar una plantilla no cambia lo que alguien ya firmó. Un consentimiento
  firmado no se edita ni se borra: se anula con su motivo y el PDF sigue
  disponible, porque es la prueba de lo que se firmó.
- **La firma viaja como vectores, no como imagen.** Se guardan los trazos
  normalizados de 0 a 1 sobre el recuadro: pesan unos kilobytes, se dibujan
  nítidos en el PDF y en pantalla a cualquier tamaño, y se pueden volver a
  verificar. La IP la manda `fe/` en una cabecera propia, nunca el navegador
  que firma.
- **El PDF se arma a mano.** `be/src/modules/consents/pdf.ts` escribe el
  documento con las fuentes base (Helvetica), sin librerías: son unas pocas
  páginas de texto y una firma vectorial, y la imagen de producción no carga
  una dependencia más por eso.
- **Las plantillas que trae el sistema son un punto de partida.** Están
  redactadas en lenguaje claro y con los riesgos habituales de cada práctica,
  pero cada profesional las tiene que revisar y adaptar a su práctica y a la
  normativa que le aplique.
- **Baja lógica de pacientes.** `DELETE /patients/:id` marca `is_active = false`;
  la historia clínica nunca se borra.
- **Zona horaria.** Los turnos se guardan en `timestamptz`. En producción
  conviene fijar `TZ=America/Argentina/Buenos_Aires` en los dos procesos para
  que los rangos de "día" coincidan con los del consultorio.

## Próximos pasos sugeridos

1. Credenciales reales de WhatsApp y Google Calendar: los dos circuitos están
   completos pero corren en modo simulado.
2. Poner el sistema en un servidor: dominio, HTTPS, secretos en un gestor y una
   restauración de backup probada de verdad.
3. Login propio en `be/` con access + refresh tokens, para habilitar clientes
   móviles sin depender de `fe/`.
4. Storage S3/R2 para las imágenes cuando el disco del servidor quede chico
   (`StorageService` ya está detrás de una interfaz).
5. Lista de espera para avisar cuando se libera un turno.
6. Migrar `middleware` a `proxy.ts`: Next 16 lo deprecó y avisa en cada arranque.

## Agente de voz (opcional)

Un asistente por voz que convive con la interfaz de siempre: no reemplaza nada.

- **Micrófono**: botón flotante en toda la app. Con la *palabra de activación* (por defecto "odonto") queda escuchando; sin ella, se toca y se habla. Se configura en el ícono de ajustes del botón.
- **Qué entiende** (reglas en español, sin IA): abrir paciente, odontograma ("extracción de pieza 18", "caries en la 36 oclusal", "leé cada pieza"), presupuesto ("agregá un implante", "precio del implante novecientos cincuenta mil", "descuento del diez por ciento", "mandá el presupuesto por WhatsApp"), radiografías, video educativo ("explicale el implante") y consentimiento por QR. Decí "ayuda" para ver ejemplos.
- **Confirmación**: lo que escribe en la historia clínica pide "¿Confirmás?" salvo que se active "Guardar sin confirmar".
- **Pantalla del consultorio**: abrir `/pantalla` (con sesión iniciada) en la TV. Muestra escuchando / procesando / guardado, el odontograma, el presupuesto con el precio tachado, la radiografía, el video y el QR.
- **Firma por QR**: el paciente escanea y firma en `/firmar/<token>` desde su celular (token de un solo uso, 30 min). `PUBLIC_APP_URL` debe ser una URL que el celular alcance (en desarrollo, la IP de la PC, no `localhost`).
- **Endpoints**: `POST /voice/command`, `POST /voice/status`, `GET /voice/screen`, `GET /voice/screen/stream` (SSE), `GET|POST /public/consents/:token[/sign]`.
- **Pruebas**: `npm run test:voice -w @odonto/be` y, con API y base levantadas, `npm run test:voice:e2e -w @odonto/be`.
- **Privacidad**: el reconocimiento lo hace el navegador (Chrome/Edge) y su proveedor procesa el audio. Requiere HTTPS o localhost.
- **Límites**: "leé cada pieza" lee los hallazgos del odontograma, no interpreta la imagen de la radiografía; el video es una explicación paso a paso; WhatsApp sigue simulado hasta tener credenciales de Meta; el estado de pantalla vive en memoria (una sola instancia de la API).
