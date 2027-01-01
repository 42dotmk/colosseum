package executor

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"slices"
	"strings"
	"time"

	"colosseum/internal/languages"

	"github.com/containerd/errdefs"
	"github.com/moby/moby/api/pkg/stdcopy"
	"github.com/moby/moby/api/types/container"
	"github.com/moby/moby/client"
	ocispec "github.com/opencontainers/image-spec/specs-go/v1"
)

const (
	workDir = "/exc"
	// Raise this and the label in the Dockerfile of the runtimes together whenever they stop working with older versions
	runtimeVersion      = "2"
	runtimeVersionLabel = "colosseum.runtime.version"
	executionLabel      = "colosseum.execution"
	// Longer than any job takes
	leftoverAge = 6 * time.Hour
)

func (e *Executor) image(language string) string {
	return e.config.ImageBase + languages.Image(language) + ":latest"
}

func (e *Executor) platform() *ocispec.Platform {
	if e.config.Platform == "" {
		return nil
	}
	parts := append(strings.SplitN(e.config.Platform, "/", 3), "", "")
	return &ocispec.Platform{OS: parts[0], Architecture: parts[1], Variant: parts[2]}
}

// PrepareImages makes sure that the image of every language is there and current, and pulls it if not. An outdated image
// would fail every submission, so the server must not take jobs with one.
func (e *Executor) PrepareImages(ctx context.Context) error {
	var images []string
	for _, language := range e.config.Languages {
		images = append(images, e.image(language))
	}
	slices.Sort(images)
	for _, image := range slices.Compact(images) {
		if err := e.prepareImage(ctx, image); err != nil {
			return err
		}
	}
	return nil
}

// PrepareImage does the same for one language.
func (e *Executor) PrepareImage(ctx context.Context, name string) error {
	language, ok := languages.Find(name)
	if !ok {
		return fmt.Errorf("Language %s is not supported", name)
	}
	return e.prepareImage(ctx, e.image(language))
}

func (e *Executor) prepareImage(ctx context.Context, image string) error {
	version, err := e.imageVersion(ctx, image)
	if err != nil && !errdefs.IsNotFound(err) {
		return err
	}
	if version != runtimeVersion {
		log.Printf("Pulling %s", image)
		if err := e.pull(ctx, image); err != nil {
			return fmt.Errorf("cannot pull %s (LANGUAGES sets which languages this server needs): %w", image, err)
		}
		if version, err = e.imageVersion(ctx, image); err != nil {
			return err
		}
	}
	if version != runtimeVersion {
		return fmt.Errorf("%s has runtime version %q, but this executioner needs %s. Update the executioner, or build "+
			"the image from this checkout (npm run runtimes:build)", image, version, runtimeVersion)
	}
	return nil
}

func (e *Executor) imageVersion(ctx context.Context, image string) (string, error) {
	info, err := e.docker.ImageInspect(ctx, image)
	if err != nil {
		return "", err
	}
	if info.Config == nil {
		return "", nil
	}
	return info.Config.Labels[runtimeVersionLabel], nil
}

func (e *Executor) pull(ctx context.Context, image string) error {
	options := client.ImagePullOptions{}
	if platform := e.platform(); platform != nil {
		options.Platforms = []ocispec.Platform{*platform}
	}
	response, err := e.docker.ImagePull(ctx, image, options)
	if err != nil {
		return err
	}
	defer response.Close()
	return response.Wait(ctx)
}

