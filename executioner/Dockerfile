FROM golang:1.27-alpine AS build

WORKDIR /src
COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download

COPY main.go ./
COPY internal internal
RUN CGO_ENABLED=0 go build -trimpath -o /executioner .

FROM alpine:3.25

COPY --from=build /executioner /usr/local/bin/executioner

ENTRYPOINT ["executioner"]
