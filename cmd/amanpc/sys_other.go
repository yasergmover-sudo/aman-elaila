//go:build !windows

package main

// A stand-in for the Windows implementation so the server, the protocol, the
// tunnel and the control page can be built and exercised on Linux. It draws a
// test pattern instead of the desktop and records input instead of sending it.

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"math"
	"os"
	"os/exec"
	"sync"
	"time"
)

var (
	fakeMu   sync.Mutex
	fakeX    = 0.5
	fakeY    = 0.5
	fakeLast string
)

func screenSize() (int, int) { return 1600, 900 }

func captureScreen(maxW, quality int) ([]byte, error) {
	w, h := 1600, 900
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.RGBA{uint8(18 + y/12), uint8(20 + x/40), uint8(28 + y/20), 255})
		}
	}
	// grid
	for x := 0; x < w; x += 80 {
		for y := 0; y < h; y++ {
			img.Set(x, y, color.RGBA{60, 66, 80, 255})
		}
	}
	for y := 0; y < h; y += 80 {
		for x := 0; x < w; x++ {
			img.Set(x, y, color.RGBA{60, 66, 80, 255})
		}
	}
	// a moving block so a live stream is visibly live
	t := time.Now()
	cx := int(float64(w) * (0.5 + 0.35*math.Sin(float64(t.UnixMilli())/900)))
	cy := int(float64(h) * (0.5 + 0.30*math.Cos(float64(t.UnixMilli())/700)))
	for y := cy - 40; y < cy+40; y++ {
		for x := cx - 40; x < cx+40; x++ {
			if x >= 0 && y >= 0 && x < w && y < h {
				img.Set(x, y, color.RGBA{90, 200, 160, 255})
			}
		}
	}
	// last pointer position
	fakeMu.Lock()
	px, py := int(fakeX*float64(w)), int(fakeY*float64(h))
	last := fakeLast
	fakeMu.Unlock()
	for y := py - 14; y < py+14; y++ {
		for x := px - 14; x < px+14; x++ {
			if x >= 0 && y >= 0 && x < w && y < h {
				img.Set(x, y, color.RGBA{255, 120, 90, 255})
			}
		}
	}
	_ = last

	out := img
	if maxW > 0 && w > maxW {
		nw := maxW
		nh := h * nw / w
		small := image.NewRGBA(image.Rect(0, 0, nw, nh))
		for y := 0; y < nh; y++ {
			for x := 0; x < nw; x++ {
				small.Set(x, y, img.At(x*w/nw, y*h/nh))
			}
		}
		out = small
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, out, &jpeg.Options{Quality: quality}); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

func doMouse(x, y float64, op, button string, count int) error {
	fakeMu.Lock()
	fakeX, fakeY, fakeLast = x, y, op+" "+button
	fakeMu.Unlock()
	return nil
}

func doScroll(dx, dy int) error {
	fakeMu.Lock()
	fakeLast = fmt.Sprintf("scroll %d/%d", dx, dy)
	fakeMu.Unlock()
	return nil
}

func doKey(key string, keys []string) error {
	fakeMu.Lock()
	fakeLast = key + fmt.Sprint(keys)
	fakeMu.Unlock()
	return nil
}

func doText(s string) error {
	fakeMu.Lock()
	fakeLast = "text: " + s
	fakeMu.Unlock()
	return nil
}

func openApp(target string) error {
	if target == "" {
		return fmt.Errorf("مفيش اسم برنامج")
	}
	return exec.Command("sh", "-c", "true").Run()
}

func closeApp(target string) error {
	if target == "" {
		return fmt.Errorf("مفيش اسم برنامج")
	}
	return nil
}

func lockScreen() error  { return nil }
func monitorOff() error  { return nil }
func showDesktop() error { return nil }

func showOverlay(text string, seconds int, dismiss bool) error {
	fakeMu.Lock()
	fakeLast = "overlay: " + text
	fakeMu.Unlock()
	return nil
}

func getClipboard() (any, error)  { return map[string]string{"text": ""}, nil }
func setClipboard(s string) error { return nil }
func runningApps() []string       { return []string{"(تجريبي)"} }
func suggestedApps() []appInfo    { return defaultSuggested() }
func installSelf(c *config) error { return nil }
func uninstallSelf() error        { return nil }

type appInfo struct {
	Label  string `json:"label"`
	Target string `json:"target"`
}

func defaultSuggested() []appInfo {
	return []appInfo{
		{"المتصفح", "https://www.google.com"},
		{"الآلة الحاسبة", "calc.exe"},
		{"المفكرة", "notepad.exe"},
		{"مستكشف الملفات", "explorer.exe"},
		{"موجه الأوامر", "cmd.exe"},
	}
}

var _ = os.Getenv
