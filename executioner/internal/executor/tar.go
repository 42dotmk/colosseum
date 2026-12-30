package executor

import (
	"archive/tar"
	"bytes"
	"errors"
	"io"
	"path"
)

type file struct{ name, content string }

func createArchive(directories []string, files []file) (io.Reader, error) {
	var archive bytes.Buffer
	writer := tar.NewWriter(&archive)
	for _, name := range directories {
		if err := writer.WriteHeader(&tar.Header{Typeflag: tar.TypeDir, Name: name + "/", Mode: 0o700}); err != nil {
			return nil, err
		}
	}
	for _, f := range files {
		if err := writer.WriteHeader(&tar.Header{Name: f.name, Mode: 0o600, Size: int64(len(f.content))}); err != nil {
			return nil, err
		}
		if _, err := io.WriteString(writer, f.content); err != nil {
			return nil, err
		}
	}
	return &archive, writer.Close()
}

// readArchive returns the regular files of an archive by their name without the directory.
func readArchive(archive io.Reader) (map[string]string, error) {
	files := map[string]string{}
	for reader := tar.NewReader(archive); ; {
		header, err := reader.Next()
		if errors.Is(err, io.EOF) {
			return files, nil
		}
		if err != nil {
			return nil, err
		}
		if header.Typeflag != tar.TypeReg {
			continue
		}
		content, err := io.ReadAll(reader)
		if err != nil {
			return nil, err
		}
		files[path.Base(header.Name)] = string(content)
	}
}
