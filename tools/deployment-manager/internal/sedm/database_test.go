// Proves that the database check uses fixed read-only commands and reports an unsafe role or missing row security.
// Two tests use a real PostgreSQL and run only when it is supplied; the others need only the Go tools.

package sedm

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

type databaseFixtureReader struct {
	response  []byte
	failure   error
	arguments [][]string
}

func (r *databaseFixtureReader) Read(_ context.Context, args []string) ([]byte, error) {
	r.arguments = append(r.arguments, append([]string{}, args...))
	return r.response, r.failure
}

func databaseFixture() map[string]any {
	return map[string]any{
		"serverVersionNum": 180006, "transactionReadOnly": true, "tlsActive": true, "inRecovery": false,
		"roleSuperuser": false, "roleBypassRls": false, "roleCreateDatabase": false, "roleCreateRole": false, "roleReplication": false,
		"connectionOwnsDatabase": false, "ownedApplicationSchemaCount": 0,
		"privilegedMembershipCount": 0, "applicationTableCount": 14, "ownedApplicationTableCount": 0,
		"rlsDisabledTableCount": 0, "forceRlsDisabledTableCount": 0, "replicationDetailsVisible": false,
		"replicationPeerCount": nil, "streamingPeerCount": nil, "writeLagSeconds": nil, "flushLagSeconds": nil, "replayLagSeconds": nil,
	}
}

func fixtureDatabaseReader(t *testing.T, fields map[string]any) *databaseFixtureReader {
	t.Helper()
	data, err := json.Marshal(fields)
	if err != nil {
		t.Fatal(err)
	}
	return &databaseFixtureReader{response: data}
}

func TestDatabaseObserverUsesFixedReadOnlyVerifiedTLSArguments(t *testing.T) {
	reader := fixtureDatabaseReader(t, databaseFixture())
	result, err := observeDatabase(context.Background(), "hospital_analytics", "database verify", reader)
	if err != nil {
		t.Fatal(err)
	}
	if len(reader.arguments) != 1 || !reflect.DeepEqual(reader.arguments[0], databaseArguments("hospital_analytics")) {
		t.Fatal("unexpected database command")
	}
	connection := reader.arguments[0][7]
	for _, required := range []string{"service=hospital_analytics", "sslmode=verify-full", "connect_timeout=5", "default_transaction_read_only=on", "statement_timeout=5000", "lock_timeout=1000"} {
		if !strings.Contains(connection, required) {
			t.Fatal("missing database connection safeguard", required)
		}
	}
	if result["observationState"] != "OBSERVED" || result["connectionRoleRestricted"] != true || result["applicationTableCount"] != int64(14) {
		t.Fatal("incorrect scoped metadata result", result)
	}
	if result["productionAuthorized"] != false || result["rowIsolationNegativeTestsExecuted"] != false {
		t.Fatal("metadata observation fabricated acceptance")
	}
}

func TestDatabaseObserverRejectsUnsafeServiceOrCommandBeforeExecution(t *testing.T) {
	for _, service := range []string{"", "--host=remote", "postgresql://user:password@host/db", "service password=secret", "UPPER", "name\npassword=secret", strings.Repeat("a", 64)} {
		reader := fixtureDatabaseReader(t, databaseFixture())
		if _, err := observeDatabase(context.Background(), service, "database status", reader); err == nil || len(reader.arguments) != 0 {
			t.Fatal("unsafe service reached psql", service)
		}
	}
	reader := fixtureDatabaseReader(t, databaseFixture())
	if _, err := observeDatabase(context.Background(), "approved", "database failover execute", reader); err == nil || len(reader.arguments) != 0 {
		t.Fatal("unlisted command reached psql")
	}
}

func TestDatabaseObserverBlocksUnsafeRoleAndIsolationMetadata(t *testing.T) {
	for _, field := range []string{"roleSuperuser", "roleBypassRls", "roleCreateDatabase", "roleCreateRole", "roleReplication", "connectionOwnsDatabase", "privilegedMembershipCount", "ownedApplicationSchemaCount", "ownedApplicationTableCount", "rlsDisabledTableCount", "forceRlsDisabledTableCount", "serverVersionNum", "transactionReadOnly", "tlsActive"} {
		t.Run(field, func(t *testing.T) {
			fields := databaseFixture()
			switch field {
			case "serverVersionNum":
				fields[field] = 180007
			case "transactionReadOnly", "tlsActive":
				fields[field] = false
			case "privilegedMembershipCount", "ownedApplicationSchemaCount", "ownedApplicationTableCount", "rlsDisabledTableCount", "forceRlsDisabledTableCount":
				fields[field] = 1
			default:
				fields[field] = true
			}
			result, err := observeDatabase(context.Background(), "approved", "database verify", fixtureDatabaseReader(t, fields))
			if err != nil {
				t.Fatal(err)
			}
			if result["observationState"] != "BLOCKED" {
				t.Fatal("unsafe connection metadata accepted", field, result)
			}
		})
	}
}

