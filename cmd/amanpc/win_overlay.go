//go:build windows

package main

// A message card that appears on top of whatever is running on the PC and goes
// away by itself after the seconds the parent chose (or when someone taps it).

import (
	"fmt"
	"runtime"
	"sync"
	"syscall"
	"unsafe"
)

var (
	procRegisterClassExW = user32.NewProc("RegisterClassExW")
	procCreateWindowExW  = user32.NewProc("CreateWindowExW")
	procDefWindowProcW   = user32.NewProc("DefWindowProcW")
	procDestroyWindow    = user32.NewProc("DestroyWindow")
	procUpdateWindow     = user32.NewProc("UpdateWindow")
	procGetMessageW      = user32.NewProc("GetMessageW")
	procTranslateMessage = user32.NewProc("TranslateMessage")
	procDispatchMessageW = user32.NewProc("DispatchMessageW")
	procPostQuitMessage  = user32.NewProc("PostQuitMessage")
	procSetTimer         = user32.NewProc("SetTimer")
	procBeginPaint       = user32.NewProc("BeginPaint")
	procEndPaint         = user32.NewProc("EndPaint")
	procFillRect         = user32.NewProc("FillRect")
	procDrawTextW        = user32.NewProc("DrawTextW")
	procSetBkMode        = user32.NewProc("SetBkMode")
	procSetTextColor     = user32.NewProc("SetTextColor")
	procSetWindowRgn     = user32.NewProc("SetWindowRgn")
	procCreateSolidBrush = gdi32.NewProc("CreateSolidBrush")
	procCreateFontW      = gdi32.NewProc("CreateFontW")
	procCreateRoundRgn   = gdi32.NewProc("CreateRoundRectRgn")
)

const (
	wsPopup        = 0x80000000
	wsVisible      = 0x10000000
	wsExTopmost    = 0x00000008
	wsExToolWindow = 0x00000080
	wsExNoActivate = 0x08000000

	wmPaint        = 0x000F
	wmTimer        = 0x0113
	wmLButtonUp    = 0x0202
	wmDestroy      = 0x0002
	dtCenter       = 0x0001
	dtVCenter      = 0x0004
	dtWordBreak    = 0x0010
	dtRTLReading   = 0x00020000
	dtCalcRect     = 0x0400
	transparent    = 1
	fwSemiBold     = 600
	cleartype      = 5
	defaultCharset = 1
)

type rect struct{ left, top, right, bottom int32 }

type wndClassExW struct {
	size       uint32
	style      uint32
	wndProc    uintptr
	clsExtra   int32
	wndExtra   int32
	instance   uintptr
	icon       uintptr
	cursor     uintptr
	background uintptr
	menuName   *uint16
	className  *uint16
	iconSm     uintptr
}

type msgT struct {
	hwnd     uintptr
	message  uint32
	wParam   uintptr
	lParam   uintptr
	time     uint32
	ptX      int32
	ptY      int32
	lPrivate uint32
}

type paintStruct struct {
	hdc         uintptr
	fErase      int32
	rcPaint     rect
	fRestore    int32
	fIncUpdate  int32
	rgbReserved [32]byte
}

type overlayState struct {
	text      string
	hwnd      uintptr
	dismiss   bool
	className *uint16
}

var (
	ovMu    sync.Mutex
	ov      overlayState
	ovReady bool
	ovProc  uintptr
)

func overlayClassName() *uint16 {
	p, _ := syscall.UTF16PtrFromString("AmanPcOverlay")
	return p
}

func ensureOverlayClass() error {
	ovMu.Lock()
	defer ovMu.Unlock()
	if ovReady {
		return nil
	}
	ovProc = syscall.NewCallback(overlayWndProc)
	wc := wndClassExW{
		size:      uint32(unsafe.Sizeof(wndClassExW{})),
		wndProc:   ovProc,
		className: overlayClassName(),
	}
	if r, _, err := procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc))); r == 0 {
		return fmt.Errorf("تسجيل نافذة الرسالة فشل (%v)", err)
	}
	ovReady = true
	return nil
}

func overlayWndProc(hwnd, msg, wParam, lParam uintptr) uintptr {
	switch msg {
	case wmPaint:
		var ps paintStruct
		hdc, _, _ := procBeginPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		if hdc != 0 {
			paintOverlay(hdc)
			procEndPaint.Call(hwnd, uintptr(unsafe.Pointer(&ps)))
		}
		return 0
	case wmTimer:
		procDestroyWindow.Call(hwnd)
		return 0
	case wmLButtonUp:
		ovMu.Lock()
		dismiss := ov.dismiss
		ovMu.Unlock()
		if dismiss {
			procDestroyWindow.Call(hwnd)
		}
		return 0
	case wmDestroy:
		procPostQuitMessage.Call(0)
		return 0
	}
	r, _, _ := procDefWindowProcW.Call(hwnd, msg, wParam, lParam)
	return r
}

