// Command amanrelay is the small server that makes the PC reachable from
// anywhere without opening a port on the router: the PC dials out to it and the
// phone talks to it, and it forwards each request over that one connection.
//
//	go build -o amanrelay ./cmd/amanrelay
//	./amanrelay -listen :9443 -key <same key as the PC>
package main

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"flag"
	"io"
	"log"
	"net"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/yasergmover-sudo/aman-pc/internal/tunnel"
)

type tunReq struct {
	ID     string              `json:"id"`
	Method string              `json:"method"`
	Path   string              `json:"path"`
	Header map[string][]string `json:"header"`
	Body   []byte              `json:"body,omitempty"`
}

type tunHead struct {
	ID     string              `json:"id"`
	Status int                 `json:"status"`
	Header map[string][]string `json:"header"`
	Err    string              `json:"err,omitempty"`
}

type tunChunk struct {
	ID   string `json:"id"`
	Data []byte `json:"data,omitempty"`
}

type waiter struct {
	head chan tunHead
	body chan []byte
	end  chan struct{}
	once sync.Once
}

type device struct {
	id          string
	name        string
	conn        net.Conn
	wmu         sync.Mutex
	pmu         sync.Mutex
	pending     map[string]*waiter
	connectedAt time.Time
	lastSeen    time.Time
}

func (d *device) send(typ byte, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	d.wmu.Lock()
	defer d.wmu.Unlock()
	return tunnel.WriteFrame(d.conn, typ, b)
}

type relay struct {
	key   string
	mu    sync.RWMutex
	devs  map[string]*device
	start time.Time
}

func main() {
	listen := flag.String("listen", ":9443", "address to listen on")
	key := flag.String("key", "", "shared key (same one the PC uses)")
	flag.Parse()
	if *key == "" {
		log.Fatal("amanrelay: -key مطلوب (نفس مفتاح الكمبيوتر)")
	}
	r := &relay{key: normalize(*key), devs: map[string]*device{}, start: time.Now()}
	log.Printf("amanrelay شغال على %s", *listen)
	if err := http.ListenAndServe(*listen, r.routes()); err != nil {
		log.Fatal(err)
	}
}

func normalize(s string) string {
	var b strings.Builder
	for _, c := range strings.ToUpper(s) {
		if (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') {
			b.WriteRune(c)
		}
	}
	return b.String()
}

func (r *relay) authed(req *http.Request) bool {
	got := normalize(req.URL.Query().Get("k"))
	if got == "" {
		got = normalize(req.Header.Get("X-Aman-Key"))
	}
	if len(got) != len(r.key) || got == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(got), []byte(r.key)) == 1
}

func (r *relay) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/tunnel", r.handleTunnel)
	mux.HandleFunc("/", r.handleRoot)
	return mux
}

func (r *relay) handleRoot(w http.ResponseWriter, req *http.Request) {
	if strings.HasPrefix(req.URL.Path, "/t/") {
		r.handleProxy(w, req)
		return
	}
	if req.URL.Path != "/" {
		http.NotFound(w, req)
		return
	}
	r.mu.RLock()
	ids := make([]string, 0, len(r.devs))
	for id := range r.devs {
		ids = append(ids, id)
	}
	r.mu.RUnlock()
	sort.Strings(ids)

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	io.WriteString(w, `<!doctype html><meta charset="utf-8"><title>أمان — الكمبيوتر</title>
<style>body{background:#0f1115;color:#e8eaf0;font-family:system-ui,"Segoe UI",Tahoma;padding:28px;direction:rtl}
a{color:#8fd6b4}h1{font-size:20px}li{margin:10px 0}.m{color:#8b93a5;font-size:13px}</style>
<h1>أمان — أجهزة الكمبيوتر المتصلة</h1>`)
	if len(ids) == 0 {
		io.WriteString(w, `<p class="m">مفيش كمبيوتر متصل دلوقتي. شغّل البرنامج على الكمبيوتر وخليه مفتوح.</p>`)
		return
	}
	io.WriteString(w, "<ul>")
	for _, id := range ids {
		r.mu.RLock()
		d := r.devs[id]
		r.mu.RUnlock()
		link := "/t/" + id + "/?k=" + req.URL.Query().Get("k")
		io.WriteString(w, `<li><a href="`+link+`">`+d.name+`</a> <span class="m">(`+id+`)</span></li>`)
	}
	io.WriteString(w, "</ul>")
}

