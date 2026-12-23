FROM node:22.24.0-bookworm-slim AS build
WORKDIR /app
RUN npm install --global pnpm@10.4.1
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod=false
COPY client ./client
COPY server ./server
COPY shared ./shared
COPY drizzle ./drizzle
COPY vite.config.ts tsconfig.json ./
RUN pnpm build:dashboard

FROM node:22.24.0-bookworm-slim
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist/dashboard ./dist/dashboard
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --chown=node:node dashboard/start.sh /app/dashboard.sh
COPY --chown=node:node dashboard/prepare.sh dashboard/prepare.mjs dashboard/schema-check.mjs dashboard/schema.json /app/dashboard/
USER node
CMD ["/bin/sh", "/app/dashboard.sh"]
