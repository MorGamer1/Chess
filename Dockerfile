# 1. Build the web page and the server
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# 2. Run them. The database is in /data, which should be a volume.
FROM node:24-alpine
ENV NODE_ENV=production DATABASE=/data/chess.db
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 8080
CMD ["node", "--disable-warning=ExperimentalWarning", "dist-server/main.js"]
