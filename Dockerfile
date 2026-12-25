FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY api api
COPY migrations migrations
COPY package.json model.ts batch.ts ./
RUN mkdir -p data/images && chown -R node:node data
USER node
EXPOSE 3000
CMD ["node","api/node.ts"]
