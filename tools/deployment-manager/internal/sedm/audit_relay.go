// Checks that the audit of every approved facility and source reaches the central audit store.
// It compares four files: what was approved, what runs, what is known and what was seen. A missing stream is a gap and never passes as
// fine.

package sedm

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"regexp"
	"sort"
	"strings"
)

const relayInputLimit = 16 << 20
const relayPairLimit = 65536

var relaySourceKey = regexp.MustCompile("^[a-z0-9][a-z0-9.-]{1,79}$")
var relayUUID = regexp.MustCompile("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")

type relayScope struct {
	Cell     string `json:"cell"`
	Facility string `json:"facility"`
}

type relaySource struct {
	Key string `json:"key"`
}

type relayConfig struct {
	Scopes  []relayScope  `json:"scopes"`
	Sources []relaySource `json:"sources"`
}

type relayStatus struct {
	relayScope
	Source    string `json:"sourceKey"`
	Stream    string `json:"streamId"`
	Pending   *int64 `json:"pending"`
	Awaiting  *int64 `json:"awaitingAttestation"`
	Blocked   *int64 `json:"blocked"`
	Delivered *int64 `json:"delivered"`
}

type relayPair struct {
	Scope  relayScope
	Source string
}

type RelayCoverageGap struct {
	Cell     string   `json:"cell"`
	Facility string   `json:"facility"`
	Source   string   `json:"sourceKey"`
	Reasons  []string `json:"reasons"`
}

type RelayCoverage struct {
	State         string             `json:"coverageState"`
	Expected      int                `json:"expectedStreams"`
	Observed      int                `json:"observedExpectedStreams"`
	NoDeliveries  int                `json:"observedWithNoDeliveries"`
	ExtraScopes   int                `json:"unapprovedConfiguredScopes"`
	ExtraSources  int                `json:"unapprovedConfiguredSources"`
	OutsideScopes int                `json:"outOfScopeStatusRows"`
	Retained      int                `json:"uncommissionedStatusRowsInScope"`
	Gaps          []RelayCoverageGap `json:"gaps"`
	PollFreshness string             `json:"sourcePollFreshness"`
}

// Go structs also match JSON fields case-insensitively, whereas the relay's Jackson field lookups are exact.
// Inspect the consumed objects before decoding so duplicate or differently cased selectors cannot mask an omission.
var relaySelectors = map[string]map[string]string{
	"config":  {"sources": "sources", "scopes": "scopes"},
	"sources": {"key": ""}, "scopes": {"cell": "", "facility": ""},
	"status": {"cell": "", "facility": "", "sourceKey": "", "streamId": "", "pending": "", "awaitingAttestation": "", "blocked": "", "delivered": ""},
}

// exactRelayFields refuses a field that is repeated or written with other capitals, at any depth.
func exactRelayFields(d *json.Decoder, kind string, level int) bool {
	if level > 8 {
		return false
	}
	token, err := d.Token()
	if err != nil {
		return false
	}
	switch token {
	case json.Delim('['):
		for d.More() {
			if !exactRelayFields(d, kind, level+1) {
				return false
			}
		}
	case json.Delim('{'):
		seen := map[string]bool{}
		for d.More() {
			raw, err := d.Token()
			key, ok := raw.(string)
			if err != nil || !ok {
				return false
			}
			next, recognized := relaySelectors[kind][key]
			if !recognized {
				for expected := range relaySelectors[kind] {
					if strings.EqualFold(expected, key) {
						return false
					}
				}
			}
			if recognized && seen[key] {
				return false
			}
			if recognized {
				seen[key] = true
			}
			if next != "" {
				if !exactRelayFields(d, next, level+1) {
					return false
				}
			} else {
				var ignored json.RawMessage
				if d.Decode(&ignored) != nil {
					return false
				}
			}
		}
	default:
		return true
	}
	_, err = d.Token()
	return err == nil
}

func readRelayInput(r io.Reader, value any, label string) error {
	// Running worker configurations may contain private connection details. Never echo input or parser errors.
	data, err := io.ReadAll(io.LimitReader(r, relayInputLimit+1))
	kind := "config"
	if _, isStatus := value.(*[]relayStatus); isStatus {
		kind = "status"
	}
	if err != nil || len(data) > relayInputLimit || !exactRelayFields(json.NewDecoder(bytes.NewReader(data)), kind, 0) || json.Unmarshal(data, value) != nil {
		return fmt.Errorf("%s must contain one valid JSON document of at most 16 MiB", label)
	}
	return nil
}

func (s relayScope) canonical() (relayScope, bool) {
	s.Cell = strings.ToLower(s.Cell)
	s.Facility = strings.ToLower(s.Facility)
	return s, relayUUID.MatchString(s.Cell) && relayUUID.MatchString(s.Facility)
}

func scopeSet(scopes []relayScope) (map[relayScope]bool, error) {
	out := make(map[relayScope]bool)
	for _, s := range scopes {
		scope, ok := s.canonical()
		if !ok || out[scope] {
			return nil, errors.New("invalid or duplicate audit relay scope")
		}
		out[scope] = true
	}
	return out, nil
}

