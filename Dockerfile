FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DB_PATH=/var/lib/worfect/worfect.sqlite
COPY --chown=node:node server.mjs package.json ./
COPY --chown=node:node public/ ./public/
COPY --chown=node:node service/ ./service/
RUN mkdir -p /var/lib/worfect && chown node:node /var/lib/worfect
USER node
VOLUME ["/var/lib/worfect"]
EXPOSE 3000
CMD ["node","server.mjs"]
