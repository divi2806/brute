FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --include=dev && npm run db:generate && npm prune --omit=dev
COPY scripts ./scripts
COPY src/lib ./src/lib
COPY tsconfig.json ./
USER node
CMD ["node", "scripts/start.mjs"]
