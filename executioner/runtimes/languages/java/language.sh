# javac wants the file to be named after its public class
MAIN=$(grep -oP '\bpublic\s+(final\s+)?class\s+\K\w+' "${SOLUTION}" | head -1)
if [ -z "${MAIN}" ]; then
  MAIN=Program
  if ! grep -qP '\bclass\s+Program\b' "${SOLUTION}" && grep -qP '\bclass\s+Main\b' "${SOLUTION}"; then
    MAIN=Main
  fi
fi
SOURCE="${MAIN}.java"
COMPILE=(javac -J-XX:-UsePerfData -proc:none -encoding UTF-8 "${SOURCE}")
RUN=(java -XX:+UseSerialGC -XX:-UsePerfData -Xss64m "-Xmx$(heap_mb 64)m" -cp /exc/program "${MAIN}")
OUT_OF_MEMORY='OutOfMemoryError'
