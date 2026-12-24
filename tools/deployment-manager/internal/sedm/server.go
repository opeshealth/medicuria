// The local web server behind the installation wizard. It answers only on this machine and only to its own page.
// Changing the host also needs a start option of the administrator, and the wizard is locked once the hospital is commissioned.

package sedm

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type Server struct {
	Root             string
	UIDirectory      string
	Store            *Store
	Actor            string
	AllowHostChanges bool
	DatabaseService  string
	BootstrapToken   string
	Origin           string
	Runner           Runner
	mu               sync.Mutex
	bootstrapExpiry  time.Time
	bootstrapUsed    bool
	attempts         int
	session          string
	csrf             string
	sessionExpiry    time.Time
	cancel           map[string]context.CancelFunc
}

// Handler starts the ten minutes in which the one-time token can be used.
func (s *Server) Handler() http.Handler {
	s.bootstrapExpiry = time.Now().Add(10 * time.Minute)
	s.cancel = map[string]context.CancelFunc{}
	return http.HandlerFunc(s.handle)
}

func respond(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(value)
}

func failure(w http.ResponseWriter, status int, message string) {
	respond(w, status, map[string]string{"error": message})
}

// handle checks machine, address, origin, session, commissioning lock and CSRF in this order, and only then the route.
func (s *Server) handle(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-Frame-Options", "DENY")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil || net.ParseIP(host) == nil || !net.ParseIP(host).IsLoopback() {
		failure(w, 403, "loopback administrative access required")
		return
	}
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	}
	if scheme+"://"+r.Host != s.Origin {
		failure(w, 403, "untrusted administrative host")
		return
	}
	if origin := r.Header.Get("Origin"); origin != "" && origin != s.Origin {
		failure(w, 403, "cross-origin administrative request refused")
		return
	}
	if !strings.HasPrefix(r.URL.Path, "/api/") {
		s.static(w, r)
		return
	}
	if r.URL.Path == "/api/session" && r.Method == http.MethodPost {
		s.login(w, r)
		return
	}
	s.mu.Lock()
	cookie, cookieErr := r.Cookie("sedm_session")
	authorized := cookieErr == nil && s.session != "" && time.Now().Before(s.sessionExpiry) && constantEqual(cookie.Value, s.session)
	csrf := s.csrf
	s.mu.Unlock()
	if !authorized {
		failure(w, 401, "administrative session required")
		return
	}
	if r.Method != http.MethodGet {
		if _, err := os.Stat(filepath.Join(s.Store.Directory, "commissioned")); err == nil {
			failure(w, 403, "installation wizard is locked after commissioning")
			return
		}
	}
	if r.Method != http.MethodGet && !constantEqual(r.Header.Get("X-CSRF-Token"), csrf) {
		failure(w, 403, "CSRF verification failed")
		return
	}
	switch {
	case r.Method == http.MethodGet && r.URL.Path == "/api/draft":
		draft, err := s.Store.ReadDraft()
		if err != nil {
			failure(w, 500, "draft unavailable")
			return
		}
		respond(w, 200, draft)
	case r.Method == http.MethodPut && r.URL.Path == "/api/draft":
		var request Draft
		if err := readJSON(w, r, &request); err != nil {
			failure(w, 400, "invalid draft request")
			return
		}
		draft, err := s.Store.SaveDraft(request.Version, request.Configuration)
		if errors.Is(err, ErrDraftConflict) {
			failure(w, 409, err.Error())
			return
		}
		if err != nil {
			failure(w, 422, err.Error())
			return
		}
		respond(w, 200, draft)
	case r.Method == http.MethodGet && r.URL.Path == "/api/status":
		operations, err := s.Store.List()
		if err != nil {
			failure(w, 500, "operation state integrity check failed")
			return
		}
		_, err = os.Stat(filepath.Join(s.Store.Directory, "commissioned"))
		respond(w, 200, map[string]any{"version": Version, "commissioned": err == nil, "csrfToken": csrf, "operations": operations, "acceptance": Acceptance(), "allowHostChanges": s.AllowHostChanges})
	case r.Method == http.MethodGet && r.URL.Path == "/api/operations":
		operations, err := s.Store.List()
		if err != nil {
			failure(w, 500, "operation state unavailable")
			return
		}
		respond(w, 200, operations)
	case r.Method == http.MethodGet && r.URL.Path == "/api/discovery":
		respond(w, 200, Discover())
	case r.Method == http.MethodGet && r.URL.Path == "/api/database":
		view := r.URL.Query().Get("view")
		if view == "" {
			view = "status"
		}
		if view != "status" && view != "verify" && view != "replication" {
			failure(w, 400, "unknown read-only database view")
			return
		}
		observation, err := ObserveDatabase(r.Context(), s.DatabaseService, "database "+view)
		if err != nil {
			failure(w, 503, err.Error())
			return
		}
		respond(w, 200, observation)
	case r.Method == http.MethodGet && r.URL.Path == "/api/cluster":
		op, err := s.Store.Load(r.URL.Query().Get("operationId"))
		if err != nil {
			failure(w, 404, "saved operation required for scoped cluster observation")
			return
		}
		observation, err := ObserveCluster(r.Context(), op.Config)
		if err != nil {
			failure(w, 503, err.Error())
			return
		}
		respond(w, 200, observation)
	case r.Method == http.MethodGet && r.URL.Path == "/api/inventory":
		inventory, err := RepositoryInventory(r.Context(), s.Root)
		if err != nil {
			failure(w, 503, err.Error())
			return
		}
		respond(w, 200, inventory)
	case r.Method == http.MethodPost && (r.URL.Path == "/api/plan" || r.URL.Path == "/api/preflight"):
		data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1024*1024))
		if err != nil {
			failure(w, 413, "configuration exceeds size limit")
			return
		}
		config, err := Decode(data, filepath.Join(s.Root, "tools/deployment-manager/schemas/medicuria-deployment-schema.json"))
		if err != nil {
			failure(w, 422, err.Error())
			return
		}
		if r.URL.Path == "/api/preflight" {
			respond(w, 200, map[string]any{"checks": Preflight(s.Root, config), "acceptance": Acceptance()})
			return
		}
		if err = ValidateProfile(s.Root, config); err != nil {
			failure(w, 422, err.Error())
			return
		}
		op, err := s.Store.Plan(config, "install", s.Actor)
		if err != nil {
			failure(w, 409, err.Error())
			return
		}
		respond(w, 201, op)
	case r.Method == http.MethodPost && (r.URL.Path == "/api/execute" || r.URL.Path == "/api/cancel"):
		var request struct {
			OperationID string `json:"operationId"`
			Approval    string `json:"approval,omitempty"`
		}
		if err := readJSON(w, r, &request); err != nil {
			failure(w, 400, "invalid operation request")
			return
		}
		op, err := s.Store.Load(request.OperationID)
		if err != nil {
			failure(w, 404, "operation unavailable")
			return
		}
		if r.URL.Path == "/api/cancel" {
			s.mu.Lock()
			cancel := s.cancel[op.ID]
			s.mu.Unlock()
			if cancel == nil {
				failure(w, 409, "operation has no active local execution")
				return
			}
			cancel()
			respond(w, 202, map[string]string{"status": "cancellation requested", "operationId": op.ID})
			return
		}
		if !s.AllowHostChanges {
			failure(w, 403, "host changes require explicit administrator startup authorization")
			return
		}
		s.mu.Lock()
		if s.cancel[op.ID] != nil {
			s.mu.Unlock()
			failure(w, 409, "operation already executing")
			return
		}
		ctx, cancel := context.WithCancel(context.Background())
		s.cancel[op.ID] = cancel
		s.mu.Unlock()
		go func() {
			defer cancel()
			s.Store.Execute(ctx, op.ID, s.Actor, s.Root, true, s.Runner)
			s.mu.Lock()
			delete(s.cancel, op.ID)
			s.mu.Unlock()
		}()
		respond(w, 202, op)
	default:
		failure(w, 404, "unknown SEDM API route")
	}
}

