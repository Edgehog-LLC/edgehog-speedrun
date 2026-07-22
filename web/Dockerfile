# Quill web — Next.js in dev mode so local edits under ./web hot-reload
# via the compose bind mount.
FROM node:18-alpine

WORKDIR /app/web

COPY web/package.json web/package-lock.json web/.npmrc ./
RUN npm ci

COPY proto /app/proto
COPY web .

EXPOSE 3000

CMD ["sh", "./docker-entrypoint.sh"]
