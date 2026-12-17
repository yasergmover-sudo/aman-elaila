package main

import (
	"crypto/subtle"
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed web
var webFS embed.FS

type server struct {
	cfg     *config
	audit   *auditLog
	usage   *usageLog
	alerts  *alertStore
	fam     *family
	started time.Time
	streams chan struct{}
	mu      sync.Mutex
}

func newServer(cfg *config, audit *auditLog) *server {
	return &server{
		cfg:     cfg,
		audit:   audit,
		usage:   openUsage(),
		alerts:  openAlerts(),
		started: time.Now(),
		streams: make(chan struct{}, 2),
	}
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/", s.handleIndex)
	mux.HandleFunc("/fonts/", s.handleFont)
	mux.HandleFunc("/api/state", s.guard(s.handleState))
	mux.HandleFunc("/api/frame", s.guard(s.handleFrame))
	mux.HandleFunc("/api/stream", s.guard(s.handleStream))
	mux.HandleFunc("/api/cmd", s.guard(s.handleCmd))
	mux.HandleFunc("/api/log", s.guard(s.handleLog))
	mux.HandleFunc("/api/apps", s.guard(s.handleApps))
	mux.HandleFunc("/api/usage", s.guard(s.handleUsage))
	mux.HandleFunc("/api/alerts", s.guard(s.handleAlerts))
	mux.HandleFunc("/api/accounts", s.guard(s.handleAccounts))
	mux.HandleFunc("/api/shots", s.guard(s.handleShots))
	mux.HandleFunc("/api/shot", s.guard(s.handleShot))
	mux.HandleFunc("/api/settings", s.guard(s.handleSettings))
	mux.HandleFunc("/api/family", s.guard(s.handleFamily))
	return mux
}

// guard enforces the access key. The page itself is public: it holds no data,
// and it is what asks the person for the key once.
func (s *server) guard(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !s.authorized(r) {
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			w.WriteHeader(http.StatusUnauthorized)
			io.WriteString(w, `{"ok":false,"error":"المفتاح غلط أو ناقص"}`)
			return
		}
		h(w, r)
	}
}

func (s *server) authorized(r *http.Request) bool {
	got := r.URL.Query().Get("k")
	if got == "" {
		got = r.Header.Get("X-Aman-Key")
	}
	if got == "" {
		if c, err := r.Cookie("aman_k"); err == nil {
			got = c.Value
		}
	}
	want := normalizeKey(s.cfg.Key)
	have := normalizeKey(got)
	if len(have) != len(want) || have == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(have), []byte(want)) == 1
}

func (s *server) handleIndex(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" && r.URL.Path != "/index.html" {
		http.NotFound(w, r)
		return
	}
	b, err := webFS.ReadFile("web/index.html")
	if err != nil {
		http.Error(w, "missing page", 500)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Write(b)
}

func (s *server) handleFont(w http.ResponseWriter, r *http.Request) {
	name := strings.TrimPrefix(r.URL.Path, "/fonts/")
	if name == "" || strings.ContainsAny(name, "/\\") || !strings.HasSuffix(name, ".ttf") {
		http.NotFound(w, r)
		return
	}
	b, err := webFS.ReadFile("web/fonts/" + name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "font/ttf")
	w.Header().Set("Cache-Control", "public, max-age=604800")
	w.Write(b)
}

func (s *server) handleState(w http.ResponseWriter, r *http.Request) {
	sw, sh := screenSize()
	writeJSON(w, map[string]any{
		"ok":      true,
		"name":    s.cfg.Name,
		"version": version,
		"os":      runtime.GOOS + "/" + runtime.GOARCH,
		"screen":  map[string]int{"w": sw, "h": sh},
		"uptime":  int(time.Since(s.started).Seconds()),
		"relay":   s.cfg.Relay != "",
		"keyHint": s.cfg.Key[:5] + "…",
	})
}

func (s *server) handleFrame(w http.ResponseWriter, r *http.Request) {
	q := intParam(r, "q", 72, 30, 95)
	maxW := intParam(r, "w", 1400, 320, 3840)
	jpg, err := captureScreen(maxW, q)
	if err != nil {
		writeJSON(w, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Length", strconv.Itoa(len(jpg)))
	w.Write(jpg)
}

func (s *server) handleStream(w http.ResponseWriter, r *http.Request) {
	select {
	case s.streams <- struct{}{}:
		defer func() { <-s.streams }()
	default:
		http.Error(w, "too many streams", 429)
		return
	}
	q := intParam(r, "q", 60, 30, 95)
	maxW := intParam(r, "w", 1100, 320, 3840)
	fps := intParam(r, "fps", 6, 1, 20)

	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "no streaming", 500)
		return
	}
	w.Header().Set("Content-Type", "multipart/x-mixed-replace; boundary=amanframe")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)

	tick := time.NewTicker(time.Second / time.Duration(fps))
	defer tick.Stop()
	ctx := r.Context()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			jpg, err := captureScreen(maxW, q)
			if err != nil {
				return
			}
			fmt.Fprintf(w, "--amanframe\r\nContent-Type: image/jpeg\r\nContent-Length: %d\r\n\r\n", len(jpg))
			if _, err := w.Write(jpg); err != nil {
				return
			}
			io.WriteString(w, "\r\n")
			flusher.Flush()
		}
	}
}