func readJSON(w http.ResponseWriter, r *http.Request, value any) error {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024*1024))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(value); err != nil {
		return err
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		return errors.New("one JSON document required")
	}
	return nil
}

// constantEqual compares two secrets without telling through its time how much of them is equal.
func constantEqual(a, b string) bool {
	ah := sha256.Sum256([]byte(a))
	bh := sha256.Sum256([]byte(b))
	return subtle.ConstantTimeCompare(ah[:], bh[:]) == 1
}

// login exchanges the one-time token for a session of 15 minutes. The token works once, for five attempts at most.
func (s *Server) login(w http.ResponseWriter, r *http.Request) {
	var request struct {
		Token string `json:"token"`
	}
	if err := readJSON(w, r, &request); err != nil {
		failure(w, 400, "invalid bootstrap request")
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := os.Stat(filepath.Join(s.Store.Directory, "commissioned")); err == nil {
		failure(w, 403, "installation bootstrap is locked after commissioning")
		return
	}
	s.attempts++
	if s.attempts > 5 || s.bootstrapUsed || time.Now().After(s.bootstrapExpiry) || !constantEqual(request.Token, s.BootstrapToken) {
		failure(w, 401, "bootstrap authentication failed or expired")
		return
	}
	s.bootstrapUsed = true
	s.BootstrapToken = ""
	s.session = identifier() + identifier()
	s.csrf = identifier() + identifier()
	s.sessionExpiry = time.Now().Add(15 * time.Minute)
	http.SetCookie(w, &http.Cookie{Name: "sedm_session", Value: s.session, Path: "/api/", HttpOnly: true, Secure: r.TLS != nil, SameSite: http.SameSiteStrictMode, MaxAge: 900})
	respond(w, 200, map[string]any{"csrfToken": s.csrf, "expiresAt": s.sessionExpiry})
}

// static serves the files of the wizard. Hidden files, other types and paths outside the folder answer 404.
func (s *Server) static(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		failure(w, 405, "method not allowed")
		return
	}
	path := r.URL.Path
	if path == "/" {
		path = "/index.html"
	}
	for _, part := range strings.Split(path, "/") {
		if strings.HasPrefix(part, ".") {
			failure(w, 404, "asset unavailable")
			return
		}
	}
	resolved, err := Within(s.UIDirectory, strings.TrimPrefix(path, "/"))
	if err != nil {
		failure(w, 404, "management UI asset unavailable")
		return
	}
	ext := strings.ToLower(filepath.Ext(resolved))
	allowed := map[string]bool{".html": true, ".js": true, ".css": true, ".svg": true, ".woff2": true, ".png": true}
	if !allowed[ext] {
		failure(w, 404, "asset unavailable")
		return
	}
	http.ServeFile(w, r, resolved)
}

// Acceptance states that this tool never authorizes production or a clinical release, whatever the operations say.
func Acceptance() map[string]any {
	return map[string]any{"productionAuthorized": false, "clinicalRelease": "DENIED", "blockers": []string{"independent institutional acceptance", "production identity and KMS verification", "real restricted-role PostgreSQL and cluster deployment evidence", "backup restore and HA rehearsal", "offline installation and upgrade rehearsal"}}
}
