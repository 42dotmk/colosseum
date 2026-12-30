package languages

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestFind(t *testing.T) {
	for codeName, want := range map[string]string{"cpp": "cpp", " C++ ": "cpp", "gcc": "cpp", "nodejs": "javascript", "zig": "zig"} {
		if got, ok := Find(codeName); !ok || got != want {
			t.Errorf("Find(%q) = %q, %v, want %q", codeName, got, ok, want)
		}
	}
	for _, codeName := range []string{"", "cobol", "../gcc"} {
		if got, ok := Find(codeName); ok {
			t.Errorf("Find(%q) = %q, want none", codeName, got)
		}
	}
}

func TestEnabled(t *testing.T) {
	got, err := Enabled("python, c++,gcc")
	if want := []string{"cpp", "python"}; err != nil || !slices.Equal(got, want) {
		t.Errorf("got %v, %v, want %v", got, err, want)
	}
	for _, all := range []string{"", "all"} {
		if got, err := Enabled(all); err != nil || len(got) != len(registry.Runtimes) {
			t.Errorf("Enabled(%q) = %v, %v, want every language", all, got, err)
		}
	}
	if _, err := Enabled("cpp,cobol"); err == nil {
		t.Error("an unknown language must be an error")
	}
}

func TestEveryLanguageHasARuntime(t *testing.T) {
	for language, image := range registry.Runtimes {
		if _, err := os.Stat(filepath.Join("../../runtimes/languages", image, "language.sh")); err != nil {
			t.Errorf("%s: %v", language, err)
		}
	}
	for alias, language := range registry.Aliases {
		if registry.Runtimes[language] == "" {
			t.Errorf("alias %s points to the unknown language %s", alias, language)
		}
	}
}
