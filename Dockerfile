FROM node:20-slim AS builder


RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    gcc \
    && rm -rf /var/lib/apt/lists/*


WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .


FROM node:20-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY package*.json ./

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/src ./src
RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3000

CMD ["node", "src/index.js"]
