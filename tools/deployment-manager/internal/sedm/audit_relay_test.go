// Proves that a missing, blocked, extra or doubled audit stream is found. Needs only the Go tools.

package sedm

import (
	"encoding/json"
	"strings"
	"testing"
)

const (
	testCell          = "11111111-1111-4111-8111-111111111111"
	testFacility      = "22222222-2222-4222-8222-222222222222"
	testOtherFacility = "33333333-3333-4333-8333-333333333333"
	testStream        = "44444444-4444-4444-8444-444444444444"
	testOtherStream   = "55555555-5555-4555-8555-555555555555"
	testSource        = "m32.privacy"
)

func relayTestConfig(facilities, keys []string) relayConfig {
	out := relayConfig{Scopes: []relayScope{}, Sources: []relaySource{}}
	for _, f := range facilities {
		out.Scopes = append(out.Scopes, relayScope{testCell, f})
	}
	for _, k := range keys {
		out.Sources = append(out.Sources, relaySource{k})
	}
	return out
}

func quietTestStream(facility, source, id string) map[string]any {
	return map[string]any{"cell": testCell, "facility": facility, "sourceKey": source, "streamId": id,
		"pending": 0, "awaitingAttestation": 0, "blocked": 0, "delivered": 0, "oldestUndelivered": nil, "lastError": nil}
}

func checkRelayFixture(t *testing.T, approved, active, registry, status any) (RelayCoverage, error) {
	t.Helper()
	var inputs []*strings.Reader
	for _, v := range []any{approved, active, registry, status} {
		data, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		inputs = append(inputs, strings.NewReader(string(data)))
	}
	return VerifyRelayCoverage(inputs[0], inputs[1], inputs[2], inputs[3])
}

func TestRelayCoverageMatchesEveryCommissionedScope(t *testing.T) {
	approved := relayTestConfig([]string{testFacility, testOtherFacility}, []string{testSource})
	registry := relayTestConfig(nil, []string{testSource, "m29.impact"})
	status := []map[string]any{quietTestStream(testFacility, testSource, testStream), quietTestStream(testOtherFacility, testSource, testOtherStream)}
	result, err := checkRelayFixture(t, approved, approved, registry, status)
	if err != nil || result.State != "COVERAGE_OBSERVED" || result.NoDeliveries != 2 || result.Expected != 2 || result.PollFreshness != "UNVERIFIED" {
		t.Fatalf("quiet result: %+v %v", result, err)
	}
	result, err = checkRelayFixture(t, approved, approved, registry, status[:1])
	if err != nil || result.State != "BLOCKED" || len(result.Gaps) != 1 || result.Gaps[0].Facility != testOtherFacility || result.Gaps[0].Reasons[0] != "STREAM_NOT_OBSERVED" {
		t.Fatalf("missing facility: %+v %v", result, err)
	}
}

func TestRelayCoverageDetectsOmittedAndRetiredSources(t *testing.T) {
	approved := relayTestConfig([]string{testFacility}, []string{testSource})
	omitted := relayTestConfig([]string{testFacility}, nil)
	empty := []map[string]any{}
	result, err := checkRelayFixture(t, approved, omitted, approved, empty)
	if err != nil || len(result.Gaps) != 1 || strings.Join(result.Gaps[0].Reasons, ",") != "SOURCE_NOT_CONFIGURED,STREAM_NOT_OBSERVED" {
		t.Fatalf("empty worker returned %+v %v", result, err)
	}
	status := []map[string]any{quietTestStream(testFacility, testSource, testStream)}
	result, err = checkRelayFixture(t, approved, omitted, omitted, status)
	if err != nil || result.State != "BLOCKED" || strings.Join(result.Gaps[0].Reasons, ",") != "SOURCE_NOT_CONFIGURED,SOURCE_NOT_IN_REGISTRY" {
		t.Fatalf("old stream concealed lost config: %+v %v", result, err)
	}
	status = append(status, quietTestStream(testFacility, "m29.retired", testOtherStream))
	result, err = checkRelayFixture(t, approved, approved, approved, status)
	if err != nil || result.State != "COVERAGE_OBSERVED" || result.Retained != 1 || result.Observed != 1 {
		t.Fatalf("historical status: %+v %v", result, err)
	}
}