func TestDatabaseObserverPreservesUnknownReplicationAndNoData(t *testing.T) {
	reader := fixtureDatabaseReader(t, databaseFixture())
	result, err := observeDatabase(context.Background(), "approved", "database replication", reader)
	if err != nil {
		t.Fatal(err)
	}
	if result["observationState"] != "UNVERIFIED" || result["replicationLagState"] != "UNKNOWN" || result["failoverAuthorized"] != false {
		t.Fatal("unobserved replication reported healthy")
	}
	encoded, _ := json.Marshal(result)
	if !strings.Contains(string(encoded), `"replayLagSeconds":null`) || !strings.Contains(string(encoded), `"replicationPeerCount":null`) {
		t.Fatal("missing data changed to zero", string(encoded))
	}
	fields := databaseFixture()
	fields["applicationTableCount"] = 0
	result, err = observeDatabase(context.Background(), "approved", "database verify", fixtureDatabaseReader(t, fields))
	if err != nil || result["observationState"] != "NO_DATA" {
		t.Fatal("absent application schema not represented", err)
	}
	fields["tlsActive"] = false
	result, err = observeDatabase(context.Background(), "approved", "database replication", fixtureDatabaseReader(t, fields))
	if err != nil || result["observationState"] != "BLOCKED" {
		t.Fatal("unknown replication obscured TLS failure", err)
	}
}

func TestDatabaseObserverReportsOnlyObservedReplicationStatistics(t *testing.T) {
	fields := databaseFixture()
	fields["replicationDetailsVisible"] = true
	fields["replicationPeerCount"] = 2
	fields["streamingPeerCount"] = 1
	fields["writeLagSeconds"] = 0.125
	fields["flushLagSeconds"] = nil
	fields["replayLagSeconds"] = 1.75
	result, err := observeDatabase(context.Background(), "approved", "database replication", fixtureDatabaseReader(t, fields))
	if err != nil {
		t.Fatal(err)
	}
	data, _ := json.Marshal(result)
	if result["replicationLagState"] != "OBSERVED" || !strings.Contains(string(data), `"replayLagSeconds":1.75`) || !strings.Contains(string(data), `"flushLagSeconds":null`) {
		t.Fatal("replication statistics changed", string(data))
	}
}

func TestDatabaseObserverRejectsMalformedMissingAndExtraMetadata(t *testing.T) {
	for _, response := range []string{"null", "{}", `{"serverVersionNum":180006}`, "not-json", strings.Repeat(" ", databaseOutputLimit+1)} {
		if _, err := observeDatabase(context.Background(), "approved", "database status", &databaseFixtureReader{response: []byte(response)}); err == nil {
			t.Fatal("invalid database response accepted")
		}
	}
	for _, mutate := range []func(map[string]any){
		func(fields map[string]any) { fields["password"] = "never-return" },
		func(fields map[string]any) { fields["applicationTableCount"] = -1 },
		func(fields map[string]any) { fields["ownedApplicationTableCount"] = 100 },
		func(fields map[string]any) { fields["replicationPeerCount"] = 1 },
		func(fields map[string]any) { fields["replicationDetailsVisible"] = true },
	} {
		fields := databaseFixture()
		mutate(fields)
		_, err := observeDatabase(context.Background(), "approved", "database status", fixtureDatabaseReader(t, fields))
		if err == nil || strings.Contains(err.Error(), "never-return") {
			t.Fatal("unsafe response was accepted or disclosed")
		}
	}
	reader := fixtureDatabaseReader(t, databaseFixture())
	reader.response = append(reader.response, []byte(" {}")...)
	if _, err := observeDatabase(context.Background(), "approved", "database status", reader); err == nil {
		t.Fatal("trailing JSON accepted")
	}
}

func TestDatabaseObserverRejectsProviderFailureAndBoundsOutput(t *testing.T) {
	reader := fixtureDatabaseReader(t, databaseFixture())
	reader.failure = errors.New("controlled reader failure")
	if _, err := observeDatabase(context.Background(), "approved", "database status", reader); err == nil {
		t.Fatal("provider failure reported success")
	}
	var output limitedDatabaseBuffer
	if _, err := output.Write(make([]byte, databaseOutputLimit+1)); err == nil || !output.exceeded || output.Len() != 0 {
		t.Fatal("database response bound ineffective")
	}
}

func TestDatabaseObserverOptionalRealPostgreSQL(t *testing.T) {
	service := os.Getenv("SEDM_DATABASE_TEST_SERVICE")
	if service == "" {
		t.Skip("set SEDM_DATABASE_TEST_SERVICE to an approved isolated verified-TLS PostgreSQL18.6 libpq service")
	}
	result, err := ObserveDatabase(context.Background(), service, "database verify")
	if err != nil {
		t.Fatal(err)
	}
	if result["serverVersionNum"] != int64(180006) || result["tlsActive"] != true || result["transactionReadOnly"] != true || result["connectionRoleRestricted"] != true {
		t.Fatal("isolated PostgreSQL verification failed", result)
	}
	if result["observationState"] != "OBSERVED" {
		t.Fatal("isolated schema/RLS qualification failed", result)
	}
}

