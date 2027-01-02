FROM node:26-alpine

# The language servers and the compilers whose libraries they read, in the versions of the judge.
# LANGUAGES=cpp,python builds a smaller image
ARG LANGUAGES=all
RUN has() { case ",$LANGUAGES," in *,all,* | *,"$1",*) ;; *) return 1 ;; esac; } \
  && packages= \
  && if has c || has cpp; then packages="$packages clang-extra-tools g++"; fi \
  && if has csharp; then packages="$packages dotnet10-sdk"; fi \
  && if has go; then packages="$packages go gopls"; fi \
  && if has java; then packages="$packages openjdk25-jdk jdtls"; fi \
  && if has rust; then packages="$packages cargo rust-src rust-analyzer"; fi \
  && if has zig; then packages="$packages zig zls"; fi \
  && apk add --no-cache $packages \
  && if has csharp; then dotnet tool install csharp-ls --version 0.28.0 --tool-path /usr/local/bin; fi

WORKDIR /app

COPY package.json package-lock.json ./

RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --no-audit --no-fund

COPY *.ts ./

ENV NODE_ENV=production CARGO_NET_OFFLINE=true DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 GOTELEMETRY=off GOTOOLCHAIN=local

USER node

EXPOSE 3030

CMD ["node", "server.ts"]
