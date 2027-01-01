# Setup

## Local development

Requires Docker and Node 26.

```bash
npm run dev
```

This creates `.env` and `senatus/.env` with local defaults, starts RabbitMQ, Postgres and the language servers of the editor
(`lsp-proxy`), builds the C++ runtime image, then runs Senatus (Strapi), the Executioner and the web app. The first start also
seeds the data (a few minutes, first time only).

Databases created with an older PostgreSQL version do not start with the current one. Local data is only seed data, so reset it
once with `npm run dev:infra:reset`.

| What              | Where                                                                                                                                              |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend          | http://localhost:1338                                                                                                                              |
| Strapi admin      | http://localhost:1337/admin, `admin@colosseum.local` / `Admin12345!`                                                                               |
| Participants      | `student@colosseum.local` / `Student123!`, `alice@colosseum.local` / `Alice123!`, `bob@colosseum.local` / `Bob12345!` (registered for every event) |
| RabbitMQ          | http://localhost:15672, `guest` / `guest`                                                                                                          |
| Unregistered user | `mallory@colosseum.local` / `Mallory123!` (for testing the registration guard)                                                                     |

### Seed data

Enabled by `SEED_DEV_DATA=true` in `senatus/.env` (idempotent, runs on every Senatus bootstrap). It creates the admin, the users
above, the languages in `LANGUAGES` and the C++ course homework (100 problems, English) as one event per lecture. The first event starts on
`SEED_FIRST_EVENT_START` (default `2027-01-12T21:00:00+01:00`, that is Jan 12 21:00 CET), each next one 14 days later, each lasting 14 days.

Per problem: test 1 is the visible sample (weight 1), test 2 is hidden (weight 2), test 3 is hidden and locked (weight 3).
The data lives in `senatus/seed/cpp-course.json` and is generated from the course folder with
`npm run seed:build -- "<path to CPP Course>"`.

To test submitting, start the first event in the past, for example
`SEED_FIRST_EVENT_START=2026-10-01T00:00:00Z npm run dev` on a fresh database
(`docker compose -f docker-compose.q.yml down -v` resets it).

The course homework is 100 problems plus one interactive problem ("Guess the number") in the Lecture 5 event.

### Languages

Languages are created in Strapi. The code name decides how a submission is run:

| Code name    | Language   | Memory limit counts                  |
| ------------ | ---------- | ------------------------------------ |
| `c`          | GCC        | what the program uses                |
| `cpp`        | GCC        | everything the program reserves      |
| `csharp`     | .NET       | what the program and its runtime use |
| `go`         | Go         | what the program uses                |
| `java`       | Java       | what the program and its runtime use |
| `javascript` | Node.js    | what the program and its runtime use |
| `python`     | Python     | what the program and interpreter use |
| `rust`       | Rust       | what the program uses                |
| `sql`        | SQLite     | what the query uses                  |
| `typescript` | TypeScript | what the program and its runtime use |
| `zig`        | Zig        | what the program uses                |

Java, C#, JavaScript and TypeScript need about 30 to 60 MB before the program does anything, so give them at least 128 MB.

An executioner takes jobs for all of them unless `LANGUAGES` lists fewer, for example `LANGUAGES=cpp,python`. `npm run dev`
builds only the C++ image by default; `LANGUAGES=all npm run dev` builds the others and creates the languages too.

To add a language, create `executioner/runtimes/languages/<name>` with a `Dockerfile` and a `language.sh` (the variables it
sets are described in `runtimes/shared/entrypoint.sh`), and add it to `executioner/internal/languages/languages.json`,
`.github/dependabot.yml` and `e2e/tests/executioner/languages.spec.ts`. Help in the editor is optional: see
[`lsp-proxy`](lsp-proxy/README.md).

### Problems and contests

- Output is right when it equals the expected output. Spaces at the end of a line and empty lines around the output do not matter.
- In an interactive problem the interactor decides with its exit code (0: accepted), so its test cases need no output.
- A problem can list the languages it can be solved in (`supportedLanguages`). Without them, those of its contest apply, and
  all standard (non-SQL) languages when the contest lists none either.
- Every test case gives points by its `weight`. Test cases with the same `group` give their points only together: when one of
  them fails, all do. Use it for YES/NO problems, where always printing YES would pass half of the tests. The leaderboard
  follows a changed group at once. During the contest it only counts the visible test cases, also within a group, unless
  the `leaderboardVisibilityMode` of the problem is `full_live`. Participants see the names of the groups, also for hidden test cases, so a name must not tell the answer.
- A test case can be up to 10 MB, input and output together. A line break counts as two characters. Several large ones are
  judged in more than one job.
- Adding a problem to a contest copies its published version with its published test cases. Later changes do not reach the copy.
- An invite-only contest and its problems stay hidden from everybody else, also in training after it has ended. Change its
  registration mode to `open` to let everybody practice.
- Of participants with the same score and as many solved problems, the one who got there first is ahead. The leaderboard
  shows when that was, counted from the start.

### SQL problems