func (r *relay) handleTunnel(w http.ResponseWriter, req *http.Request) {
	if req.Method != http.MethodPost {
		http.Error(w, "POST only", 405)
		return
	}
	if !r.authed(req) {
		http.Error(w, "bad key", 401)
		return
	}
	id := strings.ToLower(strings.TrimSpace(req.Header.Get("X-Aman-Device")))
	if id == "" {
		http.Error(w, "device id required", 400)
		return
	}
	name := req.Header.Get("X-Aman-Name")
	if name == "" {
		name = id
	}
	hj, ok := w.(http.Hijacker)
	if !ok {
		http.Error(w, "no hijack", 500)
		return
	}
	conn, _, err := hj.Hijack()
	if err != nil {
		return
	}
	io.WriteString(conn, "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\n\r\n")

	d := &device{id: id, name: name, conn: conn, pending: map[string]*waiter{},
		connectedAt: time.Now(), lastSeen: time.Now()}
	r.mu.Lock()
	if old := r.devs[id]; old != nil {
		old.conn.Close()
	}
	r.devs[id] = d
	r.mu.Unlock()
	log.Printf("اتصال: %s (%s)", name, id)

	defer func() {
		conn.Close()
		r.mu.Lock()
		if r.devs[id] == d {
			delete(r.devs, id)
		}
		r.mu.Unlock()
		d.pmu.Lock()
		for _, wt := range d.pending {
			wt.close()
		}
		d.pending = map[string]*waiter{}
		d.pmu.Unlock()
		log.Printf("انقطع: %s", id)
	}()

	for {
		conn.SetReadDeadline(time.Now().Add(15 * time.Minute))
		typ, payload, err := tunnel.ReadFrame(conn)
		if err != nil {
			return
		}
		d.lastSeen = time.Now()
		switch typ {
		case tunnel.TypeRespHead:
			var h tunHead
			if json.Unmarshal(payload, &h) == nil {
				if wt := d.take(h.ID); wt != nil {
					wt.head <- h
				}
			}
		case tunnel.TypeRespBody:
			var c tunChunk
			if json.Unmarshal(payload, &c) == nil {
				if wt := d.get(c.ID); wt != nil {
					select {
					case wt.body <- c.Data:
					case <-time.After(20 * time.Second):
					}
				}
			}
		case tunnel.TypeRespEnd:
			var e struct {
				ID string `json:"id"`
			}
			if json.Unmarshal(payload, &e) == nil {
				if wt := d.take(e.ID); wt != nil {
					wt.end <- struct{}{}
				}
			}
		case tunnel.TypePong:
		}
	}
}

func (d *device) get(id string) *waiter {
	d.pmu.Lock()
	defer d.pmu.Unlock()
	return d.pending[id]
}

func (d *device) take(id string) *waiter {
	d.pmu.Lock()
	defer d.pmu.Unlock()
	return d.pending[id]
}

func (w *waiter) close() {
	w.once.Do(func() { close(w.end) })
}

func (r *relay) handleProxy(w http.ResponseWriter, req *http.Request) {
	if !r.authed(req) {
		http.Error(w, "المفتاح غلط أو ناقص", http.StatusUnauthorized)
		return
	}
	rest := strings.TrimPrefix(req.URL.Path, "/t/")
	parts := strings.SplitN(rest, "/", 2)
	devID := strings.ToLower(parts[0])
	path := "/"
	if len(parts) == 2 && parts[1] != "" {
		path += parts[1]
	}
	if req.URL.RawQuery != "" {
		path += "?" + req.URL.RawQuery
	}

	r.mu.RLock()
	d := r.devs[devID]
	r.mu.RUnlock()
	if d == nil {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusBadGateway)
		io.WriteString(w, `<meta charset="utf-8"><body style="background:#0f1115;color:#e8eaf0;font-family:system-ui,Tahoma;direction:rtl;padding:28px">
<h2>الكمبيوتر مش متصل</h2><p>اتأكد إن البرنامج شغال على الكمبيوتر والنت واصل.</p></body>`)
		return
	}

	var body []byte
	if req.Body != nil {
		body, _ = io.ReadAll(io.LimitReader(req.Body, 8<<20))
	}
	id := newID()
	wt := &waiter{head: make(chan tunHead, 1), body: make(chan []byte, 64), end: make(chan struct{})}
	d.pmu.Lock()
	d.pending[id] = wt
	d.pmu.Unlock()
	defer func() {
		d.pmu.Lock()
		delete(d.pending, id)
		d.pmu.Unlock()
	}()

	if err := d.send(tunnel.TypeRequest, tunReq{ID: id, Method: req.Method, Path: path, Header: req.Header, Body: body}); err != nil {
		http.Error(w, "الكمبيوتر مبقاش متصل", http.StatusBadGateway)
		return
	}

	var head tunHead
	select {
	case head = <-wt.head:
	case <-time.After(30 * time.Second):
		http.Error(w, "الكمبيوتر مردّش في الوقت", http.StatusGatewayTimeout)
		return
	}
	if head.Status == 0 {
		head.Status = 502
	}
	if head.Err != "" {
		http.Error(w, head.Err, http.StatusBadGateway)
		return
	}
	for k, vs := range head.Header {
		if strings.EqualFold(k, "Connection") || strings.EqualFold(k, "Transfer-Encoding") ||
			strings.EqualFold(k, "Content-Length") {
			continue
		}
		for _, v := range vs {
			w.Header().Add(k, v)
		}
	}
	w.WriteHeader(head.Status)
	flusher, _ := w.(http.Flusher)
	if flusher != nil {
		flusher.Flush()
	}
	for {
		select {
		case chunk := <-wt.body:
			if _, err := w.Write(chunk); err != nil {
				return
			}
			if flusher != nil {
				flusher.Flush()
			}
		case <-wt.end:
			// drain anything still queued
			for {
				select {
				case chunk := <-wt.body:
					w.Write(chunk)
					if flusher != nil {
						flusher.Flush()
					}
				default:
					return
				}
			}
		case <-req.Context().Done():
			return
		}
	}
}

func newID() string {
	b := make([]byte, 8)
	rand.Read(b)
	return hex.EncodeToString(b)
}
