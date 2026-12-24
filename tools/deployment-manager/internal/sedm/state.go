// Saved installation operations: their plan, steps and history. This is the only place that runs an installation.
// Each save is atomic and chained by fingerprint. A change needs an independent approval, and one with an unknown outcome is never
// repeated by itself.

package sedm

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

type Step struct {
	ID          string     `json:"id"`
	Action      string     `json:"action"`
	DependsOn   []string   `json:"dependsOn"`
	State       string     `json:"state"`
	Mutating    bool       `json:"mutating"`
	Attempts    int        `json:"attempts"`
	RetrySafe   bool       `json:"retrySafe"`
	StartedAt   *time.Time `json:"startedAt,omitempty"`
	CompletedAt *time.Time `json:"completedAt,omitempty"`
}

type Audit struct {
	At           time.Time `json:"at"`
	Actor        string    `json:"actor"`
	Event        string    `json:"event"`
	PreviousHash string    `json:"previousHash"`
	StateHash    string    `json:"stateHash"`
	Hash         string    `json:"hash"`
}

type Operation struct {
	ID          string     `json:"id"`
	Kind        string     `json:"kind"`
	Actor       string     `json:"actor"`
	Fingerprint string     `json:"fingerprint"`
	PlanDigest  string     `json:"planDigest"`
	Config      Deployment `json:"config"`
	State       string     `json:"state"`
	CreatedAt   time.Time  `json:"createdAt"`
	UpdatedAt   time.Time  `json:"updatedAt"`
	Steps       []Step     `json:"steps"`
	Audit       []Audit    `json:"audit"`
	Error       string     `json:"error,omitempty"`
	FailedStep  string     `json:"failedStep,omitempty"`
	Remediation string     `json:"remediation,omitempty"`
}

type Store struct{ Directory string }

// NewStore opens the private state folder. It refuses a folder with other files in it instead of changing that folder's permissions.
func NewStore(path string) (*Store, error) {
	path, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	if info, statErr := os.Lstat(path); statErr == nil {
		if !info.IsDir() || info.Mode()&os.ModeSymlink != 0 {
			return nil, errors.New("state directory must be a real dedicated directory")
		}
		entries, readErr := os.ReadDir(path)
		if readErr != nil {
			return nil, readErr
		}
		if len(entries) > 0 {
			marker, markerErr := os.Lstat(filepath.Join(path, ".sedm-state-v1"))
			if markerErr != nil || !marker.Mode().IsRegular() {
				return nil, errors.New("refusing to change permissions on an unrecognized nonempty state directory")
			}
		}
	} else if !os.IsNotExist(statErr) {
		return nil, statErr
	}
	if err = privateDirectory(path); err != nil {
		return nil, err
	}
	info, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if info.Mode()&os.ModeSymlink != 0 || !info.IsDir() {
		return nil, errors.New("state directory must be a real directory")
	}
	marker, err := os.OpenFile(filepath.Join(path, ".sedm-state-v1"), os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		return nil, err
	}
	if err = marker.Close(); err != nil {
		return nil, err
	}
	return &Store{path}, nil
}

func identifier() string {
	data := make([]byte, 16)
	if _, err := rand.Read(data); err != nil {
		panic(err)
	}
	return hex.EncodeToString(data)
}

// Load reads one operation and refuses it when its audit chain, its plan or its last state was changed outside this program.
func (s *Store) Load(id string) (Operation, error) {
	var op Operation
	if len(id) != 32 {
		return op, errors.New("invalid operation identifier")
	}
	if _, err := hex.DecodeString(id); err != nil {
		return op, errors.New("invalid operation identifier")
	}
	path := filepath.Join(s.Directory, id+".json")
	info, err := os.Lstat(path)
	if err != nil {
		return op, err
	}
	if !info.Mode().IsRegular() || info.Size() > 8*1024*1024 {
		return op, errors.New("invalid operation record")
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return op, err
	}
	if err = json.Unmarshal(data, &op); err != nil {
		return op, err
	}
	previous := ""
	for _, entry := range op.Audit {
		hash := entry.Hash
		entry.Hash = ""
		if entry.PreviousHash != previous || Fingerprint(entry) != hash {
			return op, errors.New("audit chain integrity failure")
		}
		previous = hash
	}
	if op.ID != id || Fingerprint(op.Config) != op.Fingerprint || digestPlan(op) != op.PlanDigest {
		return op, errors.New("operation plan integrity failure")
	}
	if len(op.Audit) == 0 || op.Audit[len(op.Audit)-1].StateHash != digestState(op) {
		return op, errors.New("operation checkpoint integrity failure")
	}
	return op, nil
}

