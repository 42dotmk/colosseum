SOURCE=main.go
COMPILE=(sh -c 'go tool compile -p main -importcfg /opt/go-std.cfg -o main.o main.go && go tool link -importcfg /opt/go-std.cfg -o main main.o')
RUN=(env "GOMEMLIMIT=$(heap_mb 16)MiB" /exc/program/main)
