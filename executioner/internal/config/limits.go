package config

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
)

// The requester (Senatus, from the language/problem) asks for a time and memory limit. A server (this executioner)
// has capability caps. Two rules keep verdicts independent of which server picks a job up:
//
//  1. A worker only accepts a job whose limits it can fully give (Satisfies). Otherwise the job is passed on to
//     another worker, so a weak server never silently shortens a limit.
//  2. The time limit is a CPU time limit (user + system time the program itself used), so it does not change with how
//     busy the server is. A server whose CPU is genuinely slower than the reference declares TIME_LIMIT_SCALE (for
//     example 2 for "half as fast") and gets a proportionally larger CPU allowance, while the limit reported to the
//     participant stays the same.

// Caps are the highest limits this server accepts.
type Caps struct {
	Name           string
	MaxTimeSeconds float64
	MaxMemoryMB    float64
	TimeScale      float64
}

type Limits struct {
	TimeSeconds float64
	MemoryMB    float64
}

// Satisfies tells whether this server can give a job exactly the limits it asks for, and if not, why.
func (c Caps) Satisfies(want Limits) (reason string, ok bool) {
	if want.TimeSeconds > c.MaxTimeSeconds {
		return fmt.Sprintf("time limit %gs is above this server's %gs", want.TimeSeconds, c.MaxTimeSeconds), false
	}
	if want.MemoryMB > c.MaxMemoryMB {
		return fmt.Sprintf("memory limit %gMB is above this server's %gMB", want.MemoryMB, c.MaxMemoryMB), false
	}
	return "", true
}

// Clamp lowers limits to what this server can give, for jobs that did not go through Satisfies.
func (c Caps) Clamp(want Limits) Limits {
	return Limits{
		TimeSeconds: min(want.TimeSeconds, c.MaxTimeSeconds),
		MemoryMB:    math.Floor(min(want.MemoryMB, c.MaxMemoryMB)),
	}
}

var memoryPattern = regexp.MustCompile(`(?i)^(\d+(?:\.\d+)?)\s*([kmgt]?)b?$`)

// ParseMemoryMB reads "512m", "2G" or a plain number of megabytes.
func ParseMemoryMB(text string) (float64, bool) {
	match := memoryPattern.FindStringSubmatch(strings.TrimSpace(text))
	if match == nil {
		return 0, false
	}
	amount, err := strconv.ParseFloat(match[1], 64)
	if err != nil {
		return 0, false
	}
	factor := map[string]float64{"": 1, "k": 1.0 / 1024, "m": 1, "g": 1024, "t": 1024 * 1024}[strings.ToLower(match[2])]
	return amount * factor, amount > 0
}

// Requested reads the limits of a job: numbers or strings, with the fallback for what is missing or makes no sense.
func Requested(maxCPUTime, maxMemory json.RawMessage, fallback Limits) Limits {
	limits := fallback
	if seconds, err := strconv.ParseFloat(plain(maxCPUTime), 64); err == nil && seconds > 0 && !math.IsInf(seconds, 0) {
		limits.TimeSeconds = seconds
	}
	if mb, ok := ParseMemoryMB(plain(maxMemory)); ok {
		limits.MemoryMB = mb
	}
	return limits
}

func plain(value json.RawMessage) string {
	return strings.Trim(string(value), `"`)
}
