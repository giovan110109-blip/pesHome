FROM node:22-alpine AS builder

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY download/ ./download/
COPY admin/ ./admin/
COPY src/ ./src/
ARG VITE_PET_GAME_PLUGINS_ADMIN=0
ARG VITE_GIOVAN_GAME_PLUGIN_ASSET_ORIGIN=
ENV VITE_PET_GAME_PLUGINS_ADMIN=${VITE_PET_GAME_PLUGINS_ADMIN}
ENV VITE_GIOVAN_GAME_PLUGIN_ASSET_ORIGIN=${VITE_GIOVAN_GAME_PLUGIN_ASSET_ORIGIN}
RUN npm run build

FROM nginx:1.28-alpine

ENV PETS_SITE_ADMIN_ENABLED=0
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY nginx/pets-admin.proxy.conf /etc/nginx/pets-admin.proxy.conf
COPY --from=builder /app/dist/ /usr/share/nginx/html/
