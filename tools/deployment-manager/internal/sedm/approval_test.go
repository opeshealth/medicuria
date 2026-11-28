package sedm

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func approvalFixture(t *testing.T) (string, Operation, string) {
	t.Helper()
	directory := t.TempDir()
	op := Operation{
		ID: strings.Repeat("a", 32), Actor: "local-os:initiator",
		PlanDigest: strings.Repeat("b", 64), Fingerprint: strings.Repeat("c", 64),
	}
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	publicDER, err := x509.MarshalPKIXPublicKey(public)
	if err != nil {
		t.Fatal(err)
	}
	privateDER, err := x509.MarshalPKCS8PrivateKey(private)
	if err != nil {
		t.Fatal(err)
	}
	authority := approvalAuthority{Actor: "release-approver:independent", PublicKey: string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: publicDER}))}
	data, _ := json.Marshal(authority)
	if err = os.WriteFile(filepath.Join(directory, "approval-authority.json"), data, 0600); err != nil {
		t.Fatal(err)
	}
	keyPath := filepath.Join(t.TempDir(), "approver.pem")
	if err = os.WriteFile(keyPath, pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: privateDER}), 0600); err != nil {
		t.Fatal(err)
	}
	return directory, op, keyPath
}

func TestApprovalBindsExactOperationAndIndependentActor(t *testing.T) {
	directory, operation, keyPath := approvalFixture(t)
	path := filepath.Join(directory, operation.ID+".approval")
	if err := SignApproval(operation, "release-approver:independent", time.Now().Add(30*time.Minute), keyPath, path); err != nil {
		t.Fatal(err)
	}
	if err := VerifyApproval(directory, operation, "local-os:executor"); err != nil {
		t.Fatal(err)
	}
	for _, change := range []func(*Operation){
		func(op *Operation) { op.PlanDigest = strings.Repeat("d", 64) },
		func(op *Operation) { op.Fingerprint = strings.Repeat("e", 64) },
		func(op *Operation) { op.ID = strings.Repeat("f", 32) },
		func(op *Operation) { op.Actor = "release-approver:independent" },
	} {
		mutated := operation
		change(&mutated)
		if VerifyApproval(directory, mutated, "local-os:executor") == nil {
			t.Fatal("approval accepted a changed plan, configuration, identifier or initiating actor")
		}
	}
	if VerifyApproval(directory, operation, "release-approver:independent") == nil {
		t.Fatal("executing actor was allowed to approve its own action")
	}
}

func TestApprovalRejectsMissingExpiredAndExcessLifetime(t *testing.T) {
	directory, operation, keyPath := approvalFixture(t)
	if VerifyApproval(directory, operation, "executor") == nil {
		t.Fatal("missing approval accepted")
	}
	for _, expiry := range []time.Time{time.Now().Add(-time.Minute), time.Now().Add(2 * time.Hour)} {
		if SignApproval(operation, "release-approver:independent", expiry, keyPath, filepath.Join(directory, operation.ID+".approval")) == nil {
			t.Fatal("invalid approval lifetime signed")
		}
	}
	if SignApproval(operation, operation.Actor, time.Now().Add(time.Minute), keyPath, filepath.Join(directory, operation.ID+".approval")) == nil {
		t.Fatal("self approval signed")
	}
}

func TestApprovalRejectsTamperedSignatureAndAuthority(t *testing.T) {
	directory, operation, keyPath := approvalFixture(t)
	path := filepath.Join(directory, operation.ID+".approval")
	if err := SignApproval(operation, "release-approver:independent", time.Now().Add(30*time.Minute), keyPath, path); err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(path)
	var approval signedApproval
	json.Unmarshal(data, &approval)
	approval.ConfigFingerprint = strings.Repeat("f", 64)
	data, _ = json.Marshal(approval)
	os.WriteFile(path, data, 0600)
	if VerifyApproval(directory, operation, "executor") == nil {
		t.Fatal("modified signed payload accepted")
	}
	approval.ConfigFingerprint = operation.Fingerprint
	approval.Signature = strings.Repeat("A", 88)
	data, _ = json.Marshal(approval)
	os.WriteFile(path, data, 0600)
	if VerifyApproval(directory, operation, "executor") == nil {
		t.Fatal("forged signature accepted")
	}
}

func TestApprovalRefusesClobberAndUnsafeRecords(t *testing.T) {
	directory, operation, keyPath := approvalFixture(t)
	path := filepath.Join(directory, operation.ID+".approval")
	if err := os.WriteFile(path, []byte("retain existing record"), 0600); err != nil {
		t.Fatal(err)
	}
	if SignApproval(operation, "release-approver:independent", time.Now().Add(30*time.Minute), keyPath, path) == nil {
		t.Fatal("existing approval overwritten")
	}
	if err := os.WriteFile(path, []byte(strings.Repeat("x", 65537)), 0600); err != nil {
		t.Fatal(err)
	}
	if VerifyApproval(directory, operation, "executor") == nil {
		t.Fatal("oversized approval accepted")
	}
	if _, err := boundedApprovalFile(directory); err == nil {
		t.Fatal("directory accepted as an approval record")
	}
}
