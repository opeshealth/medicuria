// Commands of the deployment manager: they read the options and call package sedm, which holds the rules.
// Exit code 3 means that a command ran and its answer is "not safe yet"; 1 means that it failed.

package cli

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/user"
	"path/filepath"
	"strings"
	"time"

	"github.com/Opesware-Technologies/medicuria/tools/deployment-manager/internal/sedm"
)

var errBlocked = errors.New("verification remains blocked, inspect the structured result")

// Main runs the deployment manager command.
func Main() {
	if err := run(os.Args[1:]); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return
		}
		fmt.Fprintln(os.Stderr, err)
		if errors.Is(err, errBlocked) {
			os.Exit(3)
		}
		os.Exit(1)
	}
}

// run reads the options, runs one command and prints its result. Changing a server needs its explicit option and an approval.
func run(args []string) error {
	if len(args) == 0 {
		return errors.New("usage: medicuriactl <command> [--root repository] [--json] (see docs/deployment-manager/README.md)")
	}
	parts := []string{}
	for len(args) > 0 && !strings.HasPrefix(args[0], "-") {
		parts = append(parts, args[0])
		args = args[1:]
	}
	command := strings.Join(parts, " ")
	flags := flag.NewFlagSet(command, flag.ContinueOnError)
	userConfigDirectory, err := os.UserConfigDir()
	if err != nil {
		return errors.New("an owner-private operating-system configuration directory is required")
	}
	root := flags.String("root", ".", "Medicuria checkout or verified release directory")
	configPath := flags.String("config", "", "HospitalDeployment YAML or JSON")
	statePath := flags.String("state-dir", filepath.Join(userConfigDirectory, "MEDICURIA", "SEDM"), "private durable operation state directory")
	operationID := flags.String("operation", "", "saved operation identifier")
	resourceName := flags.String("name", "", "configured node or service name for a read-only inspection")
	databaseService := flags.String("database-service", "", "approved local libpq service reference for read-only database observations")
	approvedRelay := flags.String("approved-config", "", "independently approved relay scopes and source keys, in worker JSON format")
	activeRelay := flags.String("relay-config", "", "active worker JSON configuration or its scope and source projection")
	relayRegistry := flags.String("source-registry", "", "active worker source registry or its key projection")
	jsonOutput := flags.Bool("json", false, "emit machine-readable JSON")
	dryRun := flags.Bool("dry-run", false, "create a plan without host changes")
	authorize := flags.Bool("authorize-host-changes", false, "explicitly authorize the saved installation plan against the selected cluster")
	listen := flags.String("listen", "127.0.0.1:8765", "loopback management listener")
	ui := flags.String("ui-dir", "apps/deployment-manager/dist", "built management UI directory")
	bundle := flags.String("bundle", "", "offline .tar.zst or .tar.gz package")
	input := flags.String("input", "", "reviewed offline release directory")
	output := flags.String("output", "", "new output path")
	key := flags.String("key", "", "externally supplied Ed25519 PEM public or signing key")
	release := flags.String("release", "", "approved release identifier")
	approver := flags.String("approver", "", "independent approval authority actor")
	expiresIn := flags.Duration("expires-in", 30*time.Minute, "approval lifetime, maximum one hour")
	manifest := flags.String("manifest", "", "release manifest path")
	target := flags.String("target", "", "observation of the machine that would receive a restore, JSON")
	purpose := flags.String("purpose", "", "restore purpose: VERIFICATION or DISASTER_RECOVERY")
	pointInTime := flags.String("point-in-time", "", "restore to this RFC 3339 time instead of the latest archived WAL")
	finding := flags.String("finding", "", "independently reviewed finding about an uncertain step: NOT_APPLIED or APPLIED")
	sourceOffline := flags.Bool("source-confirmed-offline", false, "confirm the failed source machine is powered off before a disaster recovery restore")
	if err := flags.Parse(args); err != nil {
		return err
	}
	if flags.NArg() != 0 {
		return errors.New("unexpected positional arguments")
	}
	absRoot, err := filepath.Abs(*root)
	if err != nil {
		return err
	}
	emit := func(value any) error {
		encoder := json.NewEncoder(os.Stdout)
		if !*jsonOutput {
			encoder.SetIndent("", "  ")
		}
		return encoder.Encode(value)
	}
	if result := recoveryCommand(command, recoveryOptions{Input: *input, Key: *key, Target: *target, Purpose: *purpose, PointInTime: *pointInTime, SourceOffline: *sourceOffline}, time.Now().UTC()); result.Handled {
		if result.Err != nil {
			return result.Err
		}
		if err := emit(result.Value); err != nil {
			return err
		}
		if result.Blocked {
			return errBlocked
		}
		return nil
	}
	switch command {
	case "version":
		return emit(map[string]string{"name": "Medicuria Enterprise Deployment Manager", "version": sedm.Version})
	case "doctor", "discovery":
		return emit(sedm.Discover())
	case "inventory":
		value, err := sedm.RepositoryInventory(context.Background(), absRoot)
		if err != nil {
			return err
		}
		return emit(value)
	case "database status", "database verify", "database replication":
		value, err := sedm.ObserveDatabase(context.Background(), *databaseService, command)
		if err != nil {
			return err
		}
		if err = emit(value); err != nil {
			return err
		}
		if command == "database verify" && value["observationState"] != "OBSERVED" {
			return errBlocked
		}
		return nil
	case "audit-relay verify":
		if *approvedRelay == "" || *activeRelay == "" || *relayRegistry == "" {
			return errors.New("audit-relay verify requires --approved-config, --relay-config, --source-registry and relay status JSON on stdin")
		}
		inputs := make([]*os.File, 0, 3)
		for _, path := range []string{*approvedRelay, *activeRelay, *relayRegistry} {
			file, err := os.Open(path)
			if err != nil {
				return errors.New("unable to open a relay commissioning input")
			}
			defer file.Close()
			inputs = append(inputs, file)
		}
		result, err := sedm.VerifyRelayCoverage(inputs[0], inputs[1], inputs[2], os.Stdin)
		if err != nil {
			return err
		}
		if err := emit(result); err != nil {
			return err
		}
		if result.State != "COVERAGE_OBSERVED" {
			return errBlocked
		}
		return nil
	case "acceptance status":
		return emit(sedm.Acceptance())
	case "acceptance verify":
		if err := emit(sedm.Acceptance()); err != nil {
			return err
		}
		return errBlocked
	case "offline bundle build":
		if *input == "" || *bundle == "" || *key == "" || *release == "" {
			return errors.New("offline build requires --input --bundle --key --release")
		}
		if err = sedm.BuildBundle(*input, *bundle, *key, *release); err != nil {
			return err
		}
		return emit(map[string]string{"status": "BUILT", "bundle": *bundle})
	case "offline bundle verify":
		if *manifest == "" || *key == "" {
			return errors.New("verify requires --manifest --key --root")
		}
		if err = sedm.VerifyRelease(*manifest, *manifest+".signature", *key, absRoot); err != nil {
			return err
		}
		return emit(map[string]string{"status": "VERIFIED"})
	case "offline bundle import":
		if *bundle == "" || *output == "" || *key == "" {
			return errors.New("import requires --bundle --output --key")
		}
		if err = sedm.ImportBundle(*bundle, *output, *key); err != nil {
			return err
		}
		return emit(map[string]string{"status": "VERIFIED_AND_IMPORTED", "directory": *output})
	}
	current, err := user.Current()
	if err != nil {
		return err
	}
	actor := "local-os:" + current.Uid
	var config sedm.Deployment
	if *configPath != "" {
		data, err := os.ReadFile(*configPath)
		if err != nil {
			return err
		}
		config, err = sedm.Decode(data, filepath.Join(absRoot, "tools/deployment-manager/schemas/medicuria-deployment-schema.json"))
		if err != nil {
			return err
		}
		if err = sedm.ValidateProfile(absRoot, config); err != nil {
			return err
		}
	}
	if command == "preflight" {
		if *configPath == "" {
			return errors.New("preflight requires --config")
		}
		checks := sedm.Preflight(absRoot, config)
		if err := emit(map[string]any{"checks": checks, "acceptance": sedm.Acceptance()}); err != nil {
			return err
		}
		for _, check := range checks {
			if check.Status == "FAIL" || check.Status == "BLOCKED" || check.Status == "UNVERIFIED" {
				return errBlocked
			}
		}
		return nil
	}
	readCommands := map[string]bool{"health": true, "nodes list": true, "nodes inspect": true, "services list": true, "services inspect": true}
	if readCommands[command] {
		if *configPath == "" {
			return errors.New("read-only cluster observations require --config with explicit context and namespace")
		}
		value, err := sedm.ClusterCommand(context.Background(), config, command, *resourceName)
		if err != nil {
			return err
		}
		return emit(value)
	}
	if command == "diagnostics" || command == "support bundle" {
		value := map[string]any{"version": sedm.Version, "discovery": sedm.Discover(), "acceptance": sedm.Acceptance(), "sensitiveLogsIncluded": false}
		if command == "support bundle" {
			if *output == "" {
				return errors.New("support bundle requires --output")
			}
			data, _ := json.MarshalIndent(value, "", "  ")
			f, err := os.OpenFile(*output, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
			if err != nil {
				return err
			}
			_, writeErr := f.Write(data)
			closeErr := f.Close()
			if writeErr != nil {
				return writeErr
			}
			if closeErr != nil {
				return closeErr
			}
			return emit(map[string]string{"status": "SANITIZED", "output": *output})
		}
		return emit(value)
	}
	allowed := map[string]bool{"init": true, "plan": true, "install": true, "upgrade plan": true, "upgrade execute": true, "status": true, "serve": true, "approval sign": true, "operation resolve": true}
	if !allowed[command] {
		return fmt.Errorf("command %q requires an infrastructure adapter or independent recovery authority that is not yet integrated, see SEDM implementation status", command)
	}
	store, err := sedm.NewStore(*statePath)
	if err != nil {
		return err
	}
	switch command {
	case "approval sign":
		if *operationID == "" || *key == "" || *output == "" || *approver == "" {
			return errors.New("approval signing requires --operation --approver --key --output")
		}
		if *expiresIn <= 0 || *expiresIn > time.Hour {
			return errors.New("approval lifetime must be positive and at most one hour")
		}
		op, err := store.Load(*operationID)
		if err != nil {
			return err
		}
		if err = sedm.SignApproval(op, *approver, time.Now().UTC().Add(*expiresIn), *key, *output); err != nil {
			return err
		}
		return emit(map[string]string{"status": "SIGNED_APPROVAL", "operationId": op.ID, "output": *output})
	case "operation resolve":
		if *operationID == "" || *finding == "" {
			return errors.New("operation resolve requires --operation and --finding (NOT_APPLIED or APPLIED) and an independent approval for the operation")
		}
		op, err := store.Resolve(*operationID, actor, *finding)
		if err != nil {
			return err
		}
		return emit(op)
	case "init":
		return emit(map[string]string{"stateDirectory": store.Directory, "status": "INITIALIZED"})
	case "status":
		value, err := store.List()
		if err != nil {
			return err
		}
		return emit(value)
	case "plan", "upgrade plan":
		if *configPath == "" {
			return errors.New("plan requires --config")
		}
		kind := "install"
		if command == "upgrade plan" {
			kind = "upgrade"
		}
		op, err := store.Plan(config, kind, actor)
		if err != nil {
			return err
		}
		return emit(op)
	case "install", "upgrade execute":
		if *dryRun {
			if *configPath == "" {
				return errors.New("dry-run requires --config")
			}
			op, err := store.Plan(config, "install", actor)
			if err != nil {
				return err
			}
			return emit(op)
		}
		if *operationID == "" {
			return errors.New("execution requires a saved --operation identifier")
		}
		op, err := store.Execute(context.Background(), *operationID, actor, absRoot, *authorize, sedm.ProcessRunner{Directory: absRoot})
		emit(op)
		if err == nil && (op.State == "AWAITING_APPROVAL" || op.State == "PAUSED") {
			return errBlocked
		}
		return err
	case "serve":
		host, _, err := net.SplitHostPort(*listen)
		if err != nil || net.ParseIP(host) == nil || !net.ParseIP(host).IsLoopback() {
			return errors.New("management listener must use an explicit loopback IP")
		}
		uiPath, err := sedm.Within(absRoot, *ui)
		if err != nil {
			return err
		}
		token := make([]byte, 32)
		// Reuse the OS cryptographic random source, never a repository credential.
		tokenFile, err := os.CreateTemp(store.Directory, "bootstrap-*.token")
		if err != nil {
			return err
		}
		defer os.Remove(tokenFile.Name())
		if _, err = rand.Read(token); err != nil {
			tokenFile.Close()
			return err
		}
		bootstrap := fmt.Sprintf("%x", token)
		if _, err = tokenFile.WriteString(bootstrap); err != nil {
			tokenFile.Close()
			return err
		}
		tokenFile.Close()
		api := &sedm.Server{Root: absRoot, UIDirectory: uiPath, Store: store, Actor: actor, AllowHostChanges: *authorize, DatabaseService: *databaseService, BootstrapToken: bootstrap, Origin: "http://" + *listen, Runner: sedm.ProcessRunner{Directory: absRoot}}
		server := &http.Server{Addr: *listen, Handler: api.Handler(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 30 * time.Second, WriteTimeout: 120 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 * 1024}
		fmt.Fprintf(os.Stderr, "SEDM local administration on %s, bootstrap credential file %s expires in 10 minutes\n", api.Origin, tokenFile.Name())
		return server.ListenAndServe()
	}
	return errors.New("unreachable command")
}
