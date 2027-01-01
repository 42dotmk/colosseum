FROM node:26-alpine

# clangd answers the editor; g++ brings the C++ standard library headers it reads
RUN apk add --no-cache clang-extra-tools g++

WORKDIR /app

COPY package.json package-lock.json ./

RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund

COPY server.ts ./

ENV NODE_ENV=production LSP_HOST=0.0.0.0

USER node

EXPOSE 3030

CMD ["node", "server.ts"]
