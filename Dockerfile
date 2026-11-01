# Alpha LIMS - production image (non-root, minimal, read-only friendly)
FROM node:26-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:26-bookworm-slim
ENV NODE_ENV=production PORT=4300 ALPHA_HOST=0.0.0.0 ALPHA_DATA=/data
RUN apt-get update && apt-get install -y --no-install-recommends tini tar ca-certificates && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /data /backups && chown node:node /data /backups
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node public ./public
COPY --chown=node:node deploy/backup.js deploy/docker/entrypoint.sh ./deploy/
RUN chmod +x ./deploy/entrypoint.sh
USER node
VOLUME ["/data", "/backups"]
EXPOSE 4300
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4300)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--", "/app/deploy/entrypoint.sh"]
CMD ["node", "server/index.js"]
