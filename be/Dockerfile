# syntax=docker/dockerfile:1
#
# API REST (NestJS). Se construye desde la RAIZ del monorepo, porque el
# package-lock y los workspaces viven ahi:
#   docker build -f be/Dockerfile -t odonto-api .

ARG NODE_VERSION=22-alpine

# ---------------------------------------------------------------------------
# deps: instala todas las dependencias del workspace una sola vez.
# Copiamos solo los package.json antes del codigo para que Docker reutilice
# esta capa mientras no cambien las dependencias.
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
# build: compila TypeScript a dist/
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/be/node_modules ./be/node_modules
COPY package.json package-lock.json ./
COPY be ./be
RUN npm run build -w @odonto/be

# ---------------------------------------------------------------------------
# prod-deps: el mismo install pero sin dependencias de desarrollo.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY be/package.json ./be/
COPY fe/package.json ./fe/
# npm con workspaces sube (hoistea) casi todo a /app/node_modules, asi que
# be/node_modules y fe/node_modules pueden no existir. Las etapas que vienen
# despues los copian igual, por eso los creamos aunque queden vacios.
RUN npm ci --omit=dev --ignore-scripts \
 && mkdir -p be/node_modules fe/node_modules

# ---------------------------------------------------------------------------
# runner: imagen final. Solo dist, node_modules de produccion y las
# migraciones SQL que necesita el contenedor de migrate.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

# tini reenvia las senales: sin el, docker stop tarda 10s en matar Node.
RUN apk add --no-cache tini

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=prod-deps --chown=node:node /app/be/node_modules ./be/node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node be/package.json ./be/
COPY --from=build --chown=node:node /app/be/dist ./be/dist
COPY --chown=node:node be/drizzle ./be/drizzle

USER node
EXPOSE 4000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "be/dist/main.js"]

# ---------------------------------------------------------------------------
# dev: imagen para desarrollo con hot reload. El codigo llega por bind mount,
# asi que aca solo viven las dependencias.
# ---------------------------------------------------------------------------
FROM node:${NODE_VERSION} AS dev
WORKDIR /app
ENV NODE_ENV=development
RUN apk add --no-cache tini
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/be/node_modules ./be/node_modules
COPY --from=deps /app/fe/node_modules ./fe/node_modules
COPY package.json package-lock.json ./
EXPOSE 4000
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["npm", "run", "dev", "-w", "@odonto/be"]
