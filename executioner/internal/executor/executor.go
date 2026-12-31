// Package executor runs jobs in the runtime images.
package executor

import (
	"context"
	"fmt"
	"log"
	"os"
	"os/exec"
	"regexp"
	"strconv"
	"strings"

	"colosseum/internal/config"
	"colosseum/internal/languages"
	"colosseum/internal/models"

	"github.com/moby/moby/client"
)

// Seconds on top of the CPU limit that a test may take after the program only waited in an earlier test of the same job.
// Otherwise a program that sleeps holds its slot for the full wall-clock limit of every test.
const wallAfterWaiting = 2

type Executor struct {
	config config.Config
	docker *client.Client
}

func New(c config.Config) (*Executor, error) {
	options := []client.Opt{client.FromEnv}
	if host := contextHost(); host != "" {
		options = append(options, client.WithHost(host))
	}
	docker, err := client.New(options...)
	if err != nil {
		return nil, err
	}
	return &Executor{config: c, docker: docker}, nil
}

// contextHost returns the Docker that the CLI uses on this machine (docker context), if there is a CLI. DOCKER_HOST wins.
func contextHost() string {
	if os.Getenv("DOCKER_HOST") != "" {
		return ""
	}
	output, err := exec.Command("docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}").Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(output))
}

func (e *Executor) Close() error { return e.docker.Close() }

// Names come from the job and end up in paths: only a plain file name is accepted.
var plainFilename = regexp.MustCompile(`^[A-Za-z0-9_][A-Za-z0-9_.-]*$`)

func filesOf(job models.Job) ([]file, error) {
	var files []file
	add := func(directory, name, content string) error {
		if !plainFilename.MatchString(name) {
			return fmt.Errorf("%w: file name %q", models.ErrInvalidJob, name)
		}
		files = append(files, file{directory + "/" + name, content})
		return nil
	}
	for _, source := range job.Sources {
		if err := add("src", source.Filename, source.Content); err != nil {
			return nil, err
		}
	}
	for _, input := range job.Input {
		if err := add("input", input.Filename, input.Content); err != nil {
			return nil, err
		}
	}
	if !plainFilename.MatchString(job.Options.EntrypointFile) {
		return nil, fmt.Errorf("%w: file name %q", models.ErrInvalidJob, job.Options.EntrypointFile)
	}
	if job.Options.Interactive == "1" {
		if job.Options.InteractorSource != "" {
			files = append(files, file{"src/interactor.cpp", job.Options.InteractorSource})
		}
		if job.Options.CheckerSource != "" {
			files = append(files, file{"src/checker.cpp", job.Options.CheckerSource})
		}
	}
	return files, nil
}

// Execute runs a job and returns one result per input, in the same order.
func (e *Executor) Execute(ctx context.Context, job models.Job) ([]models.Result, error) {
	language, ok := languages.Find(job.Options.Language)
	if !ok {
		return nil, fmt.Errorf("%w: language %s is not supported", models.ErrInvalidJob, job.Options.Language)
	}
	files, err := filesOf(job)
	if err != nil {
		return nil, err
	}
	archive, err := createArchive([]string{"src", "input", "output"}, files)
	if err != nil {
		return nil, err
	}

	limits := e.config.Caps.Clamp(config.Requested(job.Options.MaxCPUTime, job.Options.MaxMemory, e.config.Defaults))
	enforcedTime := limits.TimeSeconds * e.config.Caps.TimeScale
	log.Printf("Limits for this execution: %ss, %sMB (deadline %ss on this server)",
		number(limits.TimeSeconds), number(limits.MemoryMB), number(enforcedTime))

	// See runtimes/shared/entrypoint.sh. EXECUTION_TIMEOUT is the CPU time limit on this server (scaled for its speed),
	// TIME_LIMIT_DISPLAY is the limit the participant is told about.
	wall := enforcedTime*e.config.WallFactor + e.config.WallSlackSeconds
	env := []string{
		"LANGUAGE=" + language,
		"SOLUTION_FILE=" + job.Options.EntrypointFile,
		"EXECUTION_TIMEOUT=" + number(enforcedTime),
		"TIME_LIMIT_DISPLAY=" + number(limits.TimeSeconds),
		"MEMORY_LIMIT_MB=" + number(limits.MemoryMB),
		"WALL_TIMEOUT=" + number(wall),
		"WALL_TIMEOUT_AFTER_WAITING=" + number(min(wall, enforcedTime+wallAfterWaiting)),
		"COMPILE_TIMEOUT=" + number(e.config.CompileTimeout),
		"OUTPUT_LIMIT_MB=" + strconv.FormatInt(e.config.OutputLimitMB, 10),
	}
	if job.Options.Interactive == "1" {
		env = append(env, "INTERACTIVE=1")
	}
	if e.config.Platform != "" {
		// Emulated CPUs have no seccomp. Anywhere else a missing process filter fails the run.
		env = append(env, "ALLOW_NO_SECCOMP=1")
	}

	// The container ceiling leaves headroom for compiling (g++ needs ~600MB); the run itself is held to
	// MEMORY_LIMIT_MB by the runtime (/exc/runner).
	run, err := e.runContainer(ctx, e.image(language), env, int64(limits.MemoryMB)+e.config.CompileHeadroomMB, archive)
	if err != nil {
		return nil, err
	}
	return results(job.Input, run), nil
}

// number formats a value with at most three decimals.
func number(value float64) string {
	text := strconv.FormatFloat(value, 'f', 3, 64)
	return strings.TrimSuffix(strings.TrimRight(text, "0"), ".")
}

func results(inputs []models.File, run *run) []models.Result {
	results := make([]models.Result, 0, len(inputs))
	for _, input := range inputs {
		// The database cannot store null bytes
		output := func(kind string) string {
			return strings.ReplaceAll(run.output[input.Filename+"."+kind], "\x00", "\uFFFD")
		}
		result := models.Result{
			Stdout:   output("stdout"),
			Stderr:   output("stderr"),
			OK:       strings.TrimSpace(output("status")) == "ok",
			Time:     measured(output("time")),
			Memory:   measured(output("mem")),
			Metadata: input.Metadata,
		}
		if result.Stdout == "" && result.Stderr == "" && run.exitCode != 0 {
			result.Stderr = strings.TrimSpace(fmt.Sprintf("Execution runtime failed (exit code %d)\n%s", run.exitCode, run.log))
		}
		results = append(results, result)
	}
	return results
}

// measured reads a number the runtime wrote, if it did.
func measured(text string) *float64 {
	value, err := strconv.ParseFloat(strings.TrimSpace(text), 64)
	if err != nil {
		return nil
	}
	return &value
}
