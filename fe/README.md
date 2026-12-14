# @odonto/fe

Aplicación web del sistema, en Next.js (App Router). No tiene driver de base de
datos: todo lo pide por HTTP a la API de `be/`.

La puesta en marcha y el modelo de datos están en el
[README de la raíz del monorepo](../README.md).

## Mapa del código

```
src/
├── app/
│   ├── (app)/            rutas con sesión: panel, agenda, pacientes, ...
│   ├── login/            pantalla de acceso y su Server Action
│   └── api/              Auth.js y el buscador que llama el navegador
├── components/
│   ├── ui/               componentes shadcn/ui (Radix + cva)
│   ├── agenda/           grilla diaria/semanal/mensual y diálogo de turnos
│   ├── patients/         formulario, buscador y línea de tiempo
│   ├── panel/            tarjetas de métricas y gráfico de actividad
│   └── layout/           sidebar, selector de sede y menú de usuario
├── lib/
│   ├── validations/      re-exporta los schemas Zod del contrato de be/
│   ├── agenda.ts         rangos, navegación y posicionamiento de la grilla
│   ├── format.ts         fechas, moneda y nombres en es-AR
│   └── auth/             configuración de Auth.js (edge + node)
└── server/
    ├── api.ts            cliente HTTP que firma el token de servicio
    ├── session.ts        sesión y roles
    ├── clinic.ts / patients.ts / appointments.ts / analytics.ts
    └── actions/          Server Actions (capa fina sobre la API)
```

## Reglas

- Nada de `fetch` a la API desde componentes: siempre por `src/server/api.ts`,
  que es quien firma el token de servicio.
- Los archivos de `src/server/` llevan `import "server-only"`.
- Los schemas de validación se importan de `@odonto/be/contract`, no se copian.
