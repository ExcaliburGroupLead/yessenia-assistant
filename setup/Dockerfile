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
COPY dashboard/schema.json ./dashboard/schema.json
RUN pnpm build:setup

FROM node:22.24.0-bookworm-slim
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist/setup ./dist/setup
COPY --chown=node:node setup/start.sh /app/setup.sh
USER node
CMD ["/bin/sh", "/app/setup.sh"]
