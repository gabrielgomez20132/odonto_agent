<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:odonto-project-notes -->

## Notas de este proyecto

- Monorepo con npm workspaces: `be/` (`@odonto/be`, la API REST en NestJS) y
  `fe/` (esta app). Son dos procesos: la API en el 4000 y la web en el 3000.
- **Esta app no toca la base de datos.** Todo pasa por `src/server/api.ts`, que
  firma el token de servicio y llama a la API. Si hace falta un dato nuevo, se
  agrega el endpoint en `be/`, no una consulta acá.
- El `.env` está en la **raíz del monorepo**, no en `fe/`. Lo carga
  `next.config.ts` con dotenv y lo valida `src/lib/env.ts`.
- Los schemas Zod vienen de `@odonto/be/contract`: son los mismos que usa la
  API para validar el body. No los dupliques.
- Los archivos de `src/server/` llevan `import "server-only"`. No los importes
  desde componentes de cliente.
- Los Server Actions son una capa fina: validan, llaman a la API y traducen el
  error. La autorización real vive en los guards de `be/`.
- No se usan Google Fonts a propósito (build sin red, sin pedidos a terceros).

<!-- END:odonto-project-notes -->
