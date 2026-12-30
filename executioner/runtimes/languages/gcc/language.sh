if [ "${LANGUAGE}" = c ]; then
  # Not --mem: few C programs check malloc, and would end as a crash instead of a memory limit failure
  SOURCE=main.c
  COMPILE=(gcc -O2 -static main.c -o main -lm)
else
  MEMORY_FLAG=--mem
  OUT_OF_MEMORY='bad_alloc'
  SOURCE=main.cpp
  COMPILE=(g++ -O2 -static main.cpp -o main)
fi
RUN=(/exc/program/main)
