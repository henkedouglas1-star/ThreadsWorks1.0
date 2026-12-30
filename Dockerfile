FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN THREADSWORKS_TEST_OFFLINE=1 npm run validate
ARG BUILD_REPOSITORY=""
ARG BUILD_COMMIT_SHA=""
RUN node scripts/release/write-source.cjs /opt/threadsworks-source.json "$BUILD_REPOSITORY" "$BUILD_COMMIT_SHA"

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /opt/threadsworks-source.json /opt/threadsworks-source.json
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/firebase-applet-config.json ./
COPY --from=build --chown=node:node /app/server/hookLibrary.json ./server/hookLibrary.json
COPY --from=build --chown=node:node /app/knowledge ./knowledge
COPY --from=build --chown=node:node /app/public ./public
RUN chown node:node /app
USER node
EXPOSE 3000
CMD ["node", "dist/server.cjs"]
