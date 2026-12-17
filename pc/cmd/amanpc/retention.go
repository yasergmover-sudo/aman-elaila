package main

// Keeping the history tidy: a retention window the parent picks, pruning of
// anything older, and a way to wipe the whole history in one tap. Nothing is
// kept forever unless the parent asks for it.

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// pruneLog rewrites a JSONL file without lines older than cutoff. Entries whose
// time cannot be read are kept (they are recent enough to have just been
// written).
func pruneLog(path string, cutoff time.Time) (removed int) {
	b, err := os.ReadFile(path)
	if err != nil {
		return 0
	}
	lines := splitLines(b)
	keep := make([][]byte, 0, len(lines))
	for _, line := range lines {
		var probe struct {
			At string `json:"at"`
		}
		if json.Unmarshal(line, &probe) == nil && probe.At != "" {
			if t, err := parseStamp(probe.At); err == nil && t.Before(cutoff) {
				removed++
				continue
			}
		}
		keep = append(keep, line)
	}
	if removed == 0 {
		return 0
	}
	tmp := path + ".tmp"
	f, err := os.Create(tmp)
	if err != nil {
		return 0
	}
	for _, line := range keep {
		f.Write(append(line, '\n'))
	}
	f.Close()
	os.Rename(tmp, path)
	return removed
}

func parseStamp(s string) (time.Time, error) {
	for _, layout := range []string{"2006-01-02 15:04:05", "2006-01-02T15:04:05", time.RFC3339} {
		if t, err := time.ParseInLocation(layout, s, time.Local); err == nil {
			return t, nil
		}
	}
	return time.Time{}, os.ErrInvalid
}

// pruneShots deletes screenshot files older than cutoff.
func pruneShots(dir string, cutoff time.Time) int {
	ents, err := os.ReadDir(dir)
	if err != nil {
		return 0
	}
	removed := 0
	for _, e := range ents {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".jpg") {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		if info.ModTime().Before(cutoff) {
			if os.Remove(filepath.Join(dir, e.Name())) == nil {
				removed++
			}
		}
	}
	return removed
}

func retentionCutoff(days int) time.Time {
	if days <= 0 {
		return time.Time{}
	}
	return time.Now().AddDate(0, 0, -days)
}

// pruneEverything applies the retention window to every store on disk.
func pruneEverything(days int) int {
	if days <= 0 {
		return 0
	}
	cut := retentionCutoff(days)
	dir := configDir()
	n := pruneLog(filepath.Join(dir, "audit.jsonl"), cut)
	n += pruneLog(filepath.Join(dir, "usage.jsonl"), cut)
	n += pruneLog(filepath.Join(dir, "alerts.jsonl"), cut)
	n += pruneShots(filepath.Join(dir, "shots"), cut)
	return n
}

// clearAll wipes the history files and the screenshots.
func clearAll() {
	dir := configDir()
	for _, name := range []string{"audit.jsonl", "usage.jsonl", "alerts.jsonl"} {
		os.Remove(filepath.Join(dir, name))
	}
	shots := filepath.Join(dir, "shots")
	ents, _ := os.ReadDir(shots)
	for _, e := range ents {
		os.Remove(filepath.Join(shots, e.Name()))
	}
}

// listShots returns the newest screenshot names.
func listShots(dir string, n int) []string {
	ents, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	names := make([]string, 0, len(ents))
	for _, e := range ents {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".jpg") {
			names = append(names, e.Name())
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(names)))
	if len(names) > n {
		names = names[:n]
	}
	return names
}
