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
	messages []string
	results  []models.Result
	served   bool
}

func (f *fake) Execute(_ context.Context, job models.Job) ([]models.Result, error) {
	f.executed++
	if f.results != nil {
		return f.results, nil
	}
	return []models.Result{{Stdout: "ok", OK: true, Metadata: job.Input[0].Metadata}}, f.err
}

func (f *fake) Publish(_ context.Context, queue string, body []byte) error {
	f.queue, f.message = queue, string(body)
	f.messages = append(f.messages, f.message)
	return nil
}

func handle(t *testing.T, f *fake, message string) {
	t.Helper()
	worker := Worker{Executor: f, Publisher: f, Served: func(string) bool { return f.served }, Config: config.Config{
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
		job("python", "", `,"future":[1],"sources":[{"content":"<"}]`),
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
		if strings.Contains(f.message, `\u003c`) {
			t.Error("the message grew")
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
	for _, message := range []string{"nonsense", "null", " null\n"} {
		f := &fake{}
		handle(t, f, message)
		if f.executed != 0 || f.queue != "" {
			t.Errorf("%q: got %+v", message, f)
		}
	}
}

func TestWaitsForABusyServer(t *testing.T) {
	waited := fmt.Sprintf(`,"firstDeclinedAt":%d`, time.Now().Add(-2*time.Minute).UnixMilli())
	for _, test := range []struct {
		message string
		served  bool
		queue   string
	}{
		{job("python", "", waited), true, JobQueue},
		{job("python", "", waited), false, ResultQueue},
		// this server has the language, so another one that has it says nothing about the limits
		{job("cpp", `,"maxCpuTime":3`, waited), true, ResultQueue},
	} {
		f := &fake{served: test.served}
		handle(t, f, test.message)
		if f.queue != test.queue {
			t.Errorf("served %v: got %+v", test.served, f)
		}
	}
}

func TestResultsFitInMessages(t *testing.T) {
	large := strings.Repeat("<\n", 2<<20)     // 4 MB, 6 MB as JSON
	tooLarge := strings.Repeat("\x01", 4<<20) // 4 MB, 24 MB as JSON
	f := &fake{results: []models.Result{{Stdout: large, OK: true}, {Stdout: large, OK: true}, {Stdout: tooLarge, OK: true}, {Stdout: large, OK: true}}}
	handle(t, f, job("cpp", "", ""))
	var got []models.Result
	for _, message := range f.messages {
		if len(message) > 16<<20 {
			t.Errorf("a message has %d bytes", len(message))
		}
		var part struct{ Result []models.Result }
		if err := json.Unmarshal([]byte(message), &part); err != nil {
			t.Fatal(err)
		}
		got = append(got, part.Result...)
	}
	if len(f.messages) != 2 || len(got) != 4 {
		t.Fatalf("got %d results in %d messages", len(got), len(f.messages))
	}
	for i, result := range got {
		if i == 2 {
			if result.OK || !strings.Contains(result.Stderr, "Output limit exceeded") {
				t.Errorf("got %+v", result.Stderr)
			}
		} else if !result.OK || result.Stdout != large {
			t.Errorf("result %d was changed", i)
		}
	}
}
