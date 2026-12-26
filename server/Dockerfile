FROM node:24.24.0-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && node -e "require('bcrypt').hashSync('build-check', 4)" \
    && npm cache clean --force
COPY *.js ./
COPY controllers/ controllers/
COPY middleware/ middleware/
COPY routes/ routes/
COPY utils/ utils/
COPY validation/ validation/
COPY db/ db/
USER node
CMD ["node", "index.js"]
