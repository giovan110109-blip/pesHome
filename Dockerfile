FROM node:22-alpine AS builder

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY download/ ./download/
COPY admin/ ./admin/
COPY src/ ./src/
RUN npm run build

FROM nginx:1.28-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx/pets-admin.proxy.conf /etc/nginx/pets-admin.proxy.conf
COPY --from=builder /app/dist/ /usr/share/nginx/html/
