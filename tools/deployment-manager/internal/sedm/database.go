// Reads the state of the hospital's PostgreSQL for the manager: version, TLS, row security, role and replication.
// Fixed read-only queries through psql and a connection the administrator set up. No password, SQL text or patient row passes here.

package sedm

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"math"
	"os/exec"
	"regexp"
	"time"
)

const databaseOutputLimit = 64 * 1024

var databaseServiceName = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,62}$`)

// This query reads PostgreSQL metadata only. It neither reads application rows
// nor returns SQL text, role names, client addresses or replication slot names.
const databaseObservationSQL = `SELECT jsonb_build_object(
 'serverVersionNum',current_setting('server_version_num')::integer,
 'transactionReadOnly',current_setting('transaction_read_only')='on',
 'tlsActive',coalesce((SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()),false),
 'inRecovery',pg_is_in_recovery(),
 'roleSuperuser',(SELECT rolsuper FROM pg_roles WHERE oid=current_user::regrole),
 'roleBypassRls',(SELECT rolbypassrls FROM pg_roles WHERE oid=current_user::regrole),
 'roleCreateDatabase',(SELECT rolcreatedb FROM pg_roles WHERE oid=current_user::regrole),
 'roleCreateRole',(SELECT rolcreaterole FROM pg_roles WHERE oid=current_user::regrole),
 'roleReplication',(SELECT rolreplication FROM pg_roles WHERE oid=current_user::regrole),
 'connectionOwnsDatabase',pg_has_role(current_user,(SELECT datdba FROM pg_database WHERE datname=current_database()),'MEMBER'),
 'ownedApplicationSchemaCount',(SELECT count(*) FROM pg_namespace n
   WHERE n.nspname ~ '^medicuria(_|$)' AND n.nspname<>'medicuria_migrator' AND pg_has_role(current_user,n.nspowner,'MEMBER')),
 'privilegedMembershipCount',(SELECT count(*) FROM pg_roles r
   WHERE r.oid<>current_user::regrole AND pg_has_role(current_user,r.oid,'MEMBER')
   AND (r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication
        OR r.rolname IN ('pg_execute_server_program','pg_read_server_files','pg_write_server_files','pg_read_all_data','pg_write_all_data'))),
 'applicationTableCount',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname ~ '^medicuria(_|$)' AND n.nspname<>'medicuria_migrator' AND c.relkind IN ('r','p')),
 'ownedApplicationTableCount',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname ~ '^medicuria(_|$)' AND n.nspname<>'medicuria_migrator' AND c.relkind IN ('r','p') AND pg_has_role(current_user,c.relowner,'MEMBER')),
 'rlsDisabledTableCount',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname ~ '^medicuria(_|$)' AND n.nspname<>'medicuria_migrator' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity),
 'forceRlsDisabledTableCount',(SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname ~ '^medicuria(_|$)' AND n.nspname<>'medicuria_migrator' AND c.relkind IN ('r','p') AND NOT c.relforcerowsecurity),
 'replicationDetailsVisible',pg_has_role(current_user,'pg_monitor','MEMBER'),
 'replicationPeerCount',CASE WHEN pg_has_role(current_user,'pg_monitor','MEMBER') THEN (SELECT count(*) FROM pg_stat_replication) ELSE NULL END,
 'streamingPeerCount',CASE WHEN pg_has_role(current_user,'pg_monitor','MEMBER') THEN (SELECT count(*) FROM pg_stat_replication WHERE state='streaming') ELSE NULL END,
 'writeLagSeconds',CASE WHEN pg_has_role(current_user,'pg_monitor','MEMBER') THEN (SELECT max(extract(epoch FROM write_lag)) FROM pg_stat_replication) ELSE NULL END,
 'flushLagSeconds',CASE WHEN pg_has_role(current_user,'pg_monitor','MEMBER') THEN (SELECT max(extract(epoch FROM flush_lag)) FROM pg_stat_replication) ELSE NULL END,
 'replayLagSeconds',CASE WHEN pg_has_role(current_user,'pg_monitor','MEMBER') THEN (SELECT max(extract(epoch FROM replay_lag)) FROM pg_stat_replication) ELSE NULL END
);`

type databaseReader interface {
	Read(context.Context, []string) ([]byte, error)
}

type psqlDatabaseReader struct{}

type limitedDatabaseBuffer struct {
	bytes.Buffer
	exceeded bool
}

func (b *limitedDatabaseBuffer) Write(data []byte) (int, error) {
	if len(data) > databaseOutputLimit-b.Len() {
		b.exceeded = true
		return 0, errors.New("database observation exceeds size limit")
	}
	return b.Buffer.Write(data)
}

func (psqlDatabaseReader) Read(ctx context.Context, arguments []string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	command := exec.CommandContext(ctx, "psql", arguments...)
	command.WaitDelay = 2 * time.Second
	var output limitedDatabaseBuffer
	command.Stdout = &output
	// libpq and authentication errors may contain connection details. Keep
	// stderr out of manager responses, audit records and support bundles.
	command.Stderr = io.Discard
	err := command.Run()
	if output.exceeded {
		return nil, errors.New("database observation exceeds size limit")
	}
	if ctx.Err() != nil {
		return nil, errors.New("database observation cancelled or timed out")
	}
	if err != nil {
		return nil, errors.New("database read failed, verify the approved local service, TLS trust and restricted login")
	}
	return output.Bytes(), nil
}

// databaseArguments gives the only psql command line that is ever run: read only, fixed query, no password.
func databaseArguments(service string) []string {
	connection := "service=" + service + " sslmode=verify-full connect_timeout=5 application_name=medicuria-sedm-observer options='-c default_transaction_read_only=on -c statement_timeout=5000 -c lock_timeout=1000'"
	return []string{"-X", "-A", "-t", "-w", "--set=ON_ERROR_STOP=1", "--pset=pager=off", "--dbname", connection, "--command", databaseObservationSQL}
}

type databaseObservation struct {
	ServerVersionNum            *int64   `json:"serverVersionNum"`
	TransactionReadOnly         *bool    `json:"transactionReadOnly"`
	TLSActive                   *bool    `json:"tlsActive"`
	InRecovery                  *bool    `json:"inRecovery"`
	RoleSuperuser               *bool    `json:"roleSuperuser"`
	RoleBypassRLS               *bool    `json:"roleBypassRls"`
	RoleCreateDatabase          *bool    `json:"roleCreateDatabase"`
	RoleCreateRole              *bool    `json:"roleCreateRole"`
	RoleReplication             *bool    `json:"roleReplication"`
	ConnectionOwnsDatabase      *bool    `json:"connectionOwnsDatabase"`
	OwnedApplicationSchemaCount *int64   `json:"ownedApplicationSchemaCount"`
	PrivilegedMembershipCount   *int64   `json:"privilegedMembershipCount"`
	ApplicationTableCount       *int64   `json:"applicationTableCount"`
	OwnedApplicationTableCount  *int64   `json:"ownedApplicationTableCount"`
	RLSDisabledTableCount       *int64   `json:"rlsDisabledTableCount"`
	ForceRLSDisabledTableCount  *int64   `json:"forceRlsDisabledTableCount"`
	ReplicationDetailsVisible   *bool    `json:"replicationDetailsVisible"`
	ReplicationPeerCount        *int64   `json:"replicationPeerCount"`
	StreamingPeerCount          *int64   `json:"streamingPeerCount"`
	WriteLagSeconds             *float64 `json:"writeLagSeconds"`
	FlushLagSeconds             *float64 `json:"flushLagSeconds"`
	ReplayLagSeconds            *float64 `json:"replayLagSeconds"`
}

// decodeDatabaseObservation accepts only a complete and consistent answer. A missing figure is an error, never zero.
func decodeDatabaseObservation(data []byte) (databaseObservation, error) {
	var observation databaseObservation
	if len(data) > databaseOutputLimit {
		return observation, errors.New("database observation exceeds size limit")
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&observation); err != nil {
		return observation, errors.New("database returned invalid observation JSON")
	}
	var trailing any
	if decoder.Decode(&trailing) != io.EOF {
		return observation, errors.New("database returned more than one observation")
	}
	for _, value := range []*bool{observation.TransactionReadOnly, observation.TLSActive, observation.InRecovery, observation.RoleSuperuser, observation.RoleBypassRLS, observation.RoleCreateDatabase, observation.RoleCreateRole, observation.RoleReplication, observation.ConnectionOwnsDatabase, observation.ReplicationDetailsVisible} {
		if value == nil {
			return observation, errors.New("database observation is incomplete")
		}
	}
	for _, value := range []*int64{observation.ServerVersionNum, observation.PrivilegedMembershipCount, observation.ApplicationTableCount, observation.OwnedApplicationTableCount, observation.OwnedApplicationSchemaCount, observation.RLSDisabledTableCount, observation.ForceRLSDisabledTableCount} {
		if value == nil || *value < 0 {
			return observation, errors.New("database observation is incomplete or has invalid counts")
		}
	}
	if *observation.OwnedApplicationTableCount > *observation.ApplicationTableCount || *observation.RLSDisabledTableCount > *observation.ApplicationTableCount || *observation.ForceRLSDisabledTableCount > *observation.ApplicationTableCount {
		return observation, errors.New("database observation contains inconsistent table counts")
	}
	if *observation.ReplicationDetailsVisible {
		if observation.ReplicationPeerCount == nil || observation.StreamingPeerCount == nil || *observation.ReplicationPeerCount < 0 || *observation.StreamingPeerCount < 0 || *observation.StreamingPeerCount > *observation.ReplicationPeerCount {
			return observation, errors.New("database replication observation is incomplete")
		}
	} else if observation.ReplicationPeerCount != nil || observation.StreamingPeerCount != nil || observation.WriteLagSeconds != nil || observation.FlushLagSeconds != nil || observation.ReplayLagSeconds != nil {
		return observation, errors.New("database returned replication details without verified visibility")
	}
	for _, value := range []*float64{observation.WriteLagSeconds, observation.FlushLagSeconds, observation.ReplayLagSeconds} {
		if value != nil && (*value < 0 || math.IsNaN(*value) || math.IsInf(*value, 0)) {
			return observation, errors.New("database returned invalid replication lag")
		}
	}
	return observation, nil
}

// ObserveDatabase uses an administrator-provisioned libpq service reference and
// fixed read-only metadata queries. It never accepts a DSN, password or SQL text.
func ObserveDatabase(ctx context.Context, service, kind string) (map[string]any, error) {
	return observeDatabase(ctx, service, kind, psqlDatabaseReader{})
}

// observeDatabase judges the answer. BLOCKED means that a protection is missing, NO_DATA that there are no tables yet.
func observeDatabase(ctx context.Context, service, kind string, reader databaseReader) (map[string]any, error) {
	if !databaseServiceName.MatchString(service) {
		return nil, errors.New("database observation requires an approved local service name")
	}
	if kind != "database status" && kind != "database verify" && kind != "database replication" {
		return nil, errors.New("database command is not in the read-only allow-list")
	}
	data, err := reader.Read(ctx, databaseArguments(service))
	if err != nil {
		return nil, err
	}
	observation, err := decodeDatabaseObservation(data)
	if err != nil {
		return nil, err
	}
	issues := []string{}
	if *observation.ServerVersionNum != 180006 {
		issues = append(issues, "authoritative_postgresql_18_6_not_verified")
	}
	if !*observation.TransactionReadOnly {
		issues = append(issues, "read_only_session_not_verified")
	}
	if !*observation.TLSActive {
		issues = append(issues, "verified_tls_not_active")
	}
	restrictedRole := !*observation.RoleSuperuser && !*observation.RoleBypassRLS && !*observation.RoleCreateDatabase && !*observation.RoleCreateRole && !*observation.RoleReplication && !*observation.ConnectionOwnsDatabase && *observation.PrivilegedMembershipCount == 0 && *observation.OwnedApplicationTableCount == 0 && *observation.OwnedApplicationSchemaCount == 0
	if !restrictedRole {
		issues = append(issues, "connection_role_is_not_restricted")
	}
	if *observation.RLSDisabledTableCount != 0 || *observation.ForceRLSDisabledTableCount != 0 {
		issues = append(issues, "application_rls_or_force_rls_missing")
	}
	state := "OBSERVED"
	if len(issues) > 0 {
		state = "BLOCKED"
	}
	if *observation.ApplicationTableCount == 0 {
		if state == "OBSERVED" {
			state = "NO_DATA"
		}
		issues = append(issues, "no_application_tables_observed")
	}
	result := map[string]any{
		"observedAt": time.Now().UTC(), "serviceReference": service, "observationState": state,
		"serverVersionNum": *observation.ServerVersionNum, "tlsActive": *observation.TLSActive,
		"transactionReadOnly": *observation.TransactionReadOnly, "inRecovery": *observation.InRecovery,
		"connectionRoleRestricted": restrictedRole, "issues": issues,
		"productionAuthorized": false, "clinicalReleaseAuthorized": false,
		"scope": "current database metadata and current login only",
	}
	if kind == "database verify" {
		result["applicationTableCount"] = *observation.ApplicationTableCount
		result["ownedApplicationTableCount"] = *observation.OwnedApplicationTableCount
		result["ownedApplicationSchemaCount"] = *observation.OwnedApplicationSchemaCount
		result["connectionOwnsDatabase"] = *observation.ConnectionOwnsDatabase
		result["rlsDisabledTableCount"] = *observation.RLSDisabledTableCount
		result["forceRlsDisabledTableCount"] = *observation.ForceRLSDisabledTableCount
		result["rowIsolationNegativeTestsExecuted"] = false
	}
	if kind == "database replication" {
		lagState := "UNKNOWN"
		if observation.ReplayLagSeconds != nil {
			lagState = "OBSERVED"
		}
		if !*observation.ReplicationDetailsVisible && state == "OBSERVED" {
			result["observationState"] = "UNVERIFIED"
		}
		result["replicationDetailsVisible"] = *observation.ReplicationDetailsVisible
		result["replicationPeerCount"] = observation.ReplicationPeerCount
		result["streamingPeerCount"] = observation.StreamingPeerCount
		result["writeLagSeconds"] = observation.WriteLagSeconds
		result["flushLagSeconds"] = observation.FlushLagSeconds
		result["replayLagSeconds"] = observation.ReplayLagSeconds
		result["replicationLagState"] = lagState
		result["failoverAuthorized"] = false
	}
	return result, nil
}
