if [ "${LANGUAGE}" = typescript ]; then
  SOURCE=main.ts
  COMPILE=(/opt/typescript/node_modules/.bin/tsc --target es2024 --module commonjs --moduleDetection force --strict false
    --skipLibCheck --typeRoots /opt/typescript/node_modules/@types --types node main.ts)
else
  SOURCE=main.js
  COMPILE=(node --check main.js)
fi
RUN=(node "--max-old-space-size=$(heap_mb 64)" /exc/program/main.js)
OUT_OF_MEMORY='heap out of memory'
