FROM node:22-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY tsconfig.json ./
COPY public/ public/
COPY src/ src/
COPY server/ server/
RUN npm run build && mkdir -p /app/.clocktower && chown node:node /app/.clocktower

ENV NODE_ENV=production
EXPOSE 3000
USER node
CMD ["node", "server/index.cjs"]