func sourceSet(sources []relaySource) (map[string]bool, error) {
	out := make(map[string]bool)
	for _, source := range sources {
		if !relaySourceKey.MatchString(source.Key) || out[source.Key] {
			return nil, errors.New("invalid or duplicate audit relay source key")
		}
		out[source.Key] = true
	}
	return out, nil
}

// VerifyRelayCoverage uses the site's approved scopes and source keys as the independent expectation.
// A saved status report can establish scope and source coverage. Use the live relay status exit code to evaluate poll freshness.
func VerifyRelayCoverage(approved, active, registry, status io.Reader) (RelayCoverage, error) {
	result := RelayCoverage{State: "BLOCKED", PollFreshness: "UNVERIFIED", Gaps: []RelayCoverageGap{}}
	var expected, running, known relayConfig
	var rows []relayStatus
	for _, input := range []struct {
		r     io.Reader
		value any
		label string
	}{
		{approved, &expected, "approved configuration"}, {active, &running, "active configuration"},
		{registry, &known, "active source registry"}, {status, &rows, "relay status"},
	} {
		if err := readRelayInput(input.r, input.value, input.label); err != nil {
			return result, err
		}
	}
	scopes, err := scopeSet(expected.Scopes)
	if err != nil {
		return result, err
	}
	keys, err := sourceSet(expected.Sources)
	if err != nil {
		return result, err
	}
	if len(scopes) == 0 || len(keys) == 0 || len(scopes) > relayPairLimit/len(keys) {
		return result, errors.New("supply a nonempty approved scope and source set within 65536 streams")
	}
	activeScopes, err := scopeSet(running.Scopes)
	if err != nil {
		return result, err
	}
	activeKeys, err := sourceSet(running.Sources)
	if err != nil {
		return result, err
	}
	registryKeys, err := sourceSet(known.Sources)
	if err != nil {
		return result, err
	}
	if rows == nil {
		return result, errors.New("relay status must be a JSON array")
	}
	for scope := range activeScopes {
		if !scopes[scope] {
			result.ExtraScopes++
		}
	}
	for key := range activeKeys {
		if !keys[key] {
			result.ExtraSources++
		}
	}
	result.Expected = len(scopes) * len(keys)
	observed := make(map[relayPair]relayStatus)
	streams := make(map[string]bool)
	for _, r := range rows {
		scope, ok := r.relayScope.canonical()
		stream := strings.ToLower(r.Stream)
		pair := relayPair{scope, r.Source}
		if !ok || !relaySourceKey.MatchString(r.Source) || !relayUUID.MatchString(stream) || streams[stream] {
			return result, errors.New("invalid or duplicate relay status identity")
		}
		if _, duplicate := observed[pair]; duplicate {
			return result, errors.New("duplicate relay status scope and source")
		}
		for _, counter := range []*int64{r.Pending, r.Awaiting, r.Blocked, r.Delivered} {
			if counter == nil || *counter < 0 {
				return result, errors.New("missing or invalid relay status counter")
			}
		}
		streams[stream] = true
		observed[pair] = r
		switch {
		case !scopes[scope]:
			result.OutsideScopes++
		case !keys[r.Source]:
			result.Retained++
		default:
			result.Observed++
			if *r.Pending == 0 && *r.Awaiting == 0 && *r.Blocked == 0 && *r.Delivered == 0 {
				result.NoDeliveries++
			}
		}
	}
	for scope := range scopes {
		for key := range keys {
			var reasons []string
			if !activeScopes[scope] {
				reasons = append(reasons, "SCOPE_NOT_CONFIGURED")
			}
			if !activeKeys[key] {
				reasons = append(reasons, "SOURCE_NOT_CONFIGURED")
			}
			if !registryKeys[key] {
				reasons = append(reasons, "SOURCE_NOT_IN_REGISTRY")
			}
			row, present := observed[relayPair{scope, key}]
			if !present {
				reasons = append(reasons, "STREAM_NOT_OBSERVED")
			} else if *row.Blocked > 0 {
				reasons = append(reasons, "STREAM_BLOCKED")
			}
			if len(reasons) > 0 {
				result.Gaps = append(result.Gaps, RelayCoverageGap{scope.Cell, scope.Facility, key, reasons})
			}
		}
	}
	sort.Slice(result.Gaps, func(i, j int) bool {
		a, b := result.Gaps[i], result.Gaps[j]
		if a.Cell != b.Cell {
			return a.Cell < b.Cell
		}
		if a.Facility != b.Facility {
			return a.Facility < b.Facility
		}
		return a.Source < b.Source
	})
	if len(result.Gaps) == 0 && result.ExtraScopes == 0 && result.ExtraSources == 0 && result.OutsideScopes == 0 {
		result.State = "COVERAGE_OBSERVED"
	}
	return result, nil
}
