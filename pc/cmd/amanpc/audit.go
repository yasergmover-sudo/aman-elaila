package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// entry is one line of the audit log: everything the parent asked the PC to do.
type entry struct {
	At     string `json:"at"`
	Action string `json:"action"`
	Detail string `json:"detail"`
	From   string `json:"from"`
	OK     bool   `json:"ok"`
	Error  string `json:"error,omitempty"`
}

type auditLog struct {
	mu    sync.Mutex
	items []entry
	path  string
	max   int
}

func openAudit() *auditLog {
	a := &auditLog{max: 500, path: filepath.Join(configDir(), "audit.jsonl")}
	if b, err := os.ReadFile(a.path); err == nil {
		for _, line := range splitLines(b) {
			var e entry
			if json.Unmarshal(line, &e) == nil {
				a.items = append(a.items, e)
			}
		}
		if len(a.items) > a.max {
			a.items = a.items[len(a.items)-a.max:]
		}
	}
	return a
}

func splitLines(b []byte) [][]byte {
	var out [][]byte
	start := 0
	for i, c := range b {
		if c == '\n' {
			if i > start {
				out = append(out, b[start:i])
			}
			start = i + 1
		}
	}
	if start < len(b) {
		out = append(out, b[start:])
	}
	return out
}

func (a *auditLog) add(e entry) {
	if e.At == "" {
		e.At = time.Now().Format("2006-01-02 15:04:05")
	}
	a.mu.Lock()
	a.items = append(a.items, e)
	if len(a.items) > a.max {
		a.items = a.items[len(a.items)-a.max:]
	}
	path := a.path
	a.mu.Unlock()

	if f, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		b, _ := json.Marshal(e)
		f.Write(append(b, '\n'))
		f.Close()
	}
}

func (a *auditLog) reset() {
	a.mu.Lock()
	a.items = nil
	a.mu.Unlock()
}

// recent returns the newest n entries, newest first.
func (a *auditLog) recent(n int) []entry {
	a.mu.Lock()
	defer a.mu.Unlock()
	if n <= 0 || n > len(a.items) {
		n = len(a.items)
	}
	out := make([]entry, 0, n)
	for i := len(a.items) - 1; i >= 0 && len(out) < n; i-- {
		out = append(out, a.items[i])
	}
	return out
}
