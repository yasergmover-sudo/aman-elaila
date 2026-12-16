//go:build windows

package main

// Windows accounts: who exists, what changed, and resetting a password. The
// change feed is the Security event log (4720 created, 4722 enabled, 4723/4724
// password set), which Windows only lets an elevated process read. There is no
// keystroke capture anywhere in this program and there never will be.

import (
	"crypto/rand"
	"errors"
	"fmt"
	"os/exec"
	"regexp"
	"strings"
	"syscall"
)

type accountEvent struct {
	At   string `json:"at"`
	Kind string `json:"kind"`
	User string `json:"user"`
}

var errNeedsAdmin = errors.New("محتاج البرنامج يشتغل كمسؤول عشان يقرأ سجل حسابات ويندوز")

func hiddenCmd(name string, args ...string) *exec.Cmd {
	c := exec.Command(name, args...)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	return c
}

func isElevated() bool {
	c := hiddenCmd("net", "session")
	return c.Run() == nil
}

func localUsers() []string {
	out, err := hiddenCmd("net", "user").Output()
	if err != nil {
		return nil
	}
	lines := strings.Split(string(out), "\n")
	start := -1
	for i, l := range lines {
		if strings.Contains(l, "---") {
			start = i + 1
			break
		}
	}
	if start < 0 {
		return nil
	}
	var users []string
	for _, l := range lines[start:] {
		if strings.TrimSpace(l) == "" {
			break
		}
		for _, f := range strings.Fields(l) {
			if f != "" {
				users = append(users, f)
			}
		}
	}
	return users
}

func genPassword() string {
	const alpha = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	b := make([]byte, 10)
	if _, err := rand.Read(b); err != nil {
		return "Aman2026!x"
	}
	out := make([]byte, 0, 10)
	for _, v := range b {
		out = append(out, alpha[int(v)%len(alpha)])
	}
	return string(out) + "7"
}

func setUserPassword(user, pass string) error {
	user = strings.TrimSpace(user)
	if user == "" {
		return fmt.Errorf("اختار الحساب")
	}
	if pass == "" {
		pass = genPassword()
	}
	out, err := hiddenCmd("net", "user", user, pass).CombinedOutput()
	if err != nil {
		msg := strings.TrimSpace(string(out))
		if msg == "" {
			msg = err.Error()
		}
		return fmt.Errorf("تغيير الباسورد فشل: %s", firstLine(msg))
	}
	return nil
}

var (
	reEventID = regexp.MustCompile(`<EventID>(\d+)</EventID>`)
	reTime    = regexp.MustCompile(`SystemTime='([^']+)'`)
	reTarget  = regexp.MustCompile(`Name='TargetUserName'>([^<]*)<`)
	reSubject = regexp.MustCompile(`Name='SubjectUserName'>([^<]*)<`)
)

var eventKinds = map[string]string{
	"4720": "اتعمل حساب جديد",
	"4722": "حساب اتفعّل",
	"4723": "محاولة تغيير باسورد",
	"4724": "باسورد اتصفّر",
}

// accountEvents reads the newest account-related events. It returns
// errNeedsAdmin when Windows refuses, which is the normal case for a program
// started without elevation.
func accountEvents() ([]accountEvent, error) {
	q := `*[System[(EventID=4720 or EventID=4722 or EventID=4723 or EventID=4724)]]`
	out, err := hiddenCmd("wevtutil", "qe", "Security", "/q:"+q, "/rd:true", "/f:xml", "/c:30").CombinedOutput()
	if err != nil {
		s := strings.ToLower(string(out))
		if strings.Contains(s, "access is denied") || strings.Contains(s, "denied") || strings.Contains(s, "rpc") {
			return nil, errNeedsAdmin
		}
		return nil, fmt.Errorf("قراءة سجل الأمان فشلت")
	}
	chunks := strings.Split(string(out), "<Event ")
	events := make([]accountEvent, 0, len(chunks))
	for _, ch := range chunks {
		idm := reEventID.FindStringSubmatch(ch)
		if idm == nil {
			continue
		}
		kind, ok := eventKinds[idm[1]]
		if !ok {
			continue
		}
		at := ""
		if tm := reTime.FindStringSubmatch(ch); tm != nil {
			at = strings.Replace(strings.Replace(tm[1], "T", " ", 1), "Z", "", 1)
		}
		user := ""
		if u := reTarget.FindStringSubmatch(ch); u != nil {
			user = u[1]
		}
		by := ""
		if s := reSubject.FindStringSubmatch(ch); s != nil {
			by = s[1]
		}
		if user == "" && by == "" {
			continue
		}
		label := kind
		if user != "" {
			label += " — " + user
		}
		if by != "" && by != user {
			label += " (بواسطة " + by + ")"
		}
		events = append(events, accountEvent{At: at, Kind: label, User: user})
	}
	return events, nil
}
