package worker

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"colosseum/internal/config"
	"colosseum/internal/models"
)

type fake struct {
	executed int
	err      error
	queue    string
	message  string
}

func (f *fake) Execute(_ context.Context, job models.Job) ([]models.Result, error) {
	f.executed++
	return []models.Result{{Stdout: "ok", OK: true, Metadata: job.Input[0].Metadata}}, f.err
}

func (f *fake) Publish(_ context.Context, queue string, body []byte) error {
	f.queue, f.message = queue, string(body)
	return nil
}

func handle(t *testing.T, f *fake, message string) {
	t.Helper()
	worker := Worker{Executor: f, Publisher: f, Config: config.Config{
		Languages:  []string{"cpp"},
		MaxJobWait: time.Minute,
		Caps:       config.Caps{Name: "test", MaxTimeSeconds: 2, MaxMemoryMB: 64, TimeScale: 1},
		Defaults:   config.Limits{TimeSeconds: 1, MemoryMB: 32},
	}}
	if err := worker.Handle(context.Background(), []byte(message)); err != nil {
		t.Fatal(err)
	}
}

func job(language, limits, extra string) string {
	return fmt.Sprintf(`{"input":[{"filename":"a","metadata":{"id":"1"}}],"options":{"language":%q%s},"metadata":{"submissionId":"s"}%s}`,
		language, limits, extra)
}

func TestRunsJob(t *testing.T) {
	f := &fake{}
	handle(t, f, job("cpp", `,"maxCpuTime":2,"maxMemory":64`, ""))
	want := `{"result":[{"stdout":"ok","stderr":"","ok":true,"time":null,"memory":null,"metadata":{"id":"1"}}],"metadata":{"submissionId":"s"}}`
	if f.executed != 1 || f.queue != ResultQueue || f.message != want {
		t.Errorf("got %+v", f)
	}
}

func TestPassesOnWhatItCannotDo(t *testing.T) {
	for _, message := range []string{
		job("cpp", `,"maxCpuTime":3`, `,"future":[1]`),
		job("cpp", `,"maxMemory":65`, `,"future":[1]`),
		job("python", "", `,"future":[1]`),
	} {
		f := &fake{}
		handle(t, f, message)
		var passed struct {
			FirstDeclinedAt int64
			Future          []int
			Options         models.Options
		}
		if err := json.Unmarshal([]byte(f.message), &passed); err != nil {
			t.Fatal(err)
		}
		if f.executed != 0 || f.queue != JobQueue || passed.FirstDeclinedAt == 0 || len(passed.Future) != 1 || passed.Options.Language == "" {
			t.Errorf("got %+v", f)
		}
	}
}

func TestGivesUpAfterTheWait(t *testing.T) {
	f := &fake{}
	handle(t, f, job("cpp", `,"maxCpuTime":3`, fmt.Sprintf(`,"firstDeclinedAt":%d`, time.Now().Add(-2*time.Minute).UnixMilli())))
	if f.executed != 0 || f.queue != ResultQueue || !strings.Contains(f.message, "problem (cpp, 3s, 32MB)") {
		t.Errorf("got %+v", f)
	}
}

func TestReportsErrors(t *testing.T) {
	f := &fake{err: errors.New("no docker")}
	handle(t, f, job("cpp", "", ""))
	if f.queue != ResultQueue || !strings.Contains(f.message, "Execution worker error: no docker") || !strings.Contains(f.message, `"ok":false`) {
		t.Errorf("got %+v", f)
	}
}

func TestDropsNonsense(t *testing.T) {
	f := &fake{}
	handle(t, f, "nonsense")
	if f.executed != 0 || f.queue != "" {
		t.Errorf("got %+v", f)
	}
}
