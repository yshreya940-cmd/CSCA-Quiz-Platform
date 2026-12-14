# Multi-stage production Dockerfile for DigitalOcean App Platform / Droplet
FROM node:22-alpine AS builder

WORKDIR /app

# Copy package descriptors
COPY package*.json tsconfig.json vite.config.ts ./

# Install all dependencies including devDependencies for build
RUN npm ci

# Copy full source tree
COPY . .

# Build Vite frontend
RUN npm run build && npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=build/server.mjs

# Production runner stage
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

# Copy package descriptors
COPY package*.json ./

# Server is compiled at build time; no runtime installs or development tools.
RUN npm ci --omit=dev

# Copy built frontend assets and server file
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/build/server.mjs ./server.mjs
COPY --from=builder --chown=node:node /app/src/data/pastPapers.json /app/src/data/extractedQuestions.json ./src/data/
COPY --from=builder --chown=node:node /app/server/data ./server/data
# Tutor reads the same original crops rendered by the frontend.
COPY --from=builder --chown=node:node /app/public/extracted-questions ./public/extracted-questions

# Expose standard web port
EXPOSE 8080

USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "server.mjs"]
