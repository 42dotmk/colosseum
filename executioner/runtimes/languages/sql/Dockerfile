FROM alpine:3.25 AS sandbox
RUN apk add --no-cache gcc musl-dev linux-headers
COPY shared/runner.c /
RUN gcc -O2 -static -o /runner /runner.c

FROM alpine:3.25 AS query
RUN apk add --no-cache gcc musl-dev sqlite-dev
COPY languages/sql/query.c /
RUN gcc -O2 -Wall -Werror -o /query /query.c -lsqlite3

FROM alpine:3.25

# No g++ as in the other images: a query cannot talk to an interactor
RUN apk add --no-cache bash coreutils findutils grep sqlite-libs

WORKDIR /exc/
COPY --from=sandbox /runner ./
COPY --chmod=755 shared/entrypoint.sh shared/close-storage.sh ./
COPY --from=query /query ./
COPY languages/sql/language.sh ./

# What the executioner expects of this image, checked when it starts: see runtimeVersion in internal/executor/docker.go
LABEL colosseum.runtime.version="2"

ENTRYPOINT ["/exc/entrypoint.sh"]
