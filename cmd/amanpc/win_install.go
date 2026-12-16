//go:build windows

package main

// One-time install for the current user: copy the program somewhere stable,
// start it with Windows, and open the local port in the firewall (that one
// step needs the admin prompt; nothing else does).

import (
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
)

const (
	runKey    = `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
	uninstKey = `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\AmanPC`
)

func installSelf(cfg *config) error {
	dir := configDir()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	self, err := os.Executable()
	if err != nil {
		return err
	}
	dest := filepath.Join(dir, "amanpc.exe")
	if !strings.EqualFold(self, dest) {
		in, err := os.Open(self)
		if err != nil {
			return err
		}
		defer in.Close()
		tmp := dest + ".new"
		out, err := os.Create(tmp)
		if err != nil {
			return err
		}
		if _, err := io.Copy(out, in); err != nil {
			out.Close()
			return err
		}
		out.Close()
		os.Remove(dest)
		if err := os.Rename(tmp, dest); err != nil {
			return err
		}
	}

	args := fmt.Sprintf(`-port %d`, cfg.Port)
	if cfg.Relay != "" {
		args += fmt.Sprintf(` -relay %q -device %s`, cfg.Relay, cfg.Device)
	}
	runValue := fmt.Sprintf(`"%s" %s`, dest, args)
	c := exec.Command("reg", "add", runKey, "/v", "AmanPC", "/t", "REG_SZ", "/d", runValue, "/f")
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if out, err := c.CombinedOutput(); err != nil {
		return fmt.Errorf("تسجيل البدء مع ويندوز فشل: %s", strings.TrimSpace(string(out)))
	}

	// Show up in Apps & Features as «أمان» with a normal uninstall entry.
	uninst := [][]string{
		{"reg", "add", uninstKey, "/v", "DisplayName", "/t", "REG_SZ", "/d", "أمان", "/f"},
		{"reg", "add", uninstKey, "/v", "DisplayVersion", "/t", "REG_SZ", "/d", version, "/f"},
		{"reg", "add", uninstKey, "/v", "Publisher", "/t", "REG_SZ", "/d", "أمان", "/f"},
		{"reg", "add", uninstKey, "/v", "InstallLocation", "/t", "REG_SZ", "/d", dir, "/f"},
		{"reg", "add", uninstKey, "/v", "DisplayIcon", "/t", "REG_SZ", "/d", dest, "/f"},
		{"reg", "add", uninstKey, "/v", "UninstallString", "/t", "REG_SZ", "/d", `"` + dest + `" -uninstall`, "/f"},
		{"reg", "add", uninstKey, "/v", "NoModify", "/t", "REG_DWORD", "/d", "1", "/f"},
		{"reg", "add", uninstKey, "/v", "NoRepair", "/t", "REG_DWORD", "/d", "1", "/f"},
	}
	for _, args := range uninst {
		c := hiddenCmd("reg", args[1:]...)
		c.Run()
	}

	// Firewall rule for the local network. This is the only step that wants
	// elevation; without it the LAN link still works after Windows asks once.
	fw := exec.Command("netsh", "advfirewall", "firewall", "add", "rule",
		"name=AmanPC", "dir=in", "action=allow",
		"program="+dest, "enable=yes", "profile=private")
	fw.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	fwOut, fwErr := fw.CombinedOutput()
	if fwErr != nil {
		return fmt.Errorf("قاعدة الفايروول محتاجة تشغيل كمسؤول مرة واحدة (%s)", firstLine(string(fwOut)))
	}
	return nil
}

func uninstallSelf() error {
	hiddenCmd("reg", "delete", uninstKey, "/f").Run()
	c := exec.Command("reg", "delete", runKey, "/v", "AmanPC", "/f")
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	c.Run()
	fw := exec.Command("netsh", "advfirewall", "firewall", "delete", "rule", "name=AmanPC")
	fw.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	fw.Run()
	return nil
}

func firstLine(s string) string {
	s = strings.TrimSpace(s)
	if i := strings.IndexAny(s, "\r\n"); i > 0 {
		return s[:i]
	}
	return s
}
