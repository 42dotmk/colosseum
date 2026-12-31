#!/bin/bash

TIMEOUT=${EXECUTION_TIMEOUT:-10}          # CPU seconds the program may use (judged by /exc/runner)
WALL_TIMEOUT=${WALL_TIMEOUT:-60}          # safety net for programs that wait without using the CPU
WALL_TIMEOUT_AFTER_WAITING=${WALL_TIMEOUT_AFTER_WAITING:-$WALL_TIMEOUT} # for the tests after one that hit the safety net
COMPILE_TIMEOUT=${COMPILE_TIMEOUT:-60}    # compiling is not timed against the participant, but must end

# The language of the image: see language.sh in its folder. It may use SOLUTION and heap_mb and sets
#   SOURCE         what the source file is called when it is compiled
#   COMPILE        command that compiles or checks SOURCE, run in a folder that holds only that file
#   RUN            command that runs the result, which is then in /exc/program
#   MEMORY_FLAG    --mem limits the address space, --rss the memory really used (see runner.c)
#   OUT_OF_MEMORY  pattern in the error output of a program that ran out of memory
SOLUTION="src/${SOLUTION_FILE:?}"
MEMORY_FLAG=--rss
OUT_OF_MEMORY='out of memory'

# Heap size for runtimes that must be told one: the memory limit without what the runtime itself needs
heap_mb() {
  local left=$((${MEMORY_LIMIT_MB:-256} - $1))
  echo $((left > 16 ? left : 16))
}
. /exc/language.sh

# The participant's program runs through /exc/runner: as an unprivileged user ("nobody") and judged on CPU
# time, so the verdict does not depend on how busy the machine is. Inputs (for interactive problems they
# contain the secret), sources and outputs are root-only, so the program cannot read them.
# usage: run_limited <time file>
run_limited() {
  /exc/runner --cpu "${TIMEOUT}" --wall "${WALL_TIMEOUT}" "${MEMORY_FLAG}" "${MEMORY_LIMIT_MB:-0}" --fsize "${OUTPUT_LIMIT_MB:-0}" \
    --time-file "$1" --mem-file "${1%.time}.mem" --uid 65534 --confine ${ALLOW_NO_SECCOMP:+--allow-no-seccomp} -- "${RUN[@]}"
}
chmod 700 input src output || exit 1

# usage: out_of_memory <exit code> <stderr file>. 137: stopped at the limit. Runtimes with a heap size end by themselves
out_of_memory() {
  [ "$1" -eq 137 ] || { [ "$1" -ne 0 ] && grep -qE "${OUT_OF_MEMORY}" "$2" 2>/dev/null; }
}

# Compiling reads files too (#include, .incbin), so the participant's source is compiled by the same unprivileged
# user, in a directory that holds nothing else. On failure COMPILE_ERROR says why
compile_participant() {
  mkdir program && cp "${SOLUTION}" "program/${SOURCE}" && chown -R 65534:65534 program && chmod 700 program || exit 1
  (cd program && HOME=/exc/program TMPDIR=/exc/program exec /exc/runner --cpu "${COMPILE_TIMEOUT}" --wall "${COMPILE_TIMEOUT}" \
    --fsize 256 --uid 65534 -- "${COMPILE[@]}") >compile.log 2>&1 </dev/null
  local status=$?
  COMPILE_ERROR=""
  if [ $status -eq 124 ] || [ $status -eq 125 ]; then
    COMPILE_ERROR="Compilation did not finish within ${COMPILE_TIMEOUT}s"
  elif [ $status -ne 0 ]; then
    COMPILE_ERROR=$(head -c 65536 compile.log | tr -d '\0')
    COMPILE_ERROR="${COMPILE_ERROR:-The compiler failed (exit code $status)}"
  fi
  rm -f compile.log
  # From here on the program can only read it
  chown -R 0:0 program && chmod -R u=rwX,go=rX program || exit 1
}

# Files written after this call are cut at the output limit
limit_output() {
  if [ "${OUTPUT_LIMIT_MB:-0}" -gt 0 ]; then
    ulimit -f $((OUTPUT_LIMIT_MB * 1024))
  fi
}

# Every way a run can end, except a clean exit, is a failure, whatever it printed. Only a run marked ok can pass.
mark_ok() {
  echo ok > "output/$1.status"
}

