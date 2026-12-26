FROM node:24.24.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY index.html vite.config.js ./
COPY src/ src/
ARG APP_TIMEZONE=Asia/Kolkata
RUN VITE_APP_TIMEZONE="$APP_TIMEZONE" VITE_API_BASE_URL=/api npm run build

FROM nginx:1.30.9-alpine
COPY nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist/ /app/
USER nginx
EXPOSE 8080
ENTRYPOINT ["nginx", "-g", "daemon off;"]
