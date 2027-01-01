// Package worker decides what happens to a job from the queue.
package worker

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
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

	// RabbitMQ refuses messages above 16 MiB
	maxMessageBytes = 15 << 20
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
	// Served reports whether a connected server has a language enabled
	Served func(language string) bool
	// Closed when the server stops: a job that cannot run then goes back to the queue
	Stopping <-chan struct{}
	// A job that cannot run because of this server, for example without Docker, is tried again every RetryDelay for RetryFor
	RetryDelay, RetryFor time.Duration
}

// Handle runs a job and publishes its result. An error means that the job is still to be done.
func (w *Worker) Handle(ctx context.Context, body []byte) error {
	var parsed *models.Job // stays nil for the message `null`
	if err := json.Unmarshal(body, &parsed); err != nil || parsed == nil {
		log.Printf("Dropping a message that is not a job: %v", err)
		return nil
	}
	job := *parsed
	name := w.Config.Caps.Name

	if reason, ok := w.accepts(job); !ok {
		return w.decline(ctx, body, job, reason)
	}

	log.Printf("[%s] running job", name)
	started := time.Now()
	results, err := w.execute(ctx, job)
	switch {
	case errors.Is(err, errStopping):
		return err
	case errors.Is(err, models.ErrInvalidJob):
		log.Printf("[%s] job failed: %v", name, err)
		return w.fail(ctx, job, fmt.Sprintf("Execution worker error: %v", err))
	case err != nil:
		log.Printf("[%s] giving up on a job: %v", name, err)
		return w.fail(ctx, job, "The judge could not run this submission. Please tell the organizers.")
	}
	log.Printf("[%s] job done in %s", name, time.Since(started).Round(time.Millisecond))
	return w.publish(ctx, job, results)
}

var errStopping = errors.New("the server is stopping")

// execute runs a job, and waits for this server to recover when it cannot. Meanwhile the job keeps its slot, so a broken
// server does not empty the queue.
func (w *Worker) execute(ctx context.Context, job models.Job) ([]models.Result, error) {
	deadline := time.Now().Add(w.RetryFor)
	for {
		results, err := w.Executor.Execute(ctx, job)
		if err == nil || errors.Is(err, models.ErrInvalidJob) || time.Now().After(deadline) {
			return results, err
		}
		log.Printf("[%s] cannot run a job, trying again in %s: %v", w.Config.Caps.Name, w.RetryDelay, err)
		select {
		case <-w.Stopping:
			return nil, errStopping
		case <-time.After(w.RetryDelay):
		}
	}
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
	if waited > w.Config.MaxJobWait && !w.servedElsewhere(job) {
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
	again, err := encode(message)
	if err != nil {
		return err
	}
	return w.Publisher.Publish(ctx, JobQueue, again)
}

// servedElsewhere: a server that has the language and is only busy will take the job, however long that lasts.
func (w *Worker) servedElsewhere(job models.Job) bool {
	language, known := languages.Find(job.Options.Language)
	return known && !slices.Contains(w.Config.Languages, language) && w.Served(language)
}

func (w *Worker) fail(ctx context.Context, job models.Job, message string) error {
	results := make([]models.Result, 0, len(job.Input))
	for _, input := range job.Input {
		results = append(results, models.Result{Stderr: message, Metadata: input.Metadata})
	}
	return w.publish(ctx, job, results)
}

// publish sends the results in as many messages as their size needs.
func (w *Worker) publish(ctx context.Context, job models.Job, results []models.Result) error {
	send := func(batch []json.RawMessage) error {
		body, err := encode(models.JobResult{Result: batch, Metadata: job.Metadata})
		if err != nil {
			return err
		}
		return w.Publisher.Publish(ctx, ResultQueue, body)
	}
	batch := []json.RawMessage{}
	size := len(job.Metadata)
	for _, result := range results {
		encoded, err := encode(result)
		if err != nil {
			return err
		}
		if len(encoded)+len(job.Metadata) > maxMessageBytes {
			encoded, err = encode(models.Result{Stderr: "Output limit exceeded (too large to send)",
				Time: result.Time, Memory: result.Memory, Metadata: result.Metadata})
			if err != nil {
				return err
			}
		}
		if len(batch) > 0 && size+len(encoded) > maxMessageBytes {
			if err := send(batch); err != nil {
				return err
			}
			batch, size = nil, len(job.Metadata)
		}
		batch = append(batch, encoded)
		size += len(encoded) + 1
	}
	return send(batch)
}

// encode is json.Marshal without writing <, > and & as six characters each.
func encode(value any) ([]byte, error) {
	var text bytes.Buffer
	encoder := json.NewEncoder(&text)
	encoder.SetEscapeHTML(false)
	err := encoder.Encode(value)
	return bytes.TrimSuffix(text.Bytes(), []byte("\n")), err
}
