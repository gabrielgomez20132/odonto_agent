# @odonto/be

API REST del sistema, en NestJS. Es el único proceso que habla con PostgreSQL.

La puesta en marcha, la autenticación y la lista de endpoints están en el
[README de la raíz del monorepo](../README.md). Con la API levantada, la
documentación interactiva está en http://localhost:4000/docs.

## Mapa del código

```
src/
├── main.ts               bootstrap, CORS, prefijo /api/v1 y Swagger
├── app.module.ts         módulos y los dos guards globales
├── config/env.ts         variables de entorno validadas con Zod
├── contract/             schemas Zod y tipos que comparte con fe/
├── common/
│   ├── guards/           JwtAuthGuard, RolesGuard, ServiceKeyGuard
│   ├── decorators/       @CurrentUser, @MinRole, @Public
│   ├── pipes/            ZodValidationPipe
│   ├── filters/          respuesta de error uniforme
│   └── types.ts          RequestUser y jerarquía de roles
├── database/
│   ├── schema/           tablas Drizzle
│   ├── client.ts         pool y instancia de Drizzle
│   ├── database.module.ts  provider global (token DRIZZLE)
│   ├── migrate.ts, seed.ts, reset.ts
├── modules/              auth, clinic, patients, appointments,
│                         reminders, files, analytics, health
└── constants/teeth.ts    numeración FDI y helpers de piezas
```

## Cómo se agrega un endpoint

1. Definí el schema Zod y el tipo de respuesta en `src/contract/`.
2. Poné la lógica en el service del módulo, recibiendo `clinicId` (o el
   `RequestUser` completo) como primer argumento.
3. Exponelo en el controller con `@Body(zodBody(schema))` y, si hace falta
   restringirlo, `@MinRole("admin")`.
4. Agregá el caso a `test/api.e2e.mjs` y corré `npm run test:api`.

Todo endpoint exige token salvo que lo marques con `@Public()`: el
`JwtAuthGuard` está registrado como guard global.
