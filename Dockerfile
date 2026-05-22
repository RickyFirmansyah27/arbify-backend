# ─── Stage 1: Builder ────────────────────────────────────────────────────────
# Install native build tools needed to compile better-sqlite3.
FROM node:20-slim AS builder

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    gcc \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

# ─── Stage 2: Runner ─────────────────────────────────────────────────────────
# Lean production image — no build tools, just the compiled app.
FROM node:20-slim AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
# SQLite database lives on a persistent Fly.io volume mounted at /data
ENV DB_PATH=/data/crypto.db

# Create the volume mount point and hand ownership to the non-root user
RUN mkdir -p /data && chown -R node:node /data /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/src ./src
COPY package*.json ./

USER node

EXPOSE 3000

# Fly.io health check — polls /api/market/health every 30 s
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/market/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/index.js"]
