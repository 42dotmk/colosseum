// The executioner takes jobs from the queue, runs them in the runtime images and publishes the results.
//
//	executioner                 work on the queue until stopped
//	executioner run <job.json>  run one job without the queue and print the results as JSON
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"colosseum/internal/config"
	"colosseum/internal/executor"
	"colosseum/internal/models"
	"colosseum/internal/queue"
	"colosseum/internal/worker"
)

func main() {
	log.SetFlags(log.LstdFlags)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	context.AfterFunc(ctx, stop) // a second Ctrl+C ends the program at once
	if err := start(ctx, os.Args[1:]); err != nil {
		log.Fatal(err)
	}
}

func start(ctx context.Context, args []string) error {
	settings, err := config.Load()
	if err != nil {
		return err
	}
	docker, err := executor.New(settings)
	if err != nil {
		return err
	}
	defer docker.Close()

	switch {
	case len(args) == 0:
		return work(ctx, settings, docker)
	case len(args) == 2 && args[0] == "run":
		return runFile(ctx, docker, args[1])
	default:
		return fmt.Errorf("usage: executioner [run <job.json>]")
	}
}

func runFile(ctx context.Context, docker *executor.Executor, path string) error {
	text, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var job models.Job
	if err := json.Unmarshal(text, &job); err != nil {
		return err
	}
	if err := docker.PrepareImage(ctx, job.Options.Language); err != nil {
		return err
	}
	results, err := docker.Execute(ctx, job)
	if err != nil {
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(results)
}

func work(ctx context.Context, settings config.Config, docker *executor.Executor) error {
	caps := settings.Caps
	log.Printf("Languages: %s", strings.Join(settings.Languages, ", "))
	log.Printf("Executioner %q: up to %gs and %gMB per execution, time scale x%g, %d concurrent jobs",
		caps.Name, caps.MaxTimeSeconds, caps.MaxMemoryMB, caps.TimeScale, settings.Prefetch)
	if err := docker.PrepareImages(ctx); err != nil {
		return err
	}
	go docker.KeepRemovingLeftovers(ctx)
	rabbit := queue.New(settings.RabbitURL, settings.Prefetch, []string{worker.JobQueue, worker.ResultQueue}, settings.Languages)
	jobs := worker.Worker{Config: settings, Executor: docker, Publisher: rabbit, Served: rabbit.Present,
		Stopping: ctx.Done(), RetryDelay: 5 * time.Second, RetryFor: 10 * time.Minute}
	rabbit.Consume(ctx, worker.JobQueue, jobs.Handle)
	log.Print("Stopped")
	return nil
}
