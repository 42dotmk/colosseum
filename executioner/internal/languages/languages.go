// Package languages knows the languages that can be judged and the runtime image (runtimes/languages/<image>) that
// runs each of them. Every image runs programs through runtimes/shared: an unprivileged user with CPU, memory and
// output limits.
package languages

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

// Also read by scripts/dev.js and the e2e tests. "aliases" are other names in use for the code name of a language in
// Senatus.
//
//go:embed languages.json
var registryJSON []byte

var registry struct {
	Runtimes map[string]string `json:"runtimes"`
	Aliases  map[string]string `json:"aliases"`
}

func init() {
	if err := json.Unmarshal(registryJSON, &registry); err != nil {
		panic(fmt.Sprintf("languages.json: %v", err))
	}
}

// Find returns the language for a code name in Senatus.
func Find(codeName string) (language string, ok bool) {
	name := strings.ToLower(strings.TrimSpace(codeName))
	if alias, isAlias := registry.Aliases[name]; isAlias {
		name = alias
	}
	_, ok = registry.Runtimes[name]
	return name, ok
}

// Image returns the runtime image of a language returned by Find.
func Image(language string) string {
	return registry.Runtimes[language]
}

// Enabled parses a comma separated list of languages, sorted. Empty or "all" means every language.
func Enabled(list string) ([]string, error) {
	var enabled []string
	for name := range strings.SplitSeq(list, ",") {
		if name = strings.TrimSpace(name); name == "" {
			continue
		}
		if strings.EqualFold(name, "all") {
			enabled = nil
			break
		}
		language, ok := Find(name)
		if !ok {
			return nil, fmt.Errorf("LANGUAGES contains an unknown language: %s", name)
		}
		enabled = append(enabled, language)
	}
	if len(enabled) == 0 {
		for language := range registry.Runtimes {
			enabled = append(enabled, language)
		}
	}
	slices.Sort(enabled)
	return slices.Compact(enabled), nil
}
