# Deliberately no ARG declarations: inherited Railway app/provider variables must
# not enter install/build. Use only the explicit source context below.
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
RUN touch /opt/isolated-review-build && pnpm build && node -e 'require("node:fs").writeFileSync("dist/review-build.json", JSON.stringify({profile:"isolated-docker-review-v1"}))'

# The review bundle embeds the app; ordinary standalone entry points are unusable.
RUN node -e 'for (const p of ["dist/index.js", "dist/reconcile.js"]) require("node:fs").writeFileSync(p, "throw new Error(\"Use isolated review launcher\");\n")'

FROM node:22.24.0-bookworm-slim AS runtime
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --chown=node:node review/entrypoint.sh /app/review-entrypoint.sh
USER node
ENTRYPOINT ["/bin/sh", "/app/review-entrypoint.sh"]
