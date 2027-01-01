FROM alpine:3.25 AS sandbox
RUN apk add --no-cache gcc musl-dev linux-headers
COPY shared/runner.c /
RUN gcc -O2 -static -o /runner /runner.c

FROM rust:1.101-slim

# g++ compiles the judge programs of interactive problems
RUN apt-get update && apt-get install -y --no-install-recommends g++ && rm -rf /var/lib/apt/lists/*

ENV PRIVATE_DIRS="/usr/local/cargo /usr/local/rustup"

WORKDIR /exc/
COPY --from=sandbox /runner ./
COPY --chmod=755 shared/entrypoint.sh shared/close-storage.sh ./
COPY languages/rust/language.sh ./

# What the executioner expects of this image, checked when it starts: see runtimeVersion in internal/executor/docker.go
LABEL colosseum.runtime.version="2"

ENTRYPOINT ["/exc/entrypoint.sh"]
