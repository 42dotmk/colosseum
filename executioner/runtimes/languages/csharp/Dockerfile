FROM alpine:3.25 AS sandbox
RUN apk add --no-cache gcc musl-dev linux-headers
COPY shared/runner.c /
RUN gcc -O2 -static -o /runner /runner.c

FROM mcr.microsoft.com/dotnet/sdk:10.0

# g++ compiles the judge programs of interactive problems
RUN apt-get update && apt-get install -y --no-install-recommends g++ && rm -rf /var/lib/apt/lists/*

# The compiler is called directly: dotnet build needs seconds and a NuGet restore for every submission
COPY languages/csharp/GlobalUsings.cs languages/csharp/main.runtimeconfig.json /opt/csharp/
RUN { ls /usr/share/dotnet/packs/Microsoft.NETCore.App.Ref/*/ref/net10.0/*.dll | sed 's/^/-r:/'; \
    echo '-nologo -nostdlib+ -optimize+ -nullable:enable -warn:0 -unsafe+ -langversion:latest -out:main.dll'; } > /opt/csharp/options.rsp \
  && ln -s "$(ls -d /usr/share/dotnet/sdk/*/Roslyn/bincore)" /opt/csharp/roslyn

ENV DOTNET_EnableDiagnostics=0 DOTNET_EnableWriteXorExecute=0 DOTNET_gcConcurrent=0 DOTNET_NOLOGO=1

WORKDIR /exc/
COPY --from=sandbox /runner ./
COPY --chmod=755 shared/entrypoint.sh shared/close-storage.sh ./
COPY languages/csharp/language.sh ./

# What the executioner expects of this image, checked when it starts: see runtimeVersion in internal/executor/docker.go
LABEL colosseum.runtime.version="2"

ENTRYPOINT ["/exc/entrypoint.sh"]