type cmdRequest struct {
	Action  string   `json:"action"`
	X       float64  `json:"x"`
	Y       float64  `json:"y"`
	Button  string   `json:"button"`
	Count   int      `json:"count"`
	DX      int      `json:"dx"`
	DY      int      `json:"dy"`
	Key     string   `json:"key"`
	Keys    []string `json:"keys"`
	Text    string   `json:"text"`
	Target  string   `json:"target"`
	Op      string   `json:"op"`
	Seconds int      `json:"seconds"`
	Dismiss bool     `json:"dismiss"`
}

func (s *server) handleCmd(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "POST only", 405)
		return
	}
	var req cmdRequest
	if err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(&req); err != nil {
		writeJSON(w, map[string]any{"ok": false, "error": "طلب غير مفهوم"})
		return
	}
	from := clientIP(r)
	res, err := s.exec(&req)
	e := entry{Action: req.Action, Detail: describe(&req), From: from, OK: err == nil}
	if err != nil {
		e.Error = err.Error()
	}
	s.audit.add(e)
	if err != nil {
		writeJSON(w, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	writeJSON(w, map[string]any{"ok": true, "result": res})
}

func describe(c *cmdRequest) string {
	switch c.Action {
	case "mouse":
		return fmt.Sprintf("%s %s (%.0f%%, %.0f%%)", c.Op, c.Button, c.X*100, c.Y*100)
	case "scroll":
		return fmt.Sprintf("scroll %d/%d", c.DX, c.DY)
	case "key":
		if len(c.Keys) > 0 {
			return strings.Join(c.Keys, "+")
		}
		return c.Key
	case "text":
		if len([]rune(c.Text)) > 80 {
			return string([]rune(c.Text)[:80]) + "…"
		}
		return c.Text
	case "app":
		return c.Op + " " + c.Target
	case "sys":
		return c.Op
	case "msg":
		return fmt.Sprintf("%d ثانية: %s", c.Seconds, c.Text)
	case "clip":
		return c.Op
	case "settings":
		if c.Op == "retain" {
			return fmt.Sprintf("الاحتفاظ %d يوم", c.Count)
		}
		return fmt.Sprintf("لقطات كل %d دقيقة", c.Count)
	case "clear":
		return "مسح كل السجلات"
	case "read":
		return "قراءة نص النافذة الحالية"
	case "account":
		if c.Text != "" {
			return c.Op + " " + c.Target + " (باسورد من عندك)"
		}
		return c.Op + " " + c.Target + " (باسورد جديد)"
	}
	return c.Action
}

func (s *server) exec(c *cmdRequest) (any, error) {
	switch c.Action {
	case "mouse":
		return nil, doMouse(c.X, c.Y, c.Op, c.Button, c.Count)
	case "scroll":
		return nil, doScroll(c.DX, c.DY)
	case "key":
		return nil, doKey(c.Key, c.Keys)
	case "text":
		return nil, doText(c.Text)
	case "app":
		if c.Op == "open" {
			return nil, openApp(c.Target)
		}
		return nil, closeApp(c.Target)
	case "sys":
		switch c.Op {
		case "lock":
			return nil, lockScreen()
		case "monitoroff":
			return nil, monitorOff()
		case "desktop":
			return nil, showDesktop()
		}
		return nil, fmt.Errorf("أمر غير معروف: %s", c.Op)
	case "msg":
		secs := c.Seconds
		if secs <= 0 {
			secs = 30
		}
		return nil, showOverlay(c.Text, secs, c.Dismiss)
	case "clip":
		if c.Op == "set" {
			return nil, setClipboard(c.Text)
		}
		return getClipboard()
	case "settings":
		switch c.Op {
		case "retain":
			if c.Count < 0 {
				c.Count = 0
			}
			s.cfg.RetainDays = c.Count
			saveConfig(s.cfg)
			pruneEverything(c.Count)
			return map[string]int{"retain": c.Count}, nil
		case "shots":
			if c.Count < 0 {
				c.Count = 0
			}
			s.cfg.Shots = c.Count
			saveConfig(s.cfg)
			if c.Count > 0 {
				go runShots(s.cfg)
			}
			return map[string]int{"shots": c.Count}, nil
		}
		return nil, fmt.Errorf("أمر غير معروف: %s", c.Op)
	case "clear":
		clearAll()
		s.audit.reset()
		s.usage.reset()
		s.alerts.reset()
		return nil, nil
	case "read":
		return readWindowText()
	case "account":
		if c.Op == "setpass" {
			pass := c.Text
			if pass == "" {
				pass = genPassword()
			}
			if err := setUserPassword(c.Target, pass); err != nil {
				return nil, err
			}
			return map[string]string{"user": c.Target, "password": pass}, nil
		}
		return nil, fmt.Errorf("أمر غير معروف: %s", c.Op)
	}
	return nil, fmt.Errorf("أمر غير معروف: %s", c.Action)
}

func (s *server) handleLog(w http.ResponseWriter, r *http.Request) {
	n := intParam(r, "n", 60, 1, 500)
	writeJSON(w, map[string]any{"ok": true, "entries": s.audit.recent(n)})
}

func (s *server) handleApps(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, map[string]any{"ok": true, "running": runningApps(), "suggested": suggestedApps()})
}