func paintOverlay(hdc uintptr) {
	ovMu.Lock()
	text := ov.text
	hwnd := ov.hwnd
	ovMu.Unlock()

	var rc rect
	user32.NewProc("GetClientRect").Call(hwnd, uintptr(unsafe.Pointer(&rc)))

	bg, _, _ := procCreateSolidBrush.Call(0x00211A14) // #141A21
	if bg != 0 {
		procFillRect.Call(hdc, uintptr(unsafe.Pointer(&rc)), bg)
		procDeleteObject.Call(bg)
	}
	// accent bar on the right edge (RTL card)
	bar := rect{left: rc.right - 6, top: 0, right: rc.right, bottom: rc.bottom}
	acc, _, _ := procCreateSolidBrush.Call(0x0090C890) // #90C890
	if acc != 0 {
		procFillRect.Call(hdc, uintptr(unsafe.Pointer(&bar)), acc)
		procDeleteObject.Call(acc)
	}

	fontName, _ := syscall.UTF16PtrFromString("Segoe UI")
	font, _, _ := procCreateFontW.Call(uintptr(0xFFFFFFE2), // -30
		0, 0, 0, fwSemiBold, 0, 0, 0, defaultCharset, 0, 0, cleartype, 0,
		uintptr(unsafe.Pointer(fontName)))
	if font != 0 {
		old, _, _ := procSelectObject.Call(hdc, font)
		procSetBkMode.Call(hdc, transparent)
		procSetTextColor.Call(hdc, 0x00F5F2EE) // #EEF2F5
		box := rect{left: 26, top: 22, right: rc.right - 32, bottom: rc.bottom - 22}
		u := syscall.StringToUTF16(text)
		procDrawTextW.Call(hdc, uintptr(unsafe.Pointer(&u[0])), uintptr(len(u)-1),
			uintptr(unsafe.Pointer(&box)),
			dtCenter|dtVCenter|dtWordBreak|dtRTLReading)
		procSelectObject.Call(hdc, old)
		procDeleteObject.Call(font)
	}
}

func measureOverlay(text string, width int32) int32 {
	hdc, _, _ := procGetDC.Call(0)
	if hdc == 0 {
		return 200
	}
	defer procReleaseDC.Call(0, hdc)
	fontName, _ := syscall.UTF16PtrFromString("Segoe UI")
	font, _, _ := procCreateFontW.Call(uintptr(0xFFFFFFE2), 0, 0, 0, fwSemiBold,
		0, 0, 0, defaultCharset, 0, 0, cleartype, 0, uintptr(unsafe.Pointer(fontName)))
	old, _, _ := procSelectObject.Call(hdc, font)
	defer func() {
		procSelectObject.Call(hdc, old)
		procDeleteObject.Call(font)
	}()
	box := rect{left: 0, top: 0, right: width - 58, bottom: 0}
	u := syscall.StringToUTF16(text)
	procDrawTextW.Call(hdc, uintptr(unsafe.Pointer(&u[0])), uintptr(len(u)-1),
		uintptr(unsafe.Pointer(&box)), dtWordBreak|dtCalcRect|dtRTLReading)
	h := box.bottom - box.top + 56
	if h < 130 {
		h = 130
	}
	if h > 460 {
		h = 460
	}
	return h
}

// showOverlay puts a card on the PC screen. seconds <= 0 means it stays until
// dismissed. dismiss controls whether a tap closes it early.
func showOverlay(text string, seconds int, dismiss bool) error {
	text = text
	if len([]rune(text)) == 0 {
		return fmt.Errorf("الرسالة فاضية")
	}
	if err := ensureOverlayClass(); err != nil {
		return err
	}

	sw, _ := screenSize()
	w := int32(760)
	if int32(sw)-120 < w {
		w = int32(sw) - 120
	}
	if w < 260 {
		w = 260
	}
	h := measureOverlay(text, w)
	x := (int32(sw) - w) / 2
	y := int32(70)

	ovMu.Lock()
	if ov.hwnd != 0 {
		procDestroyWindow.Call(ov.hwnd)
		ov.hwnd = 0
	}
	ov.text = text
	ov.dismiss = dismiss
	ovMu.Unlock()

	title, _ := syscall.UTF16PtrFromString("أمان")
	hwnd, _, err := procCreateWindowExW.Call(
		wsExTopmost|wsExToolWindow|wsExNoActivate,
		uintptr(unsafe.Pointer(overlayClassName())),
		uintptr(unsafe.Pointer(title)),
		wsPopup|wsVisible,
		uintptr(x), uintptr(y), uintptr(w), uintptr(h),
		0, 0, 0, 0)
	if hwnd == 0 {
		return fmt.Errorf("مقدرتش أظهر الرسالة (%v)", err)
	}
	rgn, _, _ := procCreateRoundRgn.Call(0, 0, uintptr(w)+1, uintptr(h)+1, 22, 22)
	if rgn != 0 {
		procSetWindowRgn.Call(hwnd, rgn, 1)
	}
	ovMu.Lock()
	ov.hwnd = hwnd
	ovMu.Unlock()

	procShowWindow.Call(hwnd, 4) // SW_SHOWNOACTIVATE
	procUpdateWindow.Call(hwnd)
	if seconds > 0 {
		procSetTimer.Call(hwnd, 1, uintptr(seconds*1000), 0)
	}

	// One window per thread: run this window's message loop on its own locked
	// thread and return as soon as the window is gone.
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		var m msgT
		for {
			r, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
			if int32(r) <= 0 {
				return
			}
			procTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
			procDispatchMessageW.Call(uintptr(unsafe.Pointer(&m)))
		}
	}()
	return nil
}
