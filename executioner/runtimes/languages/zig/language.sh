SOURCE=main.zig
COMPILE=(sh -c 'cp -r /opt/zig-cache cache && zig build-exe main.zig -O ReleaseSafe -fstrip -mcpu baseline --cache-dir cache --global-cache-dir cache && rm -rf cache')
RUN=(/exc/program/main)
OUT_OF_MEMORY='OutOfMemory'
