//go:build windows

package main

// Screen capture through GDI. Everything here is user-mode Win32: no drivers,
// no admin rights to run.

import (
	"bytes"
	"fmt"
	"image"
	"image/jpeg"
	"syscall"
	"unsafe"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	gdi32    = syscall.NewLazyDLL("gdi32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")

	procGetDC                  = user32.NewProc("GetDC")
	procReleaseDC              = user32.NewProc("ReleaseDC")
	procGetSystemMetrics       = user32.NewProc("GetSystemMetrics")
	procSendInput              = user32.NewProc("SendInput")
	procLockWorkStation        = user32.NewProc("LockWorkStation")
	procOpenClipboard          = user32.NewProc("OpenClipboard")
	procCloseClipboard         = user32.NewProc("CloseClipboard")
	procEmptyClipboard         = user32.NewProc("EmptyClipboard")
	procGetClipboardData       = user32.NewProc("GetClipboardData")
	procSetClipboardData       = user32.NewProc("SetClipboardData")
	procIsClipboardFormatAvail = user32.NewProc("IsClipboardFormatAvailable")
	procSendMessageTimeout     = user32.NewProc("SendMessageTimeoutW")
	procEnumWindows            = user32.NewProc("EnumWindows")
	procGetWindowTextW         = user32.NewProc("GetWindowTextW")
	procIsWindowVisible        = user32.NewProc("IsWindowVisible")
	procPostMessageW           = user32.NewProc("PostMessageW")
	procSetForegroundWindow    = user32.NewProc("SetForegroundWindow")
	procShowWindow             = user32.NewProc("ShowWindow")

	procCreateCompatibleDC     = gdi32.NewProc("CreateCompatibleDC")
	procCreateCompatibleBitmap = gdi32.NewProc("CreateCompatibleBitmap")
	procSelectObject           = gdi32.NewProc("SelectObject")
	procDeleteObject           = gdi32.NewProc("DeleteObject")
	procDeleteDC               = gdi32.NewProc("DeleteDC")
	procBitBlt                 = gdi32.NewProc("BitBlt")
	procStretchBlt             = gdi32.NewProc("StretchBlt")
	procSetStretchBltMode      = gdi32.NewProc("SetStretchBltMode")
	procGetDIBits              = gdi32.NewProc("GetDIBits")

	procGlobalAlloc  = kernel32.NewProc("GlobalAlloc")
	procGlobalLock   = kernel32.NewProc("GlobalLock")
	procGlobalUnlock = kernel32.NewProc("GlobalUnlock")
	procGlobalFree   = kernel32.NewProc("GlobalFree")
	procShellExecute = shell32.NewProc("ShellExecuteW")
)

const (
	smXVirtualScreen  = 76
	smYVirtualScreen  = 77
	smCXVirtualScreen = 78
	smCYVirtualScreen = 79

	srcCopy         = 0x00CC0020
	colorOnColor    = 3
	cfUnicodeText   = 13
	wmSysCommand    = 0x0112
	scMonitorPower  = 0xF170
	hwndBroadcast   = 0xFFFF
	smtoAbortIfHung = 0x0002
	wmClose         = 0x0010
)

type bitmapInfoHeader struct {
	biSize          uint32
	biWidth         int32
	biHeight        int32
	biPlanes        uint16
	biBitCount      uint16
	biCompression   uint32
	biSizeImage     uint32
	biXPelsPerMeter int32
	biYPelsPerMeter int32
	biClrUsed       uint32
	biClrImportant  uint32
}

func sysMetric(idx uintptr) int {
	r, _, _ := procGetSystemMetrics.Call(idx)
	return int(int32(r))
}

func virtualScreen() (x, y, w, h int) {
	x = sysMetric(smXVirtualScreen)
	y = sysMetric(smYVirtualScreen)
	w = sysMetric(smCXVirtualScreen)
	h = sysMetric(smCYVirtualScreen)
	if w <= 0 || h <= 0 {
		w, h = 1280, 720
	}
	return
}

func screenSize() (int, int) {
	_, _, w, h := virtualScreen()
	return w, h
}

func captureScreen(maxW, quality int) ([]byte, error) {
	vx, vy, vw, vh := virtualScreen()
	tw, th := vw, vh
	if maxW > 0 && tw > maxW {
		tw = maxW
		th = vh * tw / vw
	}
	if tw < 16 || th < 16 {
		return nil, fmt.Errorf("أبعاد الشاشة غريبة")
	}

	hdcScreen, _, _ := procGetDC.Call(0)
	if hdcScreen == 0 {
		return nil, fmt.Errorf("مش قادر أوصل للشاشة")
	}
	defer procReleaseDC.Call(0, hdcScreen)

	hdcMem, _, _ := procCreateCompatibleDC.Call(hdcScreen)
	if hdcMem == 0 {
		return nil, fmt.Errorf("مش قادر أعمل ذاكرة للصورة")
	}
	defer procDeleteDC.Call(hdcMem)

	hbm, _, _ := procCreateCompatibleBitmap.Call(hdcScreen, uintptr(tw), uintptr(th))
	if hbm == 0 {
		return nil, fmt.Errorf("مش قادر أعمل صورة")
	}
	defer procDeleteObject.Call(hbm)

	old, _, _ := procSelectObject.Call(hdcMem, hbm)
	procSetStretchBltMode.Call(hdcMem, colorOnColor)
	r, _, _ := procStretchBlt.Call(hdcMem, 0, 0, uintptr(tw), uintptr(th),
		hdcScreen, uintptr(vx), uintptr(vy), uintptr(vw), uintptr(vh), srcCopy)
	if r == 0 {
		// fall back to a 1:1 blit of the top-left area
		procBitBlt.Call(hdcMem, 0, 0, uintptr(tw), uintptr(th), hdcScreen, 0, 0, srcCopy)
	}

	bi := bitmapInfoHeader{
		biSize:        uint32(unsafe.Sizeof(bitmapInfoHeader{})),
		biWidth:       int32(tw),
		biHeight:      -int32(th), // top-down rows
		biPlanes:      1,
		biBitCount:    32,
		biCompression: 0,
	}
	buf := make([]byte, tw*th*4)
	lines, _, _ := procGetDIBits.Call(hdcMem, hbm, 0, uintptr(th),
		uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&bi)), 0)
	procSelectObject.Call(hdcMem, old)
	if lines == 0 {
		return nil, fmt.Errorf("قراءة الصورة فشلت")
	}

	img := image.NewRGBA(image.Rect(0, 0, tw, th))
	for i := 0; i < len(buf); i += 4 {
		img.Pix[i+0] = buf[i+2]
		img.Pix[i+1] = buf[i+1]
		img.Pix[i+2] = buf[i+0]
		img.Pix[i+3] = 255
	}
	var out bytes.Buffer
	if err := jpeg.Encode(&out, img, &jpeg.Options{Quality: quality}); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}
