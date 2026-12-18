# Build the Vite SPA, then serve it with nginx.
# Prod never needs Node/npm on the host — only Docker.

FROM node:22-bookworm-slim AS build

WORKDIR /src/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
# vite.config outDir is ../site/dist → /src/site/dist
RUN npm run build

FROM nginx:stable-trixie

COPY --from=build /src/site/dist /var/www/dist
COPY config/default.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
