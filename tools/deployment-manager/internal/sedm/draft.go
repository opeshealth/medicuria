package sedm

import (
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type Draft struct {
	Version       int64      `json:"version"`
	Configuration string     `json:"configuration"`
	UpdatedAt     *time.Time `json:"updatedAt,omitempty"`
}

var ErrDraftConflict = errors.New("draft was changed by another administrator, reload before saving")

func (s *Store) ReadDraft() (Draft, error) {
	var draft Draft
	data, err := os.ReadFile(filepath.Join(s.Directory, "draft.json"))
	if os.IsNotExist(err) {
		return draft, nil
	}
	if err != nil {
		return draft, err
	}
	if len(data) > 2<<20 {
		return draft, errors.New("invalid draft size")
	}
	return draft, json.Unmarshal(data, &draft)
}

func (s *Store) SaveDraft(version int64, configuration string) (Draft, error) {
	var empty Draft
	if len(configuration) > 1024*1024 {
		return empty, errors.New("draft exceeds 1 MiB")
	}
	// Incomplete values are allowed, but credential fields and arbitrary data are
	// refused by the same typed configuration boundary used by executable plans.
	var config Deployment
	decoder := json.NewDecoder(strings.NewReader(configuration))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&config); err != nil {
		return empty, errors.New("draft must be a JSON deployment object with known fields and secret references")
	}
	var extra any
	if decoder.Decode(&extra) != io.EOF {
		return empty, errors.New("draft must contain one JSON document")
	}
	if strings.TrimSpace(configuration) == "null" {
		return empty, errors.New("draft must be an object")
	}
	if config.Spec.Backups.DestinationRef != "" && !strings.HasPrefix(config.Spec.Backups.DestinationRef, "secret://") {
		return empty, errors.New("backup destination must be a secret reference")
	}
	unlock, err := lock(filepath.Join(s.Directory, ".lock"))
	if err != nil {
		return empty, err
	}
	defer unlock()
	previous, err := s.ReadDraft()
	if err != nil {
		return empty, err
	}
	if previous.Version != version {
		return empty, ErrDraftConflict
	}
	now := time.Now().UTC()
	draft := Draft{version + 1, configuration, &now}
	data, err := json.Marshal(draft)
	if err != nil {
		return empty, err
	}
	file, err := os.CreateTemp(s.Directory, ".draft-*")
	if err != nil {
		return empty, err
	}
	defer os.Remove(file.Name())
	if err = file.Chmod(0600); err == nil {
		_, err = file.Write(data)
	}
	if err == nil {
		err = file.Sync()
	}
	closeErr := file.Close()
	if err != nil {
		return empty, err
	}
	if closeErr != nil {
		return empty, closeErr
	}
	if err = os.Rename(file.Name(), filepath.Join(s.Directory, "draft.json")); err != nil {
		return empty, err
	}
	return draft, syncDirectory(s.Directory)
}
