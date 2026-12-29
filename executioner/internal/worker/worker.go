// Package worker decides what happens to a job from the queue.
package worker

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"slices"
	"time"

	"colosseum/internal/config"
	"colosseum/internal/languages"
	"colosseum/internal/models"
)

const (
	JobQueue    = "execution"
	ResultQueue = "results"
)

type Publisher interface {
	Publish(ctx context.Context, queue string, body []byte) error
}

type Executor interface {
	Execute(ctx context.Context, job models.Job) ([]models.Result, error)
}

type Worker struct {
	Config    config.Config
	Executor  Executor
	Publisher Publisher
}

// Handle runs a job and publishes its result. An error means that the job is still to be done.
func (w *Worker) Handle(ctx context.Context, body []byte) error {
	var job models.Job
	if err := json.Unmarshal(body, &job); err != nil {
		log.Printf("Dropping a message that is not a job: %v", err)
		return nil
	}
	name := w.Config.Caps.Name

	if reason, ok := w.accepts(job); !ok {
		return w.decline(ctx, body, job, reason)
	}

	log.Printf("[%s] running job", name)
	started := time.Now()
	results, err := w.Executor.Execute(ctx, job)
	if err != nil {
		log.Printf("[%s] job failed: %v", name, err)
		return w.fail(ctx, job, fmt.Sprintf("Execution worker error: %v", err))
	}
	log.Printf("[%s] job done in %s", name, time.Since(started).Round(time.Millisecond))
	return w.publish(ctx, job, results)
}

// accepts: only take a job this server can do with exactly the limits it asks for. A weaker server passing it on is
// what keeps the verdict the same whichever server would have run it.
func (w *Worker) accepts(job models.Job) (reason string, ok bool) {
	// An unknown language is accepted: no server knows it, and Execute says so
	if language, known := languages.Find(job.Options.Language); known && !slices.Contains(w.Config.Languages, language) {
		return language + " is not enabled on this server", false
	}
	return w.Config.Caps.Satisfies(w.requested(job))
}

func (w *Worker) requested(job models.Job) config.Limits {
	return config.Requested(job.Options.MaxCPUTime, job.Options.MaxMemory, w.Config.Defaults)
}

// decline puts the job back on the queue for another server. A job nobody can satisfy fails with a clear message.
func (w *Worker) decline(ctx context.Context, body []byte, job models.Job, reason string) error {
	now := time.Now()
	first := now
	if job.FirstDeclinedAt > 0 {
		first = time.UnixMilli(job.FirstDeclinedAt)
	}
	waited := now.Sub(first)
	if waited > w.Config.MaxJobWait {
		log.Printf("[%s] giving up on a job after waiting %.0fs: %s", w.Config.Caps.Name, waited.Seconds(), reason)
		wanted := w.requested(job)
		return w.fail(ctx, job, fmt.Sprintf("No execution server can satisfy the limits of this problem (%s, %gs, %gMB).",
			job.Options.Language, wanted.TimeSeconds, wanted.MemoryMB))
	}
	log.Printf("[%s] declining job (waiting %.0fs): %s", w.Config.Caps.Name, waited.Seconds(), reason)
	time.Sleep(w.Config.DeclineDelay) // avoid spinning when only weak servers are around

	// The message as it came, so that fields this version does not know are kept
	var message map[string]json.RawMessage
	if err := json.Unmarshal(body, &message); err != nil {
		return err
	}
	message["firstDeclinedAt"] = json.RawMessage(fmt.Sprint(first.UnixMilli()))
	again, err := json.Marshal(message)
	if err != nil {
		return err
	}
	return w.Publisher.Publish(ctx, JobQueue, again)
}

func (w *Worker) fail(ctx context.Context, job models.Job, message string) error {
	results := make([]models.Result, 0, len(job.Input))
	for _, input := range job.Input {
		results = append(results, models.Result{Stderr: message, Metadata: input.Metadata})
	}
	return w.publish(ctx, job, results)
}

func (w *Worker) publish(ctx context.Context, job models.Job, results []models.Result) error {
	body, err := json.Marshal(models.JobResult{Result: results, Metadata: job.Metadata})
	if err != nil {
		return err
	}
	return w.Publisher.Publish(ctx, ResultQueue, body)
}
