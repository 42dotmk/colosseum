package config

import (
	"encoding/json"
	"testing"
)

func TestParseMemoryMB(t *testing.T) {
	for text, want := range map[string]float64{"1G": 1024, "512m": 512, "256": 256, "64MB": 64, "512k": 0.5, "1.5g": 1536} {
		if got, ok := ParseMemoryMB(text); !ok || got != want {
			t.Errorf("ParseMemoryMB(%q) = %v, %v, want %v", text, got, ok, want)
		}
	}
	for _, text := range []string{"", "nonsense", "-1", "0"} {
		if got, ok := ParseMemoryMB(text); ok {
			t.Errorf("ParseMemoryMB(%q) = %v, want none", text, got)
		}
	}
}

func TestRequested(t *testing.T) {
	fallback := Limits{TimeSeconds: 10, MemoryMB: 256}
	for _, test := range []struct {
		time, memory string
		want         Limits
	}{
		{`0.5`, `64`, Limits{0.5, 64}},
		{`"2"`, `"1G"`, Limits{2, 1024}},
		{``, ``, fallback},
		{`null`, `null`, fallback},
		{`0`, `-1`, fallback},
		{`"NaN"`, `{}`, fallback},
	} {
		if got := Requested(json.RawMessage(test.time), json.RawMessage(test.memory), fallback); got != test.want {
			t.Errorf("Requested(%s, %s) = %v, want %v", test.time, test.memory, got, test.want)
		}
	}
}

func TestCaps(t *testing.T) {
	small := Caps{MaxTimeSeconds: 2, MaxMemoryMB: 64}
	if got, want := small.Clamp(Limits{5, 256}), (Limits{2, 64}); got != want {
		t.Errorf("a server that is too weak: got %v, want %v", got, want)
	}
	if got, want := small.Clamp(Limits{1, 32.5}), (Limits{1, 32}); got != want {
		t.Errorf("a stricter request: got %v, want %v", got, want)
	}
	if _, ok := small.Satisfies(Limits{2, 64}); !ok {
		t.Error("limits equal to the caps must be accepted")
	}
	for _, want := range []Limits{{2.1, 64}, {2, 65}} {
		if reason, ok := small.Satisfies(want); ok || reason == "" {
			t.Errorf("%v must be declined with a reason", want)
		}
	}
}

func TestLoad(t *testing.T) {
	t.Setenv("LANGUAGES", "")
	config, err := Load()
	if err != nil || config.Caps.MaxTimeSeconds != 10 || config.Caps.MaxMemoryMB != 1024 || config.CPUs != 1 {
		t.Errorf("defaults: %+v, %v", config, err)
	}
	if config.Defaults != (Limits{TimeSeconds: 5, MemoryMB: 256}) {
		t.Errorf("default limits: %+v", config.Defaults)
	}
	t.Setenv("MAX_EXECUTION_TIME", "3")
	t.Setenv("MEMORY_LIMIT_PER_EXECUTION", "128m")
	t.Setenv("CPU_LIMIT_PER_EXECUTION", "0")
	t.Setenv("OUTPUT_LIMIT_MB", "0")
	config, err = Load()
	if err != nil || config.Caps.MaxTimeSeconds != 3 || config.Caps.MaxMemoryMB != 128 || config.CPUs != 0 || config.OutputLimitMB != 0 {
		t.Errorf("from the environment: %+v, %v", config, err)
	}
	for key, value := range map[string]string{"MAX_EXECUTION_TIME": "fast", "PREFETCH_COUNT": "0", "OUTPUT_LIMIT_MB": "0.5"} {
		t.Run(key, func(t *testing.T) {
			t.Setenv(key, value)
			if _, err := Load(); err == nil {
				t.Error("an invalid setting must be an error")
			}
		})
	}
}
