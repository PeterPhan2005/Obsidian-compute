FROM node:24-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci --workspace @obsidian/frontend

FROM dependencies AS recommendation-assets
COPY frontend/scripts/prepare-recommendation-assets.mjs frontend/scripts/prepare-recommendation-assets.mjs
COPY frontend/src/recommendation-model.js frontend/src/recommendation-model.js
COPY frontend/third-party frontend/third-party
RUN npm run prepare:recommendations -w frontend

FROM dependencies AS bundle
COPY frontend frontend
RUN npm --ignore-scripts run build -w frontend

FROM nginx:alpine
# Keep the model below the changing bundle so containerd can reuse its snapshot.
COPY --link --from=recommendation-assets /app/frontend/public/recommendation-assets/ /usr/share/nginx/html/recommendation-assets/
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --link --from=bundle /app/frontend/dist/ /usr/share/nginx/html/
