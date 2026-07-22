# Quill feed engine — runs in watch mode so local edits under ./feed
# hot-reload via the compose bind mount.
FROM node:22-alpine

WORKDIR /app/feed

COPY feed/package.json feed/package-lock.json feed/.npmrc ./
RUN npm ci

COPY proto /app/proto
COPY feed .

EXPOSE 4001 50051

CMD ["npm", "run", "dev"]