func (s *server) handleUsage(w http.ResponseWriter, r *http.Request) {
	n := intParam(r, "n", 120, 1, 1000)
	writeJSON(w, map[string]any{"ok": true, "entries": s.usage.recent(n)})
}

func (s *server) handleAlerts(w http.ResponseWriter, r *http.Request) {
	n := intParam(r, "n", 40, 1, 400)
	items, admin, lastErr := s.alerts.list(n)
	writeJSON(w, map[string]any{"ok": true, "alerts": items, "admin": admin, "error": lastErr})
}

func (s *server) handleAccounts(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, map[string]any{"ok": true, "users": localUsers(), "admin": isElevated()})
}

func (s *server) handleShots(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, map[string]any{"ok": true, "shots": listShots(shotsDir(), 200), "every": s.cfg.Shots})
}

func (s *server) handleShot(w http.ResponseWriter, r *http.Request) {
	name := r.URL.Query().Get("name")
	if name == "" || strings.ContainsAny(name, "/\\") || !strings.HasSuffix(name, ".jpg") {
		http.Error(w, "اسم غلط", 400)
		return
	}
	b, err := os.ReadFile(filepath.Join(shotsDir(), name))
	if err != nil {
		http.Error(w, "مش موجودة", 404)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", "no-store")
	w.Write(b)
}

func (s *server) handleFamily(w http.ResponseWriter, r *http.Request) {
	if s.fam == nil {
		writeJSON(w, map[string]any{"ok": false, "error": "مفيش عيلة"})
		return
	}
	if r.Method == http.MethodPost {
		var body struct {
			Op   string `json:"op"`
			Code string `json:"code"`
			Role string `json:"role"`
			Name string `json:"name"`
			Dev  string `json:"device"`
			Type string `json:"type"`
			Arg  string `json:"arg"`
		}
		json.NewDecoder(io.LimitReader(r.Body, 1<<16)).Decode(&body)
		switch body.Op {
		case "join":
			if err := s.fam.join(body.Code, body.Role, body.Name); err != nil {
				writeJSON(w, map[string]any{"ok": false, "error": err.Error()})
				return
			}
			writeJSON(w, map[string]any{"ok": true, "family": s.fam.snapshot()})
			return
		case "send":
			if err := s.fam.sendTo(body.Dev, body.Type, body.Arg); err != nil {
				writeJSON(w, map[string]any{"ok": false, "error": err.Error()})
				return
			}
			writeJSON(w, map[string]any{"ok": true})
			return
		}
	}
	state := s.fam.snapshot()
	if !state.Joined {
		writeJSON(w, map[string]any{"ok": true, "family": state, "devices": []any{}})
		return
	}
	devs, err := s.fam.devices()
	res := map[string]any{"ok": true, "family": state, "devices": devs}
	if err != nil {
		res["error"] = err.Error()
	}
	writeJSON(w, res)
}

func (s *server) handleSettings(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, map[string]any{"ok": true, "retain": s.cfg.RetainDays, "shots": s.cfg.Shots})
}

func clientIP(r *http.Request) string {
	if h, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		return h
	}
	return r.RemoteAddr
}

func intParam(r *http.Request, name string, def, min, max int) int {
	v := r.URL.Query().Get(name)
	if v == "" {
		return def
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return def
	}
	if n < min {
		return min
	}
	if n > max {
		return max
	}
	return n
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(v)
}
