# 1. Build the web page
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# 2. Serve it with nginx, which also passes requests on to Chess.com
FROM nginx:1.29-alpine
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 \
    NGINX_ENVSUBST_FILTER="CONTACT|NGINX_LOCAL_RESOLVERS" \
    CONTACT="self-hosted"
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
