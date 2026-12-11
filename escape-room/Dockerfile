# syntax=docker/dockerfile:1

# ─── שלב הבנייה: התקנה, בדיקת טיפוסים, בדיקות ובנייה ───
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY scripts ./scripts
COPY shared ./shared
COPY server ./server
COPY client ./client
COPY tests ./tests
RUN npm test && npm run build && npm prune --omit=dev

# ─── שלב ההרצה: רק מה שצריך ───
FROM node:22-alpine
ENV NODE_ENV=production PORT=3000
WORKDIR /app
USER node
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/shared/puzzles.json ./shared/puzzles.json
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.cjs"]
