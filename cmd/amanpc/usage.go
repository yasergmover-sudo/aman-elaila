package main

// Programs that were opened, and when. This is the plain history the parent
// asked for: window titles as they appear, recorded once per new window.

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
)

type usageRec struct {
	At    string `json:"at"`
	Title string `json:"title"`
}

type usageLog struct {
	mu    sync.Mutex
	items []usageRec
	path  string
	seen  map[string]bool
	max   int
}

func openUsage() *usageLog {
	u := &usageLog{path: filepath.Join(configDir(), "usage.jsonl"), seen: map[string]bool{}, max: 2000}
	if b, err := os.ReadFile(u.path); err == nil {
		for _, line := range splitLines(b) {
			var r usageRec
			if json.Unmarshal(line, &r) == nil {
				u.items = append(u.items, r)
			}
		}
		if len(u.items) > u.max {
			u.items = u.items[len(u.items)-u.max:]
		}
	}
	return u
}

// watch records each window title the first time it shows up.
func (u *usageLog) watch(every time.Duration) {
	t := time.NewTicker(every)
	defer t.Stop()
	u.sweep()
	for range t.C {
		u.sweep()
	}
}

func (u *usageLog) sweep() {
	titles := runningApps()
	now := time.Now().Format("2006-01-02 15:04:05")
	u.mu.Lock()
	fresh := make([]usageRec, 0, len(titles))
	for _, t := range titles {
		if t == "" || u.seen[t] {
			continue
		}
		u.seen[t] = true
		fresh = append(fresh, usageRec{At: now, Title: t})
	}
	u.items = append(u.items, fresh...)
	if len(u.items) > u.max {
		u.items = u.items[len(u.items)-u.max:]
	}
	path := u.path
	u.mu.Unlock()

	if len(fresh) == 0 {
		return
	}
	if f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		for _, r := range fresh {
			b, _ := json.Marshal(r)
			f.Write(append(b, '\n'))
		}
		f.Close()
	}
}

func (u *usageLog) reset() {
	u.mu.Lock()
	u.items = nil
	u.seen = map[string]bool{}
	u.mu.Unlock()
}

func (u *usageLog) recent(n int) []usageRec {
	u.mu.Lock()
	defer u.mu.Unlock()
	if n <= 0 || n > len(u.items) {
		n = len(u.items)
	}
	out := make([]usageRec, 0, n)
	for i := len(u.items) - 1; i >= 0 && len(out) < n; i-- {
		out = append(out, u.items[i])
	}
	return out
}

// forget clears the "already seen" set so a fresh sweep records everything
// currently open (used right after start so the log begins with real windows).
func (u *usageLog) forget() {
	u.mu.Lock()
	u.seen = map[string]bool{}
	u.mu.Unlock()
}
