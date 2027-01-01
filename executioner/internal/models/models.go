// Package models describes the messages on the queue.
package models

import (
	"encoding/json"
	"errors"
)

// ErrInvalidJob: the job itself is wrong, so running it again does not help.
var ErrInvalidJob = errors.New("invalid job")

type File struct {
	Filename string          `json:"filename"`
	Content  string          `json:"content"`
	Metadata json.RawMessage `json:"metadata"` // returned with the result of this input
}

type Options struct {
	Language       string `json:"language"`
	EntrypointFile string `json:"entrypointFile"`
	// Requested limits, as a number or a string: see config.Requested
	MaxCPUTime json.RawMessage `json:"maxCpuTime"` // seconds
	MaxMemory  json.RawMessage `json:"maxMemory"`  // megabytes
	// "1" for interactive problems
	Interactive      string `json:"interactive"`
	InteractorSource string `json:"interactorSource"`
	CheckerSource    string `json:"checkerSource"`
}

type Job struct {
	Sources  []File          `json:"sources"`
	Input    []File          `json:"input"`
	Options  Options         `json:"options"`
	Metadata json.RawMessage `json:"metadata"`
	// When the first server passed the job on, in milliseconds since 1970
	FirstDeclinedAt int64 `json:"firstDeclinedAt"`
}

// Result is the outcome for one input.
type Result struct {
	Stdout string `json:"stdout"`
	Stderr string `json:"stderr"`
	// The program ran to a clean end within its limits. Whether the output is right is up to the caller.
	OK bool `json:"ok"`
	// CPU seconds the program used
	Time *float64 `json:"time"`
	// Peak resident memory of the program in MB
	Memory   *float64        `json:"memory"`
	Metadata json.RawMessage `json:"metadata,omitempty"`
}

type JobResult struct {
	Result   []json.RawMessage `json:"result"` // each a Result
	Metadata json.RawMessage   `json:"metadata,omitempty"`
}
