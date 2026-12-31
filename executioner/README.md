# Executioner

Executioner is the queue worker that receives code execution jobs from RabbitMQ and runs them in language-specific Docker runtime images.

## Quick start

`npm run dev` in the repository root builds and starts it with the rest of the platform. On its own:

```bash
docker compose -f docker-compose.q.yml up -d   # RabbitMQ
npm run runtimes:pull                          # or runtimes:build, see SETUP.md
npm run dev:executioner
```

Go does not have to be installed: without it, the executioner is built in a container. With Go, `go test ./...` in this folder
runs the tests; without it:

```bash
docker run --rm -v ./executioner:/src -w /src golang:1.27 go test ./...
```

`bin/executioner run job.json` runs one job without the queue and prints the results.

## Structure

- `main.go`: the two commands
- `internal/config`: settings and limits
- `internal/languages`: the languages and their runtime images
- `internal/worker`: accepts a job, passes it on or fails it, and publishes the results
- `internal/executor`: runs a job in a container, over the Docker API
- `internal/queue`: RabbitMQ connection
- `runtimes`: the images that compile and run the programs

## Settings

- `RABBIT_URL` (default: `amqp://guest:guest@127.0.0.1:5672`)
- `LANGUAGES` (default: `all`; for example `cpp,python`)
- `ENABLE_NETWORK_IN_EXECUTION` (default: `false`)
- `DOCKER_HOST` (default: what the Docker CLI uses, otherwise the local Docker; with TLS also set `DOCKER_CERT_PATH`)
- limits and capabilities of the server: see "Execution limits" in `SETUP.md`

An invalid value stops the executioner at the start.

## Notes about Docker

- Files are copied into and out of the containers, no folders are mounted. So the executioner can run in a container itself, with
  the Docker socket of the host (see `docker-compose.yml`). Whoever controls that socket controls the host.
- Missing and outdated runtime images are pulled when it starts, without the login of the Docker CLI.

## Troubleshooting

### Submission shows processed but stdout is empty

Check execution records for stderr, and the log of the executioner. When Docker does not work (not running, disk full, image cannot
be pulled), the executioner tries the same job again for 10 minutes before it fails, and takes no other jobs with that slot.

### No worker activity

Check that `docker ps` shows RabbitMQ, and that the executioner logs "Connected to RabbitMQ".

### Slow first run

First execution may be slow because Docker is pulling runtime images. Use pull.sh ahead of time.
