FROM gcc:latest

WORKDIR /exc/

ADD . .

# runner.c is the supervisor that judges a program on CPU time (see the header of that file)
RUN sed -i 's/\r$//' /exc/entrypoint.sh /exc/runner.c && chmod +x /exc/entrypoint.sh && gcc -O2 -o /exc/runner /exc/runner.c -lm

# What the executioner expects of this image, checked when it starts: see RUNTIME_VERSION in languages/docker.ts
LABEL colosseum.runtime.version="1"

ENTRYPOINT ["/exc/entrypoint.sh"]
