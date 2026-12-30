SOURCE=main.rs
COMPILE=(rustc --edition 2021 -O main.rs -o main)
RUN=(/exc/program/main)
OUT_OF_MEMORY='memory allocation of [0-9]+ bytes failed'
