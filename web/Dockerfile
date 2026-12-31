FROM node:26-alpine AS build-step

WORKDIR /app

COPY package.json package-lock.json ./

RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

ARG VITE_SENATUS_URL=https://senatus.colosseum.dev
ENV VITE_SENATUS_URL=$VITE_SENATUS_URL
ARG VITE_LSP_URL
ENV VITE_LSP_URL=$VITE_LSP_URL

COPY . .

RUN npm run build

FROM nginx:1.31-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build-step /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