func digestState(op Operation) string { op.Audit = nil; return Fingerprint(op) }

// digestPlan covers what an approval is given for: the configuration, the actor and the steps, not their progress.
func digestPlan(op Operation) string {
	type plannedStep struct {
		ID, Action string
		DependsOn  []string
		Mutating   bool
	}
	steps := make([]plannedStep, 0, len(op.Steps))
	for _, step := range op.Steps {
		steps = append(steps, plannedStep{step.ID, step.Action, step.DependsOn, step.Mutating})
	}
	return Fingerprint(struct {
		ID, Kind, Fingerprint, Actor string
		Steps                        []plannedStep
	}{op.ID, op.Kind, op.Fingerprint, op.Actor, steps})
}

// save adds an audit entry and replaces the file in one step, so that a crash leaves either the old state or the new one.
func (s *Store) save(op *Operation, actor, event string) error {
	op.UpdatedAt = time.Now().UTC()
	previous := ""
	if len(op.Audit) > 0 {
		previous = op.Audit[len(op.Audit)-1].Hash
	}
	entry := Audit{At: op.UpdatedAt, Actor: actor, Event: event, PreviousHash: previous, StateHash: digestState(*op)}
	entry.Hash = Fingerprint(entry)
	op.Audit = append(op.Audit, entry)
	data, err := json.MarshalIndent(op, "", "  ")
	if err != nil {
		return err
	}
	file, err := os.CreateTemp(s.Directory, ".operation-*")
	if err != nil {
		return err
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
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err = os.Rename(file.Name(), filepath.Join(s.Directory, op.ID+".json")); err != nil {
		return err
	}
	return syncDirectory(s.Directory)
}

func (s *Store) List() ([]Operation, error) {
	files, err := filepath.Glob(filepath.Join(s.Directory, "*.json"))
	if err != nil {
		return nil, err
	}
	operations := make([]Operation, 0, len(files))
	for _, file := range files {
		if len(filepath.Base(file)) != 37 {
			continue
		}
		op, err := s.Load(filepath.Base(file)[:len(filepath.Base(file))-5])
		if err != nil {
			return nil, err
		}
		operations = append(operations, op)
	}
	sort.Slice(operations, func(i, j int) bool { return operations[i].CreatedAt.Before(operations[j].CreatedAt) })
	return operations, nil
}

// Plan validates the configuration and stores the fixed steps of an installation. It changes nothing on the server.
func (s *Store) Plan(config Deployment, kind, actor string) (Operation, error) {
	var op Operation
	if err := config.Validate(); err != nil {
		return op, err
	}
	if kind != "install" && kind != "upgrade" {
		return op, errors.New("unsupported execution plan kind")
	}
	unlock, err := lock(filepath.Join(s.Directory, ".lock"))
	if err != nil {
		return op, err
	}
	defer unlock()
	op = Operation{ID: identifier(), Kind: kind, Actor: actor, Fingerprint: Fingerprint(config), Config: config, State: "PLANNED", CreatedAt: time.Now().UTC()}
	for index, action := range []string{"verify-inputs", "helm-lint", "helm-render", "cluster-preflight", "helm-apply", "workload-health"} {
		dependencies := []string{}
		if index > 0 {
			dependencies = append(dependencies, fmt.Sprintf("step-%02d", index))
		}
		op.Steps = append(op.Steps, Step{ID: fmt.Sprintf("step-%02d", index+1), Action: action, DependsOn: dependencies, State: "PLANNED", Mutating: action == "helm-apply"})
	}
	op.PlanDigest = digestPlan(op)
	err = s.save(&op, actor, "PLAN_CREATED")
	return op, err
}

type Runner interface {
	Run(context.Context, string, []string) error
}
type ProcessRunner struct{ Directory string }

func (r ProcessRunner) Run(ctx context.Context, binary string, arguments []string) error {
	if binary != "helm" && binary != "kubectl" {
		return errors.New("execution binary is not allow-listed")
	}
	ctx, cancel := context.WithTimeout(ctx, 20*time.Minute)
	defer cancel()
	command := exec.CommandContext(ctx, binary, arguments...)
	command.Dir = r.Directory
	// Child output can contain Secret objects or environment values. Never persist it.
	if err := command.Run(); err != nil {
		return fmt.Errorf("%s operation failed, inspect authorized local tool logs: %w", binary, err)
	}
	return nil
}

// Execute runs the open steps of an approved operation from a private copy of the verified release. The approval is checked again before
// the step that changes the server. When that step ends in doubt, the operation waits for a person and is never repeated by itself.
func (s *Store) Execute(ctx context.Context, id, actor, root string, authorize bool, runner Runner) (Operation, error) {
	unlock, err := lock(filepath.Join(s.Directory, ".lock"))
	if err != nil {
		return Operation{}, err
	}
	defer unlock()
	op, err := s.Load(id)
	if err != nil {
		return op, err
	}
	if op.State == "COMPLETED" {
		return op, nil
	}
	if op.State == "CANCELLED" || op.State == "REQUIRES_INTERVENTION" {
		return op, errors.New("operation requires an independently reviewed recovery plan")
	}
	if !authorize {
		op.State = "AWAITING_APPROVAL"
		err = s.save(&op, actor, "HOST_AUTHORIZATION_REQUIRED")
		return op, err
	}
	if err = VerifyApproval(s.Directory, op, actor); err != nil {
		op.State = "AWAITING_APPROVAL"
		op.Error = err.Error()
		if saveErr := s.save(&op, actor, "INDEPENDENT_APPROVAL_REQUIRED"); saveErr != nil {
			return op, saveErr
		}
		return op, err
	}
	for _, step := range op.Steps {
		if step.State == "RUNNING" && step.Mutating {
			op.State = "REQUIRES_INTERVENTION"
			op.Error = "interrupted mutation has an unknown outcome, inspect Helm release and migration ledger before recovery"
			op.FailedStep = step.ID
			op.Remediation = remediationFor(step.Action, false)
			if err := s.save(&op, actor, "UNCERTAIN_MUTATION"); err != nil {
				return op, err
			}
			return op, errors.New(op.Error)
		}
	}
	op.State = "VALIDATING"
	if err = s.save(&op, actor, "EXECUTION_AUTHORIZED"); err != nil {
		return op, err
	}
	trustKey := filepath.Join(s.Directory, "release-trust.pub")
	executionRoot := filepath.Join(s.Directory, "releases", op.ID)
	if err = verifyInstallation(root, trustKey, op.Config); err == nil {
		err = snapshotRelease(root, executionRoot, trustKey)
	}
	if err != nil {
		op.State = "FAILED"
		op.Error = err.Error()
		if saveErr := s.save(&op, actor, "RELEASE_VERIFICATION_FAILED"); saveErr != nil {
			return op, saveErr
		}
		return op, err
	}
	for i := range op.Steps {
		step := &op.Steps[i]
		if step.State == "COMPLETED" {
			continue
		}
		if step.Mutating {
			if err = VerifyApproval(s.Directory, op, actor); err != nil {
				op.State = "AWAITING_APPROVAL"
				op.Error = err.Error()
				if saveErr := s.save(&op, actor, "APPROVAL_EXPIRED_BEFORE_MUTATION"); saveErr != nil {
					return op, saveErr
				}
				return op, err
			}
		}
		if err = ctx.Err(); err != nil {
			// Stopping between steps leaves nothing uncertain: the operation can resume where it stopped.
			op.State = "PAUSED"
			op.Error = "operation stopped between steps, resume to continue"
			err = s.save(&op, actor, "PAUSED")
			return op, err
		}
		if step.State == "FAILED" || (step.State == "PLANNED" && step.Attempts > 0) {
			op.State = "RETRYING"
			op.Error = ""
			if err = s.save(&op, actor, "RETRY_STARTED:"+step.Action); err != nil {
				return op, err
			}
		}
		now := time.Now().UTC()
		step.State = "RUNNING"
		step.StartedAt = &now
		step.Attempts++
		op.State = "RUNNING"
		op.Error = ""
		if err = s.save(&op, actor, "STEP_STARTED:"+step.Action); err != nil {
			return op, err
		}
		if err = executeStep(ctx, executionRoot, trustKey, op.Config, step.Action, runner); err != nil {
			step.State = "FAILED"
			step.RetrySafe = !step.Mutating
			op.State = "FAILED"
			if step.Mutating {
				op.State = "REQUIRES_INTERVENTION"
			}
			op.Error = err.Error()
			op.FailedStep = step.ID
			op.Remediation = remediationFor(step.Action, step.RetrySafe)
			if saveErr := s.save(&op, actor, "STEP_FAILED:"+step.Action); saveErr != nil {
				return op, saveErr
			}
			return op, err
		}
		now = time.Now().UTC()
		step.CompletedAt = &now
		step.State = "COMPLETED"
		if err = s.save(&op, actor, "STEP_COMPLETED:"+step.Action); err != nil {
			return op, err
		}
	}
	op.State = "COMPLETED"
	op.FailedStep = ""
	op.Remediation = ""
	err = s.save(&op, actor, "INSTALLATION_COMPLETED_RELEASE_REMAINS_GATED")
	return op, err
}

// remediationFor tells the technician exactly what to do next, in plain words, for the step that failed.
func remediationFor(action string, retrySafe bool) string {
	if retrySafe {
		return fmt.Sprintf("Step %s failed before it changed the server. Correct the cause shown in the error, then retry: run the same command again with the same --operation. Steps already completed are not repeated.", action)
	}
	return fmt.Sprintf("Step %s changes the server and its outcome is unknown. Inspect the Helm release (helm status and helm history) and the database migration ledger. Then record what you found with `operation resolve`, approved by the independent approver, and resume.", action)
}

var resolutionFindings = map[string]bool{"NOT_APPLIED": true, "APPLIED": true}

// Resolve records an independently approved finding about an uncertain mutation and makes the operation resumable.
// Every mutating step is idempotent (helm upgrade --install), so both findings resume by running that step again;
// the finding is kept in the audit trail for the commissioning record.
func (s *Store) Resolve(id, actor, finding string) (Operation, error) {
	unlock, err := lock(filepath.Join(s.Directory, ".lock"))
	if err != nil {
		return Operation{}, err
	}
	defer unlock()
	op, err := s.Load(id)
	if err != nil {
		return op, err
	}
	if op.State != "REQUIRES_INTERVENTION" {
		return op, errors.New("only an operation that requires intervention can be resolved")
	}
	if !resolutionFindings[finding] {
		return op, errors.New("finding must be NOT_APPLIED or APPLIED")
	}
	if err = VerifyApproval(s.Directory, op, actor); err != nil {
		return op, err
	}
	for i := range op.Steps {
		step := &op.Steps[i]
		if step.Mutating && (step.State == "RUNNING" || step.State == "FAILED") {
			step.State = "PLANNED"
			step.StartedAt = nil
		}
	}
	op.State = "PAUSED"
	op.Error = ""
	op.Remediation = "Resume the operation. The step that was uncertain will run again."
	err = s.save(&op, actor, "RECOVERY_RESOLVED:"+finding)
	return op, err
}

// executeStep runs one listed step. The approved values file is checked again each time, because it could have changed since the last
// step.
func executeStep(ctx context.Context, root, trustKey string, d Deployment, action string, runner Runner) error {
	chart, err := Within(root, "deploy/production/chart/medicuria")
	if err != nil {
		return err
	}
	values, err := Within(root, d.Spec.Installation.ValuesFile)
	if err != nil {
		return err
	}
	data, err := os.ReadFile(values)
	if err != nil {
		return err
	}
	if hashBytes(data) != d.Spec.Installation.ValuesSHA256 {
		return errors.New("Helm values checksum changed or was never approved")
	}
	if err = checkHelmGovernance(data); err != nil {
		return err
	}
	common := []string{"--kube-context", d.Spec.Installation.Context, "--namespace", d.Spec.Installation.Namespace}
	switch action {
	case "verify-inputs":
		return verifyInstallation(root, trustKey, d)
	case "helm-lint":
		return runner.Run(ctx, "helm", []string{"lint", chart, "--strict", "-f", values})
	case "helm-render":
		return runner.Run(ctx, "helm", append([]string{"template", d.Metadata.Name, chart, "-f", values}, common...))
	case "cluster-preflight":
		return runner.Run(ctx, "kubectl", []string{"--context", d.Spec.Installation.Context, "auth", "can-i", "create", "deployments", "--namespace", d.Spec.Installation.Namespace, "--quiet"})
	case "helm-apply":
		if err = verifyInstallation(root, trustKey, d); err != nil {
			return err
		}
		return runner.Run(ctx, "helm", append([]string{"upgrade", "--install", d.Metadata.Name, chart, "-f", values, "--wait", "--timeout", "15m"}, common...))
	case "workload-health":
		return runner.Run(ctx, "kubectl", []string{"--context", d.Spec.Installation.Context, "--namespace", d.Spec.Installation.Namespace, "wait", "--for=condition=Available", "deployment", "--selector=app.kubernetes.io/instance=" + d.Metadata.Name, "--timeout=300s"})
	default:
		return errors.New("step is not allow-listed")
	}
}

// verifyInstallation proves that the release, the chosen values and every chart file are covered by the trusted signature.
func verifyInstallation(root, trustKey string, d Deployment) error {
	resolvedRoot, err := filepath.EvalSymlinks(root)
	if err != nil {
		return err
	}
	root = resolvedRoot
	// Artifact authenticity is validated separately against a trusted release key.
	// The release manifest binds all chart files and selected values to signed bytes.
	manifest := filepath.Join(root, "medicuria-deployment-manifest.json")
	if err := VerifyRelease(manifest, manifest+".signature", trustKey, root); err != nil {
		return err
	}
	data, err := boundedFile(manifest, 16<<20)
	if err != nil {
		return err
	}
	if hashBytes(data) != d.Spec.Release.ManifestSHA256 {
		return errors.New("release manifest does not match the approved configuration digest")
	}
	var release ReleaseManifest
	if err = json.Unmarshal(data, &release); err != nil {
		return err
	}
	signed := map[string]bool{}
	for _, artifact := range release.Artifacts {
		signed[artifact.Path] = true
	}
	values, err := Within(root, d.Spec.Installation.ValuesFile)
	if err != nil {
		return err
	}
	relative, err := filepath.Rel(root, values)
	if err != nil || !signed[filepath.ToSlash(relative)] {
		return errors.New("selected Helm values are absent from the signed release")
	}
	err = filepath.WalkDir(filepath.Join(root, "deploy", "production", "chart", "medicuria"), func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.Type()&os.ModeSymlink != 0 {
			return errors.New("chart symlinks are forbidden")
		}
		if entry.IsDir() {
			return nil
		}
		relative, err := filepath.Rel(root, path)
		if err != nil || !signed[filepath.ToSlash(relative)] {
			return errors.New("chart file is absent from the signed release")
		}
		return nil
	})
	if err != nil {
		return err
	}
	migrationCount := 0
	err = filepath.WalkDir(filepath.Join(root, "services"), func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !entry.IsDir() && filepath.Ext(path) == ".sql" {
			migrationCount++
			relative, err := filepath.Rel(root, path)
			if err != nil || !signed[filepath.ToSlash(relative)] {
				return errors.New("migration SQL is absent from the signed release")
			}
		}
		if !entry.IsDir() && strings.Contains(strings.ToLower(entry.Name()), "quarantine") && filepath.Ext(path) == ".sql" {
			return errors.New("quarantined migrations require independent review before automated deployment")
		}
		return nil
	})
	if err != nil {
		return err
	}
	if migrationCount == 0 {
		return errors.New("signed migration source inventory is required before installation")
	}
	return nil
}
