FROM alpine:3.25 AS sandbox
RUN apk add --no-cache gcc musl-dev linux-headers
COPY shared/runner.c /
RUN gcc -O2 -static -o /runner /runner.c

FROM gcc:16

WORKDIR /exc/
COPY --from=sandbox /runner ./
COPY --chmod=755 shared/entrypoint.sh shared/close-storage.sh ./
COPY languages/gcc/language.sh ./

# What the executioner expects of this image, checked when it starts: see runtimeVersion in internal/executor/docker.go
LABEL colosseum.runtime.version="2"

ENTRYPOINT ["/exc/entrypoint.sh"]
