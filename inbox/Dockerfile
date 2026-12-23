# Build exclusively from one prepared dist/inbox-services/<role> directory.
FROM node:22.24.0-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070
WORKDIR /app
COPY service.cjs /app/service.cjs
USER node
ENTRYPOINT ["node","/app/service.cjs"]
