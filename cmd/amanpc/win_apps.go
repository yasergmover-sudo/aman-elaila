//go:build windows

package main

// Programs, clipboard and the few system actions that work from user mode.

import (
	"fmt"
	"os"
	"os/exec"
	"strings"
	"syscall"
	"unsafe"
)

type appInfo struct {
	Label  string `json:"label"`
	Target string `json:"target"`
}

var aliasApps = map[string]string{
	"notepad": "notepad.exe", "المفكرة": "notepad.exe",
	"calc": "calc.exe", "calculator": "calc.exe", "الالة الحاسبة": "calc.exe", "الآلة الحاسبة": "calc.exe",
	"explorer": "explorer.exe", "files": "explorer.exe", "الملفات": "explorer.exe",
	"cmd": "cmd.exe", "terminal": "cmd.exe",
	"taskmgr": "taskmgr.exe", "mspaint": "mspaint.exe", "paint": "mspaint.exe",
	"chrome": "chrome.exe", "edge": "msedge.exe", "msedge": "msedge.exe",
	"firefox": "firefox.exe", "word": "winword.exe", "excel": "excel.exe",
	"powerpoint": "powerpnt.exe", "vlc": "vlc.exe", "code": "code.exe",
	"whatsapp": "WhatsApp.exe", "telegram": "Telegram.exe",
	"settings": "ms-settings:", "الاعدادات": "ms-settings:", "الإعدادات": "ms-settings:",
	"youtube": "https://www.youtube.com", "يوتيوب": "https://www.youtube.com",
	"google": "https://www.google.com", "جوجل": "https://www.google.com",
}

func shellOpen(target string) error {
	verb, _ := syscall.UTF16PtrFromString("open")
	file, err := syscall.UTF16PtrFromString(target)
	if err != nil {
		return err
	}
	r, _, _ := procShellExecute.Call(0, uintptr(unsafe.Pointer(verb)),
		uintptr(unsafe.Pointer(file)), 0, 0, 1) // SW_SHOWNORMAL
	if r <= 32 {
		return fmt.Errorf("النظام مفتحش «%s» (كود %d)", target, r)
	}
	return nil
}

func openApp(target string) error {
	target = strings.TrimSpace(target)
	if target == "" {
		return fmt.Errorf("اكتب اسم البرنامج")
	}
	if mapped, ok := aliasApps[strings.ToLower(target)]; ok {
		target = mapped
	}
	if strings.Contains(target, "://") || strings.HasPrefix(target, "ms-settings:") ||
		strings.HasPrefix(target, "shell:") {
		return shellOpen(target)
	}
	if st, err := os.Stat(target); err == nil && !st.IsDir() {
		return shellOpen(target)
	}
	if err := shellOpen(target); err == nil {
		return nil
	}
	c := exec.Command("cmd", "/c", "start", "", target)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if err := c.Start(); err != nil {
		return fmt.Errorf("مقدرتش أفتح «%s»", target)
	}
	return nil
}

func windowTitles() []string {
	var titles []string
	cb := syscall.NewCallback(func(hwnd uintptr, lparam uintptr) uintptr {
		if vis, _, _ := procIsWindowVisible.Call(hwnd); vis == 0 {
			return 1
		}
		buf := make([]uint16, 512)
		n, _, _ := procGetWindowTextW.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), 512)
		if n > 0 {
			titles = append(titles, syscall.UTF16ToString(buf[:n]))
		}
		return 1
	})
	procEnumWindows.Call(cb, 0)
	return titles
}

func runningApps() []string {
	titles := windowTitles()
	seen := map[string]bool{}
	out := make([]string, 0, len(titles))
	for _, t := range titles {
		t = strings.TrimSpace(t)
		if t == "" || seen[t] {
			continue
		}
		seen[t] = true
		out = append(out, t)
		if len(out) >= 40 {
			break
		}
	}
	return out
}

func closeApp(target string) error {
	target = strings.TrimSpace(target)
	if target == "" {
		return fmt.Errorf("اكتب اسم البرنامج")
	}
	lower := strings.ToLower(target)
	closed := 0
	cb := syscall.NewCallback(func(hwnd uintptr, lparam uintptr) uintptr {
		buf := make([]uint16, 512)
		n, _, _ := procGetWindowTextW.Call(hwnd, uintptr(unsafe.Pointer(&buf[0])), 512)
		if n > 0 {
			title := strings.ToLower(syscall.UTF16ToString(buf[:n]))
			if strings.Contains(title, lower) {
				procPostMessageW.Call(hwnd, wmClose, 0, 0)
				closed++
			}
		}
		return 1
	})
	procEnumWindows.Call(cb, 0)
	if closed > 0 {
		return nil
	}
	img := target
	if !strings.HasSuffix(strings.ToLower(img), ".exe") {
		img += ".exe"
	}
	c := exec.Command("taskkill", "/IM", img, "/F")
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if out, err := c.CombinedOutput(); err != nil {
		return fmt.Errorf("مفيش برنامج مفتوح اسمه «%s» (%s)", target, strings.TrimSpace(string(out)))
	}
	return nil
}

