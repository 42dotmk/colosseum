FROM gcc:16 AS sandbox
COPY shared/runner.c /
RUN gcc -O2 -static -o /runner /runner.c -lm

FROM rust:1.100

ENV PRIVATE_DIRS="/usr/local/cargo /usr/local/rustup"

WORKDIR /exc/
COPY --from=sandbox /runner ./
COPY --chmod=755 shared/entrypoint.sh shared/close-storage.sh ./
COPY languages/rust/language.sh ./

# What the executioner expects of this image, checked when it starts: see RUNTIME_VERSION in languages/docker.ts
LABEL colosseum.runtime.version="2"

ENTRYPOINT ["/exc/entrypoint.sh"]