// This opt-in integration creates its own TLS PostgreSQL server. It never uses
// an operator's existing database, publishes no ports and has no network egress.
func TestDatabaseObserverDisposableTLSPostgreSQL(t *testing.T) {
	if os.Getenv("SEDM_DATABASE_DOCKER_TEST") != "1" {
		t.Skip("set SEDM_DATABASE_DOCKER_TEST=1 after cross-compiling bin/sedm-db-linux.test")
	}
	repository := testRoot(t)
	binary := filepath.Join(repository, "tools/deployment-manager/bin/sedm-db-linux.test")
	if info, err := os.Stat(binary); err != nil || !info.Mode().IsRegular() {
		t.Fatal("cross-compiled isolated database test binary is required")
	}
	random := make([]byte, 16)
	if _, err := rand.Read(random); err != nil {
		t.Fatal(err)
	}
	identity := hex.EncodeToString(random)
	name := "sedm-observer-tls-" + identity
	password := "synthetic-" + identity
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	defer func() {
		cleanup, stop := context.WithTimeout(context.Background(), 15*time.Second)
		defer stop()
		exec.CommandContext(cleanup, "docker", "rm", "--force", name).Run()
	}()
	arguments := []string{
		"run", "--rm", "-i", "--name", name, "--network", "none",
		"--tmpfs", "/var/lib/postgresql", "--tmpfs", "/tmp:rw,nosuid,nodev,size=512m",
		"-e", "POSTGRES_PASSWORD=" + password,
		"-v", repository + ":/workspace:ro", "--entrypoint", "sh",
		"postgres:18.6@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42", "-s",
	}
	command := exec.CommandContext(ctx, "docker", arguments...)
	command.Stdin = strings.NewReader(disposableDatabaseScript)
	output, err := command.CombinedOutput()
	if err != nil {
		// Suppress provider logs and connection details even in a failing test.
		t.Fatalf("isolated TLS PostgreSQL observer test failed: %v", err)
	}
	if !strings.Contains(string(output), "--- PASS: TestDatabaseObserverOptionalRealPostgreSQL") {
		t.Fatal("isolated PostgreSQL process did not provide a passing observer assertion")
	}
	t.Log("PostgreSQL18.6, verified TLS, restricted login, FORCE RLS and read-only observation passed in an isolated disposable container")
}

const disposableDatabaseScript = `set -eu
mkdir -p /tmp/sedm-tls
openssl req -x509 -newkey rsa:2048 -nodes -keyout /tmp/sedm-tls/server.key -out /tmp/sedm-tls/server.crt -days 1 -subj /CN=localhost -addext subjectAltName=DNS:localhost,IP:127.0.0.1 >/dev/null 2>&1
chown postgres:postgres /tmp/sedm-tls/server.key /tmp/sedm-tls/server.crt
chmod 600 /tmp/sedm-tls/server.key
/usr/local/bin/docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/tmp/sedm-tls/server.crt -c ssl_key_file=/tmp/sedm-tls/server.key -c listen_addresses=127.0.0.1 >/tmp/sedm-postgres.log 2>&1 &
server=$!
trap 'kill "$server" 2>/dev/null || true; wait "$server" 2>/dev/null || true' EXIT INT TERM
ready=0
for i in $(seq 1 60); do
 if pg_isready -h 127.0.0.1 -U postgres -d postgres >/dev/null 2>&1; then ready=1; break; fi
 sleep 1
done
[ "$ready" = 1 ] || exit 1
PGPASSWORD="$POSTGRES_PASSWORD" psql -X -v ON_ERROR_STOP=1 -v fixture_password="$POSTGRES_PASSWORD" -h 127.0.0.1 -U postgres -d postgres >/dev/null <<'SQL'
CREATE ROLE sedm_observer LOGIN PASSWORD :'fixture_password' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA medicuria_sedm_test;
CREATE TABLE medicuria_sedm_test.scope_records(id integer PRIMARY KEY, cell_id uuid NOT NULL);
ALTER TABLE medicuria_sedm_test.scope_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_sedm_test.scope_records FORCE ROW LEVEL SECURITY;
CREATE POLICY scope_isolation ON medicuria_sedm_test.scope_records USING (cell_id=current_setting('app.cell_id',true)::uuid);
GRANT USAGE ON SCHEMA medicuria_sedm_test TO sedm_observer;
GRANT SELECT ON medicuria_sedm_test.scope_records TO sedm_observer;
SQL
printf '[sedm_fixture]\nhost=localhost\nport=5432\ndbname=postgres\nuser=sedm_observer\npassword=%s\nsslrootcert=/tmp/sedm-tls/server.crt\n' "$POSTGRES_PASSWORD" >/tmp/sedm-tls/pg_service.conf
chmod 600 /tmp/sedm-tls/pg_service.conf
export PGSERVICEFILE=/tmp/sedm-tls/pg_service.conf
export SEDM_DATABASE_TEST_SERVICE=sedm_fixture
/workspace/tools/deployment-manager/bin/sedm-db-linux.test '-test.run=^TestDatabaseObserverOptionalRealPostgreSQL$' '-test.v=true'
`