The participant writes a query and the judge runs it in SQLite. Every problem is either SQL-only or a standard problem
(never both): standard problems never offer SQL, even in contests with no language list or contests that also list SQL.
To make a problem SQL-only, create a language with the code name `sql` and select `sql` in `supportedLanguages` on the
problem (or put only `sql` on an SQL-only contest).

- The input of a test case creates the tables: `CREATE TABLE` and `INSERT` statements. Participants see it for visible test cases.
- The expected output has one line for each row, with `|` between the columns: `1|Ana|900.5`. An empty value (`NULL`) is `NULL`,
  and a `REAL` column always has a decimal point: `900.0`. Avoid `|` and line breaks
  in the values, and a result that is only an empty text: it looks like no rows at all.
- The order of the rows matters, so the problem statement should say how to sort them, also rows that are otherwise equal.
- Give hidden test cases other rows, or a query that only prints the expected rows passes.
- Put `BEGIN;` and `COMMIT;` around thousands of `INSERT` lines. Without them, 100,000 take about a second of the time limit.
- Every test case starts with an empty database. Files and the commands of the `sqlite3` program do not work.
- A mistake in a query is a runtime error, because it can depend on the tables. Interactive problems cannot be solved in SQL.

### Execution limits

Every problem can have its own time (`maxCpuTime`, seconds, fractions allowed) and memory (`maxMemory`, MB) limit in Strapi. They
hold for every test case on its own and for all languages. A problem without them uses the defaults of the language
(`defaultMaxCpuTime`, `defaultMaxMemory`), and a language without defaults uses `DEFAULT_EXECUTION_TIME`
(5 seconds) and `DEFAULT_EXECUTION_MEMORY` (256 MB) on Senatus. Senatus sends the limits with every job.

You can run several executioners on the same queue with different capabilities. An executioner only runs a job whose limits it
can fully give; otherwise it passes the job on to another one (so a weak server never silently shortens a limit), and a job that
no server can satisfy fails with "No execution server can satisfy the limits of this problem". Set the capabilities on each
executioner process (on a server: in `.env`, see below):