if [ "${INTERACTIVE}" = "1" ]; then
  # ---------------------------------------------------------------------------
  # Interactive mode: solution <-> interactor connected via bidirectional pipes
  # The interactor receives the test-case input file as argv[1], communicates
  # with the solution via its own stdin/stdout, and signals the verdict through
  # its exit code (0 = Accepted, non-0 = Wrong Answer / error).
  # The output written to output/$filename.stdout must equal the test-case
  # expected output ("Accepted") so the normal result-processor can evaluate it.
  # ---------------------------------------------------------------------------

  compile_participant
  SOL_COMPILE_ERR="${COMPILE_ERROR}"

  # Compiler messages quote the source, so problems in judge programs go to the log, not to the participant
  JUDGE_ERR=""
  timeout "${COMPILE_TIMEOUT}" g++ -O2 -o interactor src/interactor.cpp >&2 || JUDGE_ERR=1
  if [ -f src/checker.cpp ]; then
    timeout "${COMPILE_TIMEOUT}" g++ -O2 -o checker src/checker.cpp >&2 || JUDGE_ERR=1
  fi

  if [ -n "$SOL_COMPILE_ERR" ] || [ -n "$JUDGE_ERR" ]; then
    files=($(find input -type f -maxdepth 1))
    for inputFile in "${files[@]}"; do
      filename="${inputFile:6}"
      echo "" > "output/$filename.stdout"
      {
        [ -n "$SOL_COMPILE_ERR" ] && echo "=== solution ===" && echo "$SOL_COMPILE_ERR"
        [ -n "$JUDGE_ERR" ] && echo "The judge program of this problem does not compile. Please tell the organizers."
      } > "output/$filename.stderr"
    done
    exit 1
  fi

  # judge binaries are root-only as well
  chmod 700 interactor || exit 1
  [ ! -f checker ] || chmod 700 checker || exit 1
  /exc/close-storage.sh || exit 1

  files=($(find input -type f -maxdepth 1))
  for inputFile in "${files[@]}"; do
    filename="${inputFile:6}"

    # Use FIFOs for robust bidirectional solution <-> interactor communication.
    # This avoids fragile bash coproc FD handling inside container shells.
    ACCEPTED=0
    pipeDir="output/.pipes_${filename}"
    mkdir -p "${pipeDir}"
    SOL_TO_INT="${pipeDir}/sol_to_int"
    INT_TO_SOL="${pipeDir}/int_to_sol"
    mkfifo "${SOL_TO_INT}" "${INT_TO_SOL}"

    USER_OUT_FILE="output/${filename}.participant_stdout"
    INT_OUT_FILE="output/${filename}.interactor_stdout"
    rm -f "${USER_OUT_FILE}"
    rm -f "${INT_OUT_FILE}"

    set -o pipefail
    # Start a single interactor process and tee its replies so we can display
    # the HIGHER/LOWER/FOUND transcript in the UI.
    timeout "${WALL_TIMEOUT}" ./interactor "${inputFile}" \
      > >(limit_output; exec tee "${INT_OUT_FILE}" >"${INT_TO_SOL}") \
      <"${SOL_TO_INT}" \
      2>"output/${filename}.int_stderr" &
    INT_PID=$!

    run_limited "output/${filename}.time" \
      <"${INT_TO_SOL}" \
      2>"output/${filename}.stderr" \
      | (limit_output; exec tee "${USER_OUT_FILE}") >"${SOL_TO_INT}"
    PIPE_EXITS=("${PIPESTATUS[@]}")
    SOL_EXIT=${PIPE_EXITS[0]}
    TEE_EXIT=${PIPE_EXITS[1]}
    set +o pipefail

    wait "${INT_PID}" 2>/dev/null
    INT_EXIT=$?

    rm -f "${SOL_TO_INT}" "${INT_TO_SOL}"
    rmdir "${pipeDir}" 2>/dev/null || true

    # The transcript is for display only: keep the start of it
    INT_MSG=$(head -c 65536 "output/${filename}.int_stderr" 2>/dev/null | tr -d '\0')
    rm -f "output/${filename}.int_stderr"

    USER_OUT=$(head -c 65536 "${USER_OUT_FILE}" 2>/dev/null | tr -d '\0')
    rm -f "${USER_OUT_FILE}"

    INT_OUT=$(head -c 65536 "${INT_OUT_FILE}" 2>/dev/null | tr -d '\0')
    rm -f "${INT_OUT_FILE}"

    if [ "${SOL_EXIT}" -eq 124 ] || [ "${SOL_EXIT}" -eq 125 ]; then
      echo "Wrong Answer" > "output/${filename}.stdout"
      echo "Time Limit Exceeded (solution exceeded ${TIME_LIMIT_DISPLAY:-$TIMEOUT}s)" >> "output/${filename}.stderr"
    elif [ "${INT_EXIT}" -eq 124 ]; then
      echo "Wrong Answer" > "output/${filename}.stdout"
      echo "Time Limit Exceeded (interactor waited more than ${WALL_TIMEOUT}s)" >> "output/${filename}.stderr"
    elif [ "${TEE_EXIT}" -eq 153 ]; then
      echo "Wrong Answer" > "output/${filename}.stdout"
      echo "Output limit exceeded (${OUTPUT_LIMIT_MB:-?}MB)" >> "output/${filename}.stderr"
    elif out_of_memory "${SOL_EXIT}" "output/${filename}.stderr"; then
      echo "Wrong Answer" > "output/${filename}.stdout"
      echo "Memory limit exceeded (${MEMORY_LIMIT_MB:-?}MB)" >> "output/${filename}.stderr"
    elif [ "${SOL_EXIT}" -ne 0 ] && [ "${SOL_EXIT}" -ne 141 ]; then
      # 141 (SIGPIPE) only means it was still writing when the interactor had already decided
      echo "Wrong Answer" > "output/${filename}.stdout"
      echo "Runtime error (exit code ${SOL_EXIT})" >> "output/${filename}.stderr"
    elif [ "${INT_EXIT}" -eq 0 ]; then
      echo "Accepted" > "output/${filename}.stdout"
      ACCEPTED=1
    else
      echo "Wrong Answer" > "output/${filename}.stdout"
    fi

    if [ "${SOL_EXIT}" -eq 125 ] || [ "${INT_EXIT}" -eq 124 ]; then
      WALL_TIMEOUT="${WALL_TIMEOUT_AFTER_WAITING}"
    fi

    if [ -n "${USER_OUT}" ]; then
      {
        echo ""
        echo "=== PARTICIPANT_OUTPUT ==="
        echo "${USER_OUT}"
      } >> "output/${filename}.stderr"
    fi

    if [ -n "${INT_MSG}" ]; then
      {
        echo ""
        echo "=== INTERACTOR_MESSAGE ==="
        echo "${INT_MSG}"
      } >> "output/${filename}.stderr"
    fi

    if [ -n "${INT_OUT}" ]; then
      {
        echo ""
        echo "=== INTERACTOR_STREAM ==="
        echo "${INT_OUT}"
      } >> "output/${filename}.stderr"
    fi

    # Optional checker: runs after the interaction, receives the input file.
    # It can further validate the result and override the verdict.
    if [ -f ./checker ] && [ "${ACCEPTED}" -eq 1 ]; then
      CHECKER_OUT=$(timeout "${WALL_TIMEOUT}" ./checker "${inputFile}" 2>&1 | head -c 65536 | tr -d '\0'; exit "${PIPESTATUS[0]}")
      CHECKER_EXIT=$?
      if [ "${CHECKER_EXIT}" -ne 0 ]; then
        echo "Wrong Answer" > "output/${filename}.stdout"
        echo "${CHECKER_OUT}" >> "output/${filename}.stderr"
        ACCEPTED=0
      fi
    fi
    if [ "${ACCEPTED}" -eq 1 ]; then
      mark_ok "${filename}"
    fi
  done

