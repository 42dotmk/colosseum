FROM alpine:3.25 AS sandbox
RUN apk add --no-cache gcc musl-dev linux-headers
COPY shared/runner.c /
RUN gcc -O2 -static -o /runner /runner.c

FROM alpine:3.25

# g++ compiles the judge programs of interactive problems
RUN apk add --no-cache bash coreutils findutils grep g++ zig

# The support code every program is linked with, compiled once here (it takes most of the compile time)
RUN cd /tmp && echo 'pub fn main() void {}' > main.zig \
  && zig build-exe main.zig -O ReleaseSafe -fstrip -mcpu baseline --cache-dir local --global-cache-dir /opt/zig-cache \
  && rm -rf /tmp/* && chmod -R a+rX /opt/zig-cache

WORKDIR /exc/
COPY --from=sandbox /runner ./
COPY --chmod=755 shared/entrypoint.sh shared/close-storage.sh ./
COPY languages/zig/language.sh ./

# What the executioner expects of this image, checked when it starts: see runtimeVersion in internal/executor/docker.go
LABEL colosseum.runtime.version="2"

ENTRYPOINT ["/exc/entrypoint.sh"]
