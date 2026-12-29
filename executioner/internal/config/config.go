// Package config reads the settings of this server from the environment.
package config

import (
	"fmt"
	"os"
	"runtime"
	"strconv"
	"time"

	"colosseum/internal/languages"
)

type Config struct {
	RabbitURL string
	// Executions run at the same time. Each job also compiles (a CPU and memory heavy step in the same container), so
	// the default is half the CPU cores. Raise it only on a machine that has been checked.
	Prefetch int
	// How long a job may keep being passed on because the servers that see it cannot satisfy it, before it fails.
	// This is time based (not a count of passes): a capable server may just be busy, and the job must wait for it.
	MaxJobWait   time.Duration
	DeclineDelay time.Duration
	Languages    []string

	Caps     Caps
	Defaults Limits // for jobs that do not state a limit

	ImageBase string
	// Optional: run the runtime image for another CPU architecture (for example linux/arm64, emulated or native)
	Platform      string
	EnableNetwork bool
	// One core per execution by default, with one concurrent job per core, so executions do not steal CPU from each
	// other (a compile in one container must not slow the timed run in another). 0 removes the quota.
	CPUs              float64
	PidsLimit         int64
	CompileHeadroomMB int64
	CompileTimeout    float64
	// Safety net for programs that wait without using the CPU (sleep, blocked read). The verdict itself is on CPU time.
	WallFactor       float64
	WallSlackSeconds float64
	OutputLimitMB    int64
}

func Load() (Config, error) {
	r := reader{}
	host, _ := os.Hostname()
	enabled, err := languages.Enabled(os.Getenv("LANGUAGES"))
	if err != nil {
		return Config{}, err
	}
	c := Config{
		RabbitURL:    r.text("RABBIT_URL", "amqp://guest:guest@127.0.0.1:5672"),
		Prefetch:     int(r.whole("PREFETCH_COUNT", int64(max(1, runtime.NumCPU()/2)), 1)),
		MaxJobWait:   time.Duration(r.number("MAX_JOB_WAIT_SECONDS", 120) * float64(time.Second)),
		DeclineDelay: time.Duration(r.numberOrZero("DECLINE_DELAY_MS", 250) * float64(time.Millisecond)),
		Languages:    enabled,
		Caps: Caps{
			Name:           r.text("EXECUTOR_NAME", host),
			MaxTimeSeconds: r.number("MAX_EXECUTION_TIME", 10),
			MaxMemoryMB:    r.memory("MEMORY_LIMIT_PER_EXECUTION", 1024),
			TimeScale:      r.number("TIME_LIMIT_SCALE", 1),
		},
		Defaults: Limits{
			TimeSeconds: r.number("DEFAULT_EXECUTION_TIME", 10),
			MemoryMB:    r.memory("DEFAULT_EXECUTION_MEMORY", 256),
		},
		ImageBase:         r.text("IMAGE_BASE", "ghcr.io/42dotmk/colosseum-executioner-"),
		Platform:          os.Getenv("EXECUTION_PLATFORM"),
		EnableNetwork:     os.Getenv("ENABLE_NETWORK_IN_EXECUTION") == "true",
		CPUs:              r.numberOrZero("CPU_LIMIT_PER_EXECUTION", 1),
		PidsLimit:         r.whole("PIDS_LIMIT_PER_EXECUTION", 256, 0),
		CompileHeadroomMB: r.whole("COMPILE_HEADROOM_MB", 1024, 0),
		CompileTimeout:    r.number("COMPILE_TIMEOUT_SECONDS", 60),
		WallFactor:        r.number("WALL_FACTOR", 4),
		WallSlackSeconds:  r.numberOrZero("WALL_SLACK_SECONDS", 5),
		OutputLimitMB:     r.whole("OUTPUT_LIMIT_MB", 4, 0),
	}
	return c, r.err
}

// reader remembers the first setting that makes no sense: a server must not start with limits nobody asked for.
type reader struct{ err error }

func (r *reader) text(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

func (r *reader) fail(key string) {
	if r.err == nil {
		r.err = fmt.Errorf("%s has an invalid value: %q", key, os.Getenv(key))
	}
}

func (r *reader) numberOrZero(key string, fallback float64) float64 {
	text := os.Getenv(key)
	if text == "" {
		return fallback
	}
	value, err := strconv.ParseFloat(text, 64)
	if err != nil || !(value >= 0) || value > 1e9 {
		r.fail(key)
		return fallback
	}
	return value
}

func (r *reader) number(key string, fallback float64) float64 {
	value := r.numberOrZero(key, fallback)
	if value == 0 {
		r.fail(key)
	}
	return value
}

func (r *reader) whole(key string, fallback, least int64) int64 {
	text := os.Getenv(key)
	if text == "" {
		return fallback
	}
	value, err := strconv.ParseInt(text, 10, 64)
	if err != nil || value < least || value > 1e9 {
		r.fail(key)
		return fallback
	}
	return value
}

func (r *reader) memory(key string, fallback float64) float64 {
	text := os.Getenv(key)
	if text == "" {
		return fallback
	}
	value, ok := ParseMemoryMB(text)
	if !ok {
		r.fail(key)
		return fallback
	}
	return value
}
