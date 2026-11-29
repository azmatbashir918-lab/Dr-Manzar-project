FROM node:24-bookworm-slim AS web
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
# Public, non-secret build mode only. Never reference secret build arguments.
ARG DEPLOYMENT_MODE
ENV VITE_DEPLOYMENT_MODE=${DEPLOYMENT_MODE}
ARG VITE_PUBLIC_CONTACT_EMAIL
ARG VITE_PUBLIC_CONTACT_PHONE
ARG VITE_PUBLIC_CONTACT_LOCATION
ARG VITE_PUBLIC_FACEBOOK_URL
ARG VITE_PUBLIC_INSTAGRAM_URL
ARG VITE_PUBLIC_YOUTUBE_URL
ENV VITE_PUBLIC_CONTACT_EMAIL=${VITE_PUBLIC_CONTACT_EMAIL} \
    VITE_PUBLIC_CONTACT_PHONE=${VITE_PUBLIC_CONTACT_PHONE} \
    VITE_PUBLIC_CONTACT_LOCATION=${VITE_PUBLIC_CONTACT_LOCATION} \
    VITE_PUBLIC_FACEBOOK_URL=${VITE_PUBLIC_FACEBOOK_URL} \
    VITE_PUBLIC_INSTAGRAM_URL=${VITE_PUBLIC_INSTAGRAM_URL} \
    VITE_PUBLIC_YOUTUBE_URL=${VITE_PUBLIC_YOUTUBE_URL}
RUN npm run build

FROM node:24-bookworm-slim AS api-dependencies
WORKDIR /build/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY --from=api-dependencies /build/backend/node_modules ./node_modules
COPY backend/package*.json ./
COPY backend/src ./src
COPY --from=web /build/frontend/dist /app/frontend/dist
RUN mkdir -p /app/backend/data && chown -R node:node /app
USER node
ENV HOST=0.0.0.0 PORT=8000 FRONTEND_DIRECTORY=/app/frontend/dist FFMPEG_PATH=/usr/bin/ffmpeg
EXPOSE 8000
CMD ["node", "src/server.js"]
