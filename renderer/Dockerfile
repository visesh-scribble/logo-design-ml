# D Menu drawing service on Render (or any Docker host). Build from the repository root:
#   docker build -f renderer/Dockerfile .
# It needs Chrome, which Render's plain Node runtime doesn't have, so this image brings Chromium.
FROM node:22-slim

# Chromium, plus fonts so names in Malayalam, Hindi, Tamil etc. and emoji draw correctly
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-noto-core fonts-noto-color-emoji ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Only what the service reads: its own code, the PDF helper and the built website (render.html and assets)
WORKDIR /app
COPY renderer/ renderer/
COPY frontend/src/shared/ frontend/src/shared/
COPY restaurant-studio/public/ restaurant-studio/public/

# Listen for Render (it gives PORT); Chrome's sandbox doesn't work inside this container. Never run as root.
ENV CHROME_PATH=/usr/bin/chromium CHROME_NO_SANDBOX=1 HOST=0.0.0.0 NODE_ENV=production
USER node
WORKDIR /app/renderer
CMD ["node", "server.mjs"]