// KeepRemovingLeftovers removes the containers of servers that were killed while they were running jobs, now and every
// hour. Only old ones: newer ones may be in use, also by another server on this machine.
func (e *Executor) KeepRemovingLeftovers(ctx context.Context) {
	for {
		if err := e.removeLeftovers(ctx); err != nil && ctx.Err() == nil {
			log.Printf("Cannot remove old containers: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Hour):
		}
	}
}

func (e *Executor) removeLeftovers(ctx context.Context) error {
	list, err := e.docker.ContainerList(ctx, client.ContainerListOptions{
		All:     true,
		Filters: make(client.Filters).Add("label", executionLabel),
	})
	if err != nil {
		return err
	}
	for _, leftover := range list.Items {
		if time.Since(time.Unix(leftover.Created, 0)) > leftoverAge {
			e.remove(leftover.ID)
		}
	}
	return nil
}

func (e *Executor) remove(id string) {
	// Not the context of the job: the container must also go when that was cancelled
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if _, err := e.docker.ContainerRemove(ctx, id, client.ContainerRemoveOptions{Force: true}); err != nil {
		log.Printf("Cannot remove container %s: %v", id, err)
	}
}

type run struct {
	exitCode int64
	output   map[string]string // the files in the output directory
	log      string
}

// runContainer runs the image once with the files of a job and returns what it wrote.
func (e *Executor) runContainer(ctx context.Context, image string, env []string, memoryMB int64, files io.Reader) (*run, error) {
	host := &container.HostConfig{Resources: container.Resources{
		// Equal values disable swap, so the ceiling cannot be dodged
		Memory:     memoryMB << 20,
		MemorySwap: memoryMB << 20,
		NanoCPUs:   int64(e.config.CPUs * 1e9),
		PidsLimit:  &e.config.PidsLimit,
	}}
	if !e.config.EnableNetwork {
		host.NetworkMode = "none"
	}
	options := client.ContainerCreateOptions{
		Config:     &container.Config{Image: image, Env: env, Labels: map[string]string{executionLabel: e.config.Caps.Name}},
		HostConfig: host,
		Platform:   e.platform(),
	}
	created, err := e.docker.ContainerCreate(ctx, options)
	if errdefs.IsNotFound(err) {
		// The image was removed after the start, for example by docker image prune
		if err := e.prepareImage(ctx, image); err != nil {
			return nil, err
		}
		created, err = e.docker.ContainerCreate(ctx, options)
	}
	if err != nil {
		return nil, fmt.Errorf("cannot create the container: %w", err)
	}
	defer e.remove(created.ID)

	_, err = e.docker.CopyToContainer(ctx, created.ID, client.CopyToContainerOptions{DestinationPath: workDir, Content: files})
	if err != nil {
		return nil, fmt.Errorf("cannot copy the files of the job: %w", err)
	}
	if _, err = e.docker.ContainerStart(ctx, created.ID, client.ContainerStartOptions{}); err != nil {
		return nil, fmt.Errorf("cannot start the container: %w", err)
	}

	result := &run{}
	wait := e.docker.ContainerWait(ctx, created.ID, client.ContainerWaitOptions{Condition: container.WaitConditionNotRunning})
	select {
	case err := <-wait.Error:
		return nil, fmt.Errorf("cannot wait for the container: %w", err)
	case status := <-wait.Result:
		if status.Error != nil {
			return nil, errors.New(status.Error.Message)
		}
		result.exitCode = status.StatusCode
	}

	if result.exitCode != 0 {
		result.log = e.readLog(ctx, created.ID)
	}
	copied, err := e.docker.CopyFromContainer(ctx, created.ID, client.CopyFromContainerOptions{SourcePath: workDir + "/output"})
	if err != nil {
		return nil, fmt.Errorf("cannot read the output: %w", err)
	}
	defer copied.Content.Close()
	result.output, err = readArchive(copied.Content)
	return result, err
}

func (e *Executor) readLog(ctx context.Context, id string) string {
	logs, err := e.docker.ContainerLogs(ctx, id, client.ContainerLogsOptions{ShowStdout: true, ShowStderr: true, Tail: "200"})
	if err != nil {
		return err.Error()
	}
	defer logs.Close()
	var stdout, stderr bytes.Buffer
	if _, err := stdcopy.StdCopy(&stdout, &stderr, logs); err != nil {
		return err.Error()
	}
	return strings.TrimSpace(strings.TrimSpace(stderr.String()) + "\n" + strings.TrimSpace(stdout.String()))
}