func TestRelayCoverageProtectsUnexpectedScopesAndBlockedStreams(t *testing.T) {
	approved := relayTestConfig([]string{testFacility}, []string{testSource})
	unapproved := relayTestConfig([]string{testFacility, testOtherFacility}, []string{testSource, "m29.private"})
	blocked := quietTestStream(testFacility, testSource, testStream)
	blocked["blocked"] = 1
	outside := quietTestStream(testOtherFacility, "m29.private", testOtherStream)
	result, err := checkRelayFixture(t, approved, unapproved, approved, []map[string]any{outside, blocked})
	if err != nil || result.ExtraScopes != 1 || result.ExtraSources != 1 || result.OutsideScopes != 1 || result.State != "BLOCKED" || result.Gaps[0].Reasons[0] != "STREAM_BLOCKED" {
		t.Fatalf("unexpected scope result: %+v %v", result, err)
	}
	encoded, _ := json.Marshal(result)
	if strings.Contains(string(encoded), testOtherFacility) || strings.Contains(string(encoded), "m29.private") {
		t.Fatal("unexpected site identifiers in operator report")
	}
}

func TestRelayCoverageRefusesIncompleteOrDuplicateEvidence(t *testing.T) {
	approved := relayTestConfig([]string{testFacility}, []string{testSource})
	good := quietTestStream(testFacility, testSource, testStream)
	badCounter := quietTestStream(testFacility, testSource, testStream)
	delete(badCounter, "blocked")
	wrong := quietTestStream("garbage", testSource, testStream)
	negative := quietTestStream(testFacility, testSource, testStream)
	negative["pending"] = -1
	for _, row := range []any{nil, []any{good, good}, []any{good, quietTestStream(testOtherFacility, testSource, testStream)}, []any{good, quietTestStream(testFacility, testSource, testOtherStream)}, []any{badCounter}, []any{wrong}, []any{negative}} {
		if _, err := checkRelayFixture(t, approved, approved, approved, row); err == nil {
			t.Fatal("malformed report accepted")
		}
	}
	for _, cfg := range []relayConfig{{}, relayTestConfig([]string{testFacility, testFacility}, []string{testSource}), relayTestConfig([]string{testFacility}, []string{testSource, testSource})} {
		if _, err := checkRelayFixture(t, cfg, approved, approved, []any{}); err == nil {
			t.Fatal("invalid independent expectation accepted")
		}
	}
	for _, bad := range []string{"{} private-fixture", `{"sources":[],"Sources":[{"key":"m32.privacy"}]}`, `{"sources":[{"key":"m32.privacy","key":"m29.private"}]}`, strings.Repeat(" ", relayInputLimit+1)} {
		_, err := VerifyRelayCoverage(strings.NewReader(bad), strings.NewReader("{}"), strings.NewReader("{}"), strings.NewReader("[]"))
		if err == nil || strings.Contains(err.Error(), "private-fixture") {
			t.Fatal("invalid or oversized input not safely refused")
		}
	}
}

func TestRelayCoverageRequiresExactJacksonSelectors(t *testing.T) {
	cfg, _ := json.Marshal(relayTestConfig([]string{testFacility}, []string{testSource}))
	status, _ := json.Marshal([]any{quietTestStream(testFacility, testSource, testStream)})
	for _, invalid := range []string{
		strings.Replace(string(cfg), "\"sources\":", "\"sources\":[],\"Sources\":", 1),
		strings.Replace(string(cfg), "\"key\":", "\"key\":\"m29.retired\",\"key\":", 1),
		strings.Replace(string(cfg), "\"facility\":", "\"Facility\":", 1),
	} {
		if _, err := VerifyRelayCoverage(strings.NewReader(string(cfg)), strings.NewReader(invalid), strings.NewReader(string(cfg)), strings.NewReader(string(status))); err == nil {
			t.Fatal("ambiguous active selectors must never count toward observed coverage")
		}
	}
}
