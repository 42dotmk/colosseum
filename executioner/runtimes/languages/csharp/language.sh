SOURCE=main.cs
COMPILE=(sh -c 'dotnet /opt/csharp/roslyn/csc.dll -noconfig @/opt/csharp/options.rsp /opt/csharp/GlobalUsings.cs main.cs && cp /opt/csharp/main.runtimeconfig.json .')
RUN=(env "DOTNET_GCHeapHardLimit=$(printf '%x' $(($(heap_mb 64) << 20)))" dotnet exec /exc/program/main.dll)
OUT_OF_MEMORY='OutOfMemoryException|Out of memory'