func suggestedApps() []appInfo {
	return []appInfo{
		{"يوتيوب", "https://www.youtube.com"},
		{"جوجل", "https://www.google.com"},
		{"المتصفح (إيدج)", "msedge.exe"},
		{"كروم", "chrome.exe"},
		{"المفكرة", "notepad.exe"},
		{"الآلة الحاسبة", "calc.exe"},
		{"مستكشف الملفات", "explorer.exe"},
		{"موجه الأوامر", "cmd.exe"},
		{"الإعدادات", "ms-settings:"},
		{"مدير المهام", "taskmgr.exe"},
		{"الرسام", "mspaint.exe"},
		{"واتساب", "WhatsApp.exe"},
	}
}

func lockScreen() error {
	r, _, err := procLockWorkStation.Call()
	if r == 0 {
		return fmt.Errorf("قفل الشاشة فشل (%v)", err)
	}
	return nil
}

func monitorOff() error {
	r, _, _ := procSendMessageTimeout.Call(hwndBroadcast, wmSysCommand,
		uintptr(scMonitorPower), 2, smtoAbortIfHung, 2000, 0)
	if r == 0 {
		return fmt.Errorf("إطفاء الشاشة فشل")
	}
	return nil
}

func showDesktop() error {
	return doKey("win", []string{"win", "d"})
}

// ---------- clipboard ----------

func getClipboard() (any, error) {
	if ok, _, _ := procIsClipboardFormatAvail.Call(cfUnicodeText); ok == 0 {
		return map[string]string{"text": ""}, nil
	}
	if ok, _, _ := procOpenClipboard.Call(0); ok == 0 {
		return nil, fmt.Errorf("الحافظة مشغولة، جرّب تاني")
	}
	defer procCloseClipboard.Call()
	h, _, _ := procGetClipboardData.Call(cfUnicodeText)
	if h == 0 {
		return map[string]string{"text": ""}, nil
	}
	p, _, _ := procGlobalLock.Call(h)
	if p == 0 {
		return map[string]string{"text": ""}, nil
	}
	defer procGlobalUnlock.Call(h)
	s := utf16PtrToString(p)
	return map[string]string{"text": s}, nil
}

func utf16PtrToString(p uintptr) string {
	if p == 0 {
		return ""
	}
	var out []uint16
	for i := 0; i < 1<<20; i++ {
		c := *(*uint16)(unsafe.Pointer(p + uintptr(i*2)))
		if c == 0 {
			break
		}
		out = append(out, c)
	}
	return string(utf16Decode(out))
}

func utf16Decode(u []uint16) []rune {
	out := make([]rune, 0, len(u))
	for i := 0; i < len(u); i++ {
		c := u[i]
		if c >= 0xD800 && c < 0xDC00 && i+1 < len(u) {
			next := u[i+1]
			if next >= 0xDC00 && next < 0xE000 {
				out = append(out, rune(0x10000+(uint32(c-0xD800)<<10)+uint32(next-0xDC00)))
				i++
				continue
			}
		}
		out = append(out, rune(c))
	}
	return out
}

func setClipboard(s string) error {
	if ok, _, _ := procOpenClipboard.Call(0); ok == 0 {
		return fmt.Errorf("الحافظة مشغولة، جرّب تاني")
	}
	defer procCloseClipboard.Call()
	procEmptyClipboard.Call()

	u := append(syscall.StringToUTF16(s), 0)
	size := uintptr(len(u) * 2)
	h, _, _ := procGlobalAlloc.Call(0x0002 /* GMEM_MOVEABLE */, size)
	if h == 0 {
		return fmt.Errorf("مقدرتش أحجز ذاكرة للحافظة")
	}
	p, _, _ := procGlobalLock.Call(h)
	if p == 0 {
		procGlobalFree.Call(h)
		return fmt.Errorf("مقدرتش أكتب في الحافظة")
	}
	dst := unsafe.Slice((*uint16)(unsafe.Pointer(p)), len(u))
	copy(dst, u)
	procGlobalUnlock.Call(h)
	if r, _, _ := procSetClipboardData.Call(cfUnicodeText, h); r == 0 {
		procGlobalFree.Call(h)
		return fmt.Errorf("الحافظة رفضت النص")
	}
	return nil
}
