# Builds the web app, then runs the server on plain Node: it needs no installed packages at run time.
FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npx vite build

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production OUTPACE_HOST=0.0.0.0
COPY package.json ./
COPY server ./server
COPY shared ./shared
COPY --from=build /app/dist ./dist
# The ledger and its backups live in volumes, owned by the user the app runs as.
RUN mkdir data data-backups && chown node:node data data-backups
USER node
EXPOSE 8790
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD node -e "fetch('http://127.0.0.1:8790/').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
CMD ["node", "server/index.ts"]
