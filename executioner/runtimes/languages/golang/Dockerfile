FROM alpine:3.25 AS sandbox
RUN apk add --no-cache gcc musl-dev linux-headers
COPY shared/runner.c /
RUN gcc -O2 -static -o /runner /runner.c

FROM golang:1.27-alpine

# g++ compiles the judge programs of interactive problems
RUN apk add --no-cache bash coreutils findutils grep g++

ENV CGO_ENABLED=0 GOTOOLCHAIN=local GOTELEMETRY=off

# The standard library, compiled once here: programs are compiled and linked against it without a build cache
RUN GOCACHE=/opt/go-std go list -export -f '{{if .Export}}packagefile {{.ImportPath}}={{.Export}}{{end}}' std > /opt/go-std.cfg \
  && chmod -R a+rX /opt/go-std

ENV PRIVATE_DIRS="/go"

WORKDIR /exc/
COPY --from=sandbox /runner ./
COPY --chmod=755 shared/entrypoint.sh shared/close-storage.sh ./
COPY languages/golang/language.sh ./

# What the executioner expects of this image, checked when it starts: see runtimeVersion in internal/executor/docker.go
LABEL colosseum.runtime.version="2"

ENTRYPOINT ["/exc/entrypoint.sh"]