else
  # ---------------------------------------------------------------------------
  # Standard non-interactive mode
  # ---------------------------------------------------------------------------
  compile_participant
  ERROR="${COMPILE_ERROR}"
  /exc/close-storage.sh || exit 1

  files=($(find input -type f -maxdepth 1))
  for inputFile in "${files[@]}"; do
    filename="${inputFile:6}"
    echo "Running $inputFile"
    echo "output/$filename.stdout"
    if [ -n "$ERROR" ]; then
      printf 'Compilation error:\n%s\n' "$ERROR" > "output/$filename.stderr"
      continue
    fi
    cat "${inputFile}" | run_limited "output/${filename}.time" 1>"output/${filename}.stdout" 2>"output/${filename}.stderr"
    EXIT_CODE=${PIPESTATUS[1]}
    echo "Run resulted in $EXIT_CODE"
    if [ $EXIT_CODE -eq 0 ]; then
      mark_ok "${filename}"
      continue
    fi
    if [ $EXIT_CODE -eq 124 ]; then
      echo "Execution exceeded ${TIME_LIMIT_DISPLAY:-$TIMEOUT}s" > "output/${filename}.stderr"
    elif [ $EXIT_CODE -eq 125 ]; then
      echo "Execution exceeded ${TIME_LIMIT_DISPLAY:-$TIMEOUT}s (the program kept waiting without doing work)" > "output/${filename}.stderr"
      WALL_TIMEOUT="${WALL_TIMEOUT_AFTER_WAITING}"
    elif [ $EXIT_CODE -eq 153 ]; then
      echo "Output limit exceeded (${OUTPUT_LIMIT_MB:-?}MB)" > "output/${filename}.stderr"
    elif out_of_memory $EXIT_CODE "output/${filename}.stderr"; then
      echo "Memory limit exceeded (${MEMORY_LIMIT_MB:-?}MB)" > "output/${filename}.stderr"
    else
      echo "Runtime error (exit code ${EXIT_CODE})" >> "output/${filename}.stderr"
    fi
  done
fi

