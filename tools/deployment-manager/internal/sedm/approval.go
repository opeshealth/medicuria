package sedm

import (
	"bytes"
	"crypto/ed25519"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

type ApprovalPayload struct {
	OperationID       string    `json:"operationId"`
	PlanDigest        string    `json:"planDigest"`
	ConfigFingerprint string    `json:"configFingerprint"`
	Approver          string    `json:"approver"`
	ExpiresAt         time.Time `json:"expiresAt"`
}

type signedApproval struct {
	ApprovalPayload
	Signature string `json:"signature"`
}

type approvalAuthority struct {
	Actor     string `json:"actor"`
	PublicKey string `json:"publicKey"`
}

func boundedApprovalFile(path string) ([]byte, error) {
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Mode()&os.ModeSymlink != 0 || info.Size() > 65536 {
		return nil, errors.New("approval record unavailable or unsafe")
	}
	if runtime.GOOS != "windows" && info.Mode().Perm()&0077 != 0 {
		return nil, errors.New("approval record must have owner-only permissions")
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, errors.New("approval record unavailable")
	}
	defer file.Close()
	opened, err := file.Stat()
	if err != nil || !os.SameFile(info, opened) {
		return nil, errors.New("approval record changed while opening")
	}
	data, err := io.ReadAll(io.LimitReader(file, 65537))
	if err != nil || len(data) > 65536 {
		return nil, errors.New("approval record exceeds size limit")
	}
	return data, nil
}

func decodeApprovalJSON(data []byte, value any) error {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(value); err != nil {
		return errors.New("approval record is invalid")
	}
	var trailing any
	if err := decoder.Decode(&trailing); err != io.EOF {
		return errors.New("approval record contains trailing content")
	}
	return nil
}

func validApprover(actor string) bool {
	return strings.TrimSpace(actor) == actor && len(actor) > 0 && len(actor) <= 180 &&
		!strings.ContainsAny(actor, "\r\n\x00")
}

// VerifyApproval checks the exact saved operation against an independently
// provisioned local approval authority. It does not establish P03 authentication.
func VerifyApproval(directory string, operation Operation, executingActor string) error {
	if len(operation.ID) != 32 || strings.ContainsAny(operation.ID, "/\\") {
		return errors.New("invalid approval operation identifier")
	}
	if _, err := hex.DecodeString(operation.ID); err != nil {
		return errors.New("invalid approval operation identifier")
	}
	authorityData, err := boundedApprovalFile(filepath.Join(directory, "approval-authority.json"))
	if err != nil {
		return err
	}
	var authority approvalAuthority
	if err = decodeApprovalJSON(authorityData, &authority); err != nil {
		return err
	}
	if !validApprover(authority.Actor) || authority.Actor == operation.Actor || authority.Actor == executingActor {
		return errors.New("approval authority must be independent of the initiating and executing actors")
	}
	block, rest := pem.Decode([]byte(authority.PublicKey))
	if block == nil || block.Type != "PUBLIC KEY" || len(bytes.TrimSpace(rest)) != 0 {
		return errors.New("approval authority requires one PKIX public key")
	}
	parsed, err := x509.ParsePKIXPublicKey(block.Bytes)
	if err != nil {
		return errors.New("approval authority key is invalid")
	}
	publicKey, ok := parsed.(ed25519.PublicKey)
	if !ok {
		return errors.New("approval authority must use Ed25519")
	}
	approvalData, err := boundedApprovalFile(filepath.Join(directory, operation.ID+".approval"))
	if err != nil {
		return err
	}
	var approval signedApproval
	if err = decodeApprovalJSON(approvalData, &approval); err != nil {
		return err
	}
	now := time.Now().UTC()
	if approval.OperationID != operation.ID || approval.PlanDigest != operation.PlanDigest ||
		approval.ConfigFingerprint != operation.Fingerprint || approval.Approver != authority.Actor ||
		!approval.ExpiresAt.After(now) || approval.ExpiresAt.After(now.Add(time.Hour)) {
		return errors.New("approval is expired, outside its permitted lifetime or does not match the saved operation")
	}
	signature, err := base64.StdEncoding.Strict().DecodeString(approval.Signature)
	if err != nil || len(signature) != ed25519.SignatureSize {
		return errors.New("approval signature is invalid")
	}
	payload, err := json.Marshal(approval.ApprovalPayload)
	if err != nil || !ed25519.Verify(publicKey, payload, signature) {
		return errors.New("approval signature verification failed")
	}
	return nil
}

// SignApproval uses an explicitly supplied release-authority key. The caller
// authenticates the approver and keeps the private key outside SEDM state.
func SignApproval(operation Operation, approver string, expiresAt time.Time, privateKeyPath, outputPath string) error {
	now := time.Now().UTC()
	if !validApprover(approver) || approver == operation.Actor || !expiresAt.After(now) || expiresAt.After(now.Add(time.Hour)) {
		return errors.New("approval signer must be independent and expiry must be within one hour")
	}
	keyData, err := boundedApprovalFile(privateKeyPath)
	if err != nil {
		return errors.New("approval signing key unavailable or unsafe")
	}
	block, rest := pem.Decode(keyData)
	if block == nil || block.Type != "PRIVATE KEY" || len(bytes.TrimSpace(rest)) != 0 {
		return errors.New("approval signing key must be one PKCS8 private key")
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return errors.New("approval signing key is invalid")
	}
	privateKey, ok := parsed.(ed25519.PrivateKey)
	if !ok {
		return errors.New("approval signing key must use Ed25519")
	}
	approval := signedApproval{ApprovalPayload: ApprovalPayload{
		OperationID: operation.ID, PlanDigest: operation.PlanDigest,
		ConfigFingerprint: operation.Fingerprint, Approver: approver, ExpiresAt: expiresAt.UTC(),
	}}
	payload, err := json.Marshal(approval.ApprovalPayload)
	if err != nil {
		return err
	}
	approval.Signature = base64.StdEncoding.EncodeToString(ed25519.Sign(privateKey, payload))
	encoded, err := json.MarshalIndent(approval, "", "  ")
	if err != nil {
		return err
	}
	file, err := os.OpenFile(outputPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return errors.New("approval output must be a new writable file")
	}
	complete := false
	defer func() {
		file.Close()
		if !complete {
			os.Remove(outputPath)
		}
	}()
	if _, err = file.Write(encoded); err != nil {
		return err
	}
	if err = file.Sync(); err != nil {
		return err
	}
	if err = file.Close(); err != nil {
		return err
	}
	complete = true
	return nil
}
