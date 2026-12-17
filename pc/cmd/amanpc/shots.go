package main

// Optional screenshot trail: a picture every N minutes, kept inside the
// retention window. Off by default; the parent turns it on from the phone.

import (
	"os"
	"path/filepath"
	"time"
)

func shotsDir() string { return filepath.Join(configDir(), "shots") }

func runShots(cfg *config) {
	if cfg.Shots <= 0 {
		return
	}
	os.MkdirAll(shotsDir(), 0o700)
	t := time.NewTicker(time.Duration(cfg.Shots) * time.Minute)
	defer t.Stop()
	for range t.C {
		jpg, err := captureScreen(1280, 65)
		if err != nil {
			continue
		}
		name := time.Now().Format("2006-01-02_15-04-05") + ".jpg"
		os.WriteFile(filepath.Join(shotsDir(), name), jpg, 0o600)
	}
}
