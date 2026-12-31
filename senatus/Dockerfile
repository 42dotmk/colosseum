FROM node:26-alpine

WORKDIR /app

COPY lib/queue/package.json lib/queue/package-lock.json /app/lib/queue/
WORKDIR /app/lib/queue
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY senatus/package.json senatus/package-lock.json /app/senatus/
WORKDIR /app/senatus
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

COPY lib/queue /app/lib/queue/
WORKDIR /app/lib/queue
RUN npm run build

COPY senatus /app/senatus/
WORKDIR /app/senatus
# Before the build, so that the admin leaves out the plugins that production does not have
ENV NODE_ENV=production
RUN npm run build

CMD ["npm", "start"]
