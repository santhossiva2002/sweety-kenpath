FROM node:22-bookworm-slim AS web-build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/ ./
COPY --from=web-build /app/client/dist /app/client/dist
ENV FRONTEND_DIST=/app/client/dist
USER node
EXPOSE 3001
CMD ["sh", "-c", "npm run migrate && exec npm start"]
