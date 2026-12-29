package executor

import (
	"encoding/json"
	"testing"

	"colosseum/internal/models"
)

func TestFilesOf(t *testing.T) {
	job := models.Job{
		Sources: []models.File{{Filename: "main.cpp", Content: "code"}},
		Input:   []models.File{{Filename: "t1", Content: "1"}},
		Options: models.Options{EntrypointFile: "main.cpp", InteractorSource: "judge"},
	}
	files, err := filesOf(job)
	if err != nil || len(files) != 2 {
		t.Errorf("got %v, %v, want the source and the input only", files, err)
	}
	job.Options.Interactive = "1"
	if files, err = filesOf(job); err != nil || len(files) != 3 {
		t.Errorf("got %v, %v, want the interactor as well", files, err)
	}
	for _, name := range []string{"", "..", "../x", "a/b", ".hidden", "-x", "a b", "x\n"} {
		bad := job
		bad.Input = []models.File{{Filename: name}}
		if _, err := filesOf(bad); err == nil {
			t.Errorf("input name %q must be refused", name)
		}
		bad = job
		bad.Options.EntrypointFile = name
		if _, err := filesOf(bad); err == nil {
			t.Errorf("entrypoint %q must be refused", name)
		}
	}
}

func TestArchiveRoundTrip(t *testing.T) {
	archive, err := createArchive([]string{"output"}, []file{{"output/t1.stdout", "ok\n"}, {"output/t2.stdout", ""}})
	if err != nil {
		t.Fatal(err)
	}
	files, err := readArchive(archive)
	if err != nil || len(files) != 2 || files["t1.stdout"] != "ok\n" {
		t.Errorf("got %v, %v", files, err)
	}
}

func TestResults(t *testing.T) {
	inputs := []models.File{{Filename: "a", Metadata: json.RawMessage(`{"id":1}`)}, {Filename: "b"}}
	got := results(inputs, &run{
		exitCode: 1,
		log:      "details",
		output:   map[string]string{"a.stdout": "42\n", "a.status": "ok\n", "a.time": "0.123\n", "a.mem": "1.50\n"},
	})
	text, err := json.Marshal(models.JobResult{Result: got, Metadata: json.RawMessage(`{"submissionId":"x"}`)})
	want := `{"result":[{"stdout":"42\n","stderr":"","ok":true,"time":0.123,"memory":1.5,"metadata":{"id":1}},` +
		`{"stdout":"","stderr":"Execution runtime failed (exit code 1)\ndetails","ok":false,"time":null,"memory":null}],` +
		`"metadata":{"submissionId":"x"}}`
	if err != nil || string(text) != want {
		t.Errorf("got  %s\nwant %s (%v)", text, want, err)
	}
}

func TestNumber(t *testing.T) {
	for value, want := range map[float64]string{10: "10", 0.1: "0.1", 2.0004: "2", 0.12345: "0.123", 100: "100"} {
		if got := number(value); got != want {
			t.Errorf("number(%v) = %s, want %s", value, got, want)
		}
	}
}