| Variable                            | Default            | Meaning                                                                                                                                                                                      |
| ----------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EXECUTOR_NAME`                     | host name          | Name used in logs                                                                                                                                                                            |
| `MAX_EXECUTION_TIME`                | `10`               | Highest time limit (seconds) this server accepts                                                                                                                                             |
| `MEMORY_LIMIT_PER_EXECUTION`        | `1G`               | Highest memory limit this server accepts (`512m`, `2G`, ...)                                                                                                                                 |
| `TIME_LIMIT_SCALE`                  | `1`                | CPU time multiplier for a CPU that is genuinely slower per instruction (`2` = half as fast, for example an emulated architecture). The participant still sees the unscaled limit             |
| `CPU_LIMIT_PER_EXECUTION`           | `1`                | `docker --cpus` per execution (`0` removes the quota)                                                                                                                                        |
| `PREFETCH_COUNT`                    | half the CPU cores | Jobs run at the same time. Each job compiles in its container, so do not oversubscribe the cores                                                                                             |
| `WALL_FACTOR`, `WALL_SLACK_SECONDS` | `4`, `5`           | Safety net only: a program that waits without using the CPU is stopped after `limit * 4 + 5` seconds of wall-clock time, and in the later tests of that submission after `limit + 2` seconds |
| `COMPILE_TIMEOUT_SECONDS`           | `60`               | A compile that does not finish is reported as a failure                                                                                                                                      |
| `COMPILE_HEADROOM_MB`               | `1024`             | Extra container memory for compiling; the program itself is held to the memory limit                                                                                                         |
| `PIDS_LIMIT_PER_EXECUTION`          | `256`              | Process limit per execution                                                                                                                                                                  |
| `OUTPUT_LIMIT_MB`                   | `4`                | Output a program may write before it is stopped                                                                                                                                              |
| `MAX_JOB_WAIT_SECONDS`              | `120`              | How long a job may be passed on between servers that cannot satisfy it before it fails (a capable server may just be busy)                                                                   |
| `EXECUTION_PLATFORM`, `IMAGE_BASE`  | unset              | Run a runtime image for another architecture, for example `linux/arm64`                                                                                                                      |

`PREFETCH_COUNT` decides how long participants wait. When 100 of them submitted at the same moment (C++ and Python, 10 small
tests each, a computer with 16 threads), the last verdict came after 80 seconds with `2`, 40 with `4` and 31 with `8`.

How limits are judged:

- **Time is CPU time** (user + system time of the program, all threads), measured by a small supervisor (`runner.c`) baked into the
  runtime image. Queueing, CPU quotas, how many jobs run at once and waiting (sleep, blocked reads) do not change it, so the same
  program gets the same verdict on an idle and on a busy server. Time spent compiling is not counted.
- **What software cannot remove** is the speed of the hardware itself: shared caches, frequency scaling and hybrid (fast and slow)
  cores change how long the same instructions take. On a hybrid laptop CPU the same program measured from 0.46 s to 1.05 s depending
  on load and core type, and a software calibration (a benchmark run before the program) did not track it reliably. For fair
  contests use judging hosts with homogeneous cores at a fixed frequency (no turbo or power saving) that run nothing else heavy,
  keep `PREFETCH_COUNT` at most the number of cores, and set limits with a margin (2x or more) over the reference solution.
  Instruction counters (perf) would be deterministic, but virtual machines usually do not expose them.
- **Repeatability** (`e2e/tests/executioner/repeatability.spec.ts`, 100 runs of the same code per case, measured on a hybrid
  laptop CPU): the verdict and the output were identical in every run. Peak memory (reported next to the time) varied by at most
  0.17 MB. CPU time varied by about 5% (coefficient of variation) for a 0.4 s program in separate containers, 7% inside one
  container, and 26% while 4 jobs ran at the same time, where a few runs took 2x the median. Expect a quiet homogeneous server to
  be tighter than these numbers.
- **Different machines**: a CPU that is slower per instruction declares `TIME_LIMIT_SCALE`, and jobs a server cannot fully serve are
  left to other servers.
- **Memory** of a C++ program is an address-space limit (`RLIMIT_AS`, like many judges), so reserved memory counts. On an emulated
  architecture (QEMU) it is not enforced; a native arm64 server enforces it. The other languages are held to the memory they
  really use, because their runtimes reserve much more than that.
- The participant program runs as an unprivileged user and cannot read test inputs, sources or judge binaries.

### End-to-end tests (Playwright)

With the stack running and seeded (see above, with the first event in the past):

```bash
cd e2e
npm install
npx playwright install chromium
npx playwright test                 # everything
npx playwright test --project=api   # seed, security, grading, practice, snapshots, interactive
npx playwright test --project=limits  # time/memory limits, abuse, two executioners, slower hardware, arm64
npx playwright test --project=ui    # browser flows
```

The fleet tests start a second, weaker executioner next to the stack's own. The arm64 tests are skipped unless the image exists:
`docker build --platform linux/arm64 -t ghcr.io/42dotmk/colosseum-executioner-arm64-gcc:latest -f executioner/runtimes/languages/gcc/Dockerfile executioner/runtimes`.

The tests create their own events and problems through a temporary admin API token and remove them afterwards. Strapi allows
about 5 admin logins in 5 minutes and every run needs one, so wait a few minutes after several runs.

GraphQL is not installed: its resolvers would bypass the REST sanitizers for hidden test cases.

### Other commands

| Command                            | What it does                                                  |
| ---------------------------------- | ------------------------------------------------------------- |
| `npm run dev:down`                 | Stops PostgreSQL and RabbitMQ                                 |
| `npm run dev:infra:reset`          | Deletes the local database and queue, and starts empty ones   |
| `npm run runtimes:pull`            | Downloads the images that run the programs                    |
| `npm run runtimes:build -- python` | Builds them after a change to their files, all without a name |

## Running it on a server

Requires Docker, `docker-compose.yml` and an `.env` next to it, made from `.env.example`.

```bash
docker compose up -d
```

The first start downloads the images of all languages (`LANGUAGES` in `.env` limits them). Senatus listens on port 1337 and the
website on port 3333; put a reverse proxy with HTTPS in front of them.

The web image has the address of the API built in: `https://senatus.colosseum.dev`. On another domain, build it on the server
with a `docker-compose.override.yml` next to `docker-compose.yml`:

```yaml
services:
  web:
    image: colosseum-web
    pull_policy: build
    build:
      context: https://github.com/42dotmk/colosseum.git#development:web
      args:
        VITE_SENATUS_URL: https://senatus.example.com
```

**Back up** the database and the uploaded files, for example with a script that cron runs every night. Every backup gets its
own folder, so one that fails does not damage the earlier ones:

```bash
backup=backups/$(date +%F-%H%M)
mkdir -p "$backup"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > "$backup/colosseum.dump"
docker compose exec -T db pg_restore -f /dev/null < "$backup/colosseum.dump" # complains if the file is not complete
docker compose cp senatus:/app/senatus/public/uploads/. "$backup/uploads"
```

**Restore** it. If `pg_restore` reports an error, the database is unchanged:

```bash
backup=backups/2027-01-01-0300
docker compose stop senatus
docker compose up -d db
until docker compose exec -T db pg_isready -h localhost; do sleep 1; done
docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --single-transaction' < "$backup/colosseum.dump"
docker compose up -d
docker compose cp "$backup/uploads/." senatus:/app/senatus/public/uploads
```

**Update**, after a backup and not during a contest:

```bash
docker compose pull
docker compose up -d
```

The executioner downloads the images of the languages again when it needs newer ones. To get the latest compilers and security
fixes as well, run `bash executioner/runtimes/languages/pull.sh` from a copy of the repository.

A new major version of PostgreSQL does not start with the data of the old one. Before such an update, make a backup and check
that none of its commands showed an error. Then delete the old database, and restore the backup as above:

```bash
docker compose down
docker volume ls --filter name=postgres_data   # shows the full name, for example colosseum_postgres_data
docker volume rm colosseum_postgres_data
docker compose pull
```

## Development checks

Before pushing:

```bash
npm run check
```

Individual checks:

```bash
npm run lint
npm run format:check
npm run typecheck
npm run build
```
