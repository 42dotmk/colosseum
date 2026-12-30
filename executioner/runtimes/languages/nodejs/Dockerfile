FROM gcc:16 AS sandbox
COPY shared/runner.c /
RUN gcc -O2 -static -o /runner /runner.c -lm

FROM node:26

WORKDIR /opt/typescript/
COPY languages/nodejs/package.json languages/nodejs/package-lock.json ./
RUN npm ci

WORKDIR /exc/
COPY --from=sandbox /runner ./
COPY --chmod=755 shared/entrypoint.sh shared/close-storage.sh ./
COPY languages/nodejs/language.sh ./

# What the executioner expects of this image, checked when it starts: see RUNTIME_VERSION in languages/docker.ts
LABEL colosseum.runtime.version="2"

ENTRYPOINT ["/exc/entrypoint.sh"]
