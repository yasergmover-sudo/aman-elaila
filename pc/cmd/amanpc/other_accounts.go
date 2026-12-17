//go:build !windows

package main

import "errors"

// Stand-ins so the whole program still builds and runs on Linux for testing.

type accountEvent struct {
	At   string `json:"at"`
	Kind string `json:"kind"`
	User string `json:"user"`
}

var errNeedsAdmin = errors.New("محتاج البرنامج يشتغل كمسؤول")

func isElevated() bool     { return false }
func localUsers() []string { return []string{"(تجريبي)"} }
func genPassword() string  { return "Test12345" }
func setUserPassword(u, p string) error {
	return errors.New("مش متاح على النظام ده")
}
func accountEvents() ([]accountEvent, error) {
	return []accountEvent{{At: "2026-12-16 06:00:00", Kind: "اتعمل حساب جديد — test", User: "test"}}, nil
}

func readWindowText() (any, error) {
	return map[string]any{"ok": true, "title": "(تجريبي)", "text": "نص تجريبي من النافذة الحالية", "count": 1}, nil
}
