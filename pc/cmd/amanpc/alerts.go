package main

// Alerts the parent cares about on this PC: a Windows account was created or a
// password was set. Nothing here captures typing; it reads what Windows itself
// records in its own security log.

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
)

type alertStore struct {
	mu      sync.Mutex
	items   []accountEvent
	seen    map[string]bool
	path    string
	admin   bool
	lastErr string
	max     int
}

func openAlerts() *alertStore {
	a := &alertStore{path: filepath.Join(configDir(), "alerts.jsonl"), seen: map[string]bool{}, max: 400}
	if b, err := os.ReadFile(a.path); err == nil {
		for _, line := range splitLines(b) {
			var e accountEvent
			if json.Unmarshal(line, &e) == nil {
				a.items = append(a.items, e)
				a.seen[e.At+"|"+e.Kind] = true
			}
		}
		if len(a.items) > a.max {
			a.items = a.items[len(a.items)-a.max:]
		}
	}
	return a
}

func (a *alertStore) watch(every time.Duration) {
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		a.sweep()
		<-t.C
	}
}

func (a *alertStore) sweep() {
	evs, err := accountEvents()
	a.mu.Lock()
	a.admin = isElevated()
	if err != nil {
		a.lastErr = err.Error()
		a.mu.Unlock()
		return
	}
	a.lastErr = ""
	fresh := make([]accountEvent, 0, len(evs))
	for _, e := range evs {
		k := e.At + "|" + e.Kind
		if a.seen[k] {
			continue
		}
		a.seen[k] = true
		fresh = append(fresh, e)
	}
	a.items = append(a.items, fresh...)
	if len(a.items) > a.max {
		a.items = a.items[len(a.items)-a.max:]
	}
	path := a.path
	a.mu.Unlock()

	if len(fresh) == 0 {
		return
	}
	if f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		for _, e := range fresh {
			b, _ := json.Marshal(e)
			f.Write(append(b, '\n'))
		}
		f.Close()
	}
}

func (a *alertStore) reset() {
	a.mu.Lock()
	a.items = nil
	a.seen = map[string]bool{}
	a.mu.Unlock()
}

func (a *alertStore) list(n int) ([]accountEvent, bool, string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if n <= 0 || n > len(a.items) {
		n = len(a.items)
	}
	out := make([]accountEvent, 0, n)
	for i := len(a.items) - 1; i >= 0 && len(out) < n; i-- {
		out = append(out, a.items[i])
	}
	return out, a.admin, a.lastErr
}
