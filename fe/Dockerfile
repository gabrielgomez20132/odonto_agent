# syntax=docker/dockerfile:1
#
# Aplicacion web (Next.js). Se construye desde la RAIZ del monorepo:
#   docker build -f fe/Dockerfile -t odonto-web .

ARG NODE_VERSION=22-alpine

# ---------------------------------------------------------------------------
# deps: dependencias de todo el workspace.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY be/package.json ./be/
COPY fe/package.json ./fe/
# npm con workspaces sube (hoistea) casi todo a /app/node_modules, asi que
# be/node_modules y fe/node_modules pueden no existir. Las etapas que vienen
# despues los copian igual, por eso los creamos aunque queden vacios.
RUN npm ci \
 && mkdir -p be/node_modules fe/node_modules

# ---------------------------------------------------------------------------
# build: compila Next en modo standalone.
# El build necesita be/src/contract porque fe importa de ahi los schemas Zod.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/be/node_modules ./be/node_modules
COPY --from=deps /app/fe/node_modules ./fe/node_modules
COPY package.json package-lock.json ./
COPY be/package.json ./be/
COPY be/src/contract ./be/src/contract
COPY fe ./fe

# El build valida el entorno, asi que necesita valores presentes aunque sean
# de relleno: los reales llegan por variables de entorno al arrancar.
ENV AUTH_SECRET=build-time-placeholder-secret
ENV SERVICE_JWT_SECRET=build-time-placeholder-secret-de-32-caracteres
ENV API_URL=http://api:4000/api/v1

RUN npm run build -w @odonto/fe

# ---------------------------------------------------------------------------
# runner: solo la salida standalone. No hay node_modules completos ni codigo
# fuente: Next ya dejo adentro lo que hace falta.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN apk add --no-cache tini

# La salida standalone conserva la estructura del monorepo: server.js queda
# bajo fe/ y los estaticos hay que copiarlos aparte.
COPY --from=build --chown=node:node /app/fe/.next/standalone ./
COPY --from=build --chown=node:node /app/fe/.next/static ./fe/.next/static
COPY --from=build --chown=node:node /app/fe/public ./fe/public

USER node
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=25s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "fe/server.js"]

# ---------------------------------------------------------------------------
# dev: hot reload. El codigo llega por bind mount.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS dev
WORKDIR /app
ENV NODE_ENV=development
ENV NEXT_TELEMETRY_DISABLED=1
# En Windows y macOS los bind mounts no emiten eventos de archivo: sin polling
# el hot reload no se entera de los cambios.
ENV WATCHPACK_POLLING=true
ENV CHOKIDAR_USEPOLLING=true
RUN apk add --no-cache tini
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/be/node_modules ./be/node_modules
COPY --from=deps /app/fe/node_modules ./fe/node_modules
COPY package.json package-lock.json ./
# fe importa "@odonto/be/contract", que npm resuelve por el symlink del
# workspace: sin el package.json de be, Next no encuentra el paquete. El codigo
# de los contratos entra por bind mount desde el compose.
COPY be/package.json ./be/
EXPOSE 3000
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["npm", "run", "dev", "-w", "@odonto/fe"]
