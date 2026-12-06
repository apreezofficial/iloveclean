# A single stage also works with hosts that execute Dockerfile instructions
# directly and cannot resolve COPY --from between named build stages.
FROM node:22-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
# Keep build tools even when the deployment host supplies NODE_ENV=production.
RUN npm ci --include=dev
COPY . .
RUN npm run build
RUN npm prune --omit=dev
RUN chown -R node:node .

ENV NODE_ENV=production
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "start"]
