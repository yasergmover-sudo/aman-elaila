//go:build windows

package main

// Input through SendInput: pointer, clicks, wheel, single keys, combinations
// and arbitrary unicode text (Arabic included).

import (
	"fmt"
	"strings"
	"unsafe"
)

type mouseInput struct {
	dx, dy      int32
	mouseData   uint32
	dwFlags     uint32
	time        uint32
	dwExtraInfo uintptr
}

type keybdInput struct {
	wVk         uint16
	wScan       uint16
	dwFlags     uint32
	time        uint32
	dwExtraInfo uintptr
}

type input struct {
	typ  uint32
	_    uint32
	data [32]byte
}

const (
	inputMouse    = 0
	inputKeyboard = 1

	move        = 0x0001
	leftDown    = 0x0002
	leftUp      = 0x0004
	rightDown   = 0x0008
	rightUp     = 0x0010
	middleDown  = 0x0020
	middleUp    = 0x0040
	wheelFlag   = 0x0800
	hwheelFlag  = 0x1000
	absolute    = 0x8000
	virtualDesk = 0x4000

	keyUp      = 0x0002
	keyUnicode = 0x0004
)

func sendInputs(in []input) error {
	if len(in) == 0 {
		return nil
	}
	n, _, err := procSendInput.Call(uintptr(len(in)), uintptr(unsafe.Pointer(&in[0])), unsafe.Sizeof(in[0]))
	if n == 0 {
		return fmt.Errorf("الإدخال اترفض (%v)", err)
	}
	return nil
}

func mouseEvent(flags uint32, dx, dy int32, data uint32) input {
	var in input
	in.typ = inputMouse
	mi := (*mouseInput)(unsafe.Pointer(&in.data[0]))
	mi.dx, mi.dy, mi.dwFlags, mi.mouseData = dx, dy, flags, data
	return in
}

func keyEvent(vk uint16, flags uint32) input {
	var in input
	in.typ = inputKeyboard
	ki := (*keybdInput)(unsafe.Pointer(&in.data[0]))
	ki.wVk, ki.dwFlags = vk, flags
	return in
}

func absCoords(x, y float64) (int32, int32) {
	vx, vy, vw, vh := virtualScreen()
	if x < 0 {
		x = 0
	}
	if x > 1 {
		x = 1
	}
	if y < 0 {
		y = 0
	}
	if y > 1 {
		y = 1
	}
	if vw < 2 {
		vw = 2
	}
	if vh < 2 {
		vh = 2
	}
	ax := int32((x * 65535.0))
	ay := int32((y * 65535.0))
	_ = vx
	_ = vy
	return ax, ay
}

func buttonFlags(button string, down bool) uint32 {
	switch strings.ToLower(button) {
	case "right":
		if down {
			return rightDown
		}
		return rightUp
	case "middle":
		if down {
			return middleDown
		}
		return middleUp
	default:
		if down {
			return leftDown
		}
		return leftUp
	}
}

func doMouse(x, y float64, op, button string, count int) error {
	ax, ay := absCoords(x, y)
	moveEv := mouseEvent(move|absolute|virtualDesk, ax, ay, 0)
	switch op {
	case "down":
		return sendInputs([]input{moveEv, mouseEvent(buttonFlags(button, true), ax, ay, 0)})
	case "up":
		return sendInputs([]input{moveEv, mouseEvent(buttonFlags(button, false), ax, ay, 0)})
	case "double":
		return sendInputs([]input{moveEv,
			mouseEvent(buttonFlags(button, true), ax, ay, 0),
			mouseEvent(buttonFlags(button, false), ax, ay, 0),
			mouseEvent(buttonFlags(button, true), ax, ay, 0),
			mouseEvent(buttonFlags(button, false), ax, ay, 0)})
	case "click":
		n := count
		if n <= 0 {
			n = 1
		}
		seq := []input{moveEv}
		for i := 0; i < n; i++ {
			seq = append(seq,
				mouseEvent(buttonFlags(button, true), ax, ay, 0),
				mouseEvent(buttonFlags(button, false), ax, ay, 0))
		}
		return sendInputs(seq)
	default: // move
		return sendInputs([]input{moveEv})
	}
}

func doScroll(dx, dy int) error {
	var evs []input
	if dy != 0 {
		evs = append(evs, mouseEvent(wheelFlag, 0, 0, uint32(int32(-dy*120))))
	}
	if dx != 0 {
		evs = append(evs, mouseEvent(hwheelFlag, 0, 0, uint32(int32(-dx*120))))
	}
	return sendInputs(evs)
}

var vkNames = map[string]uint16{
	"enter": 0x0D, "return": 0x0D, "tab": 0x09, "esc": 0x1B, "escape": 0x1B,
	"backspace": 0x08, "delete": 0x2E, "del": 0x2E, "space": 0x20,
	"up": 0x26, "down": 0x28, "left": 0x25, "right": 0x27,
	"home": 0x24, "end": 0x23, "pageup": 0x21, "pagedown": 0x22,
	"ctrl": 0x11, "control": 0x11, "alt": 0x12, "shift": 0x10, "win": 0x5B,
	"f1": 0x70, "f2": 0x71, "f3": 0x72, "f4": 0x73, "f5": 0x74, "f6": 0x75,
	"f7": 0x76, "f8": 0x77, "f9": 0x78, "f10": 0x79, "f11": 0x7A, "f12": 0x7B,
	"printscreen": 0x2C, "insert": 0x2D,
}

func vkOf(name string) (uint16, bool) {
	n := strings.ToLower(strings.TrimSpace(name))
	if vk, ok := vkNames[n]; ok {
		return vk, true
	}
	if len(n) == 1 {
		c := n[0]
		if c >= 'a' && c <= 'z' {
			return uint16(c - 'a' + 'A'), true
		}
		if c >= '0' && c <= '9' {
			return uint16(c), true
		}
	}
	return 0, false
}

// doKey sends one key, or a combination like ctrl+c when keys is non-empty.
func doKey(key string, keys []string) error {
	if len(keys) > 0 {
		var evs []input
		for _, k := range keys[:len(keys)-1] {
			if vk, ok := vkOf(k); ok {
				evs = append(evs, keyEvent(vk, 0))
			}
		}
		last, ok := vkOf(keys[len(keys)-1])
		if !ok {
			return fmt.Errorf("زرار غير معروف: %s", keys[len(keys)-1])
		}
		evs = append(evs, keyEvent(last, 0), keyEvent(last, keyUp))
		for i := len(keys) - 2; i >= 0; i-- {
			if vk, ok := vkOf(keys[i]); ok {
				evs = append(evs, keyEvent(vk, keyUp))
			}
		}
		return sendInputs(evs)
	}
	vk, ok := vkOf(key)
	if !ok {
		return fmt.Errorf("زرار غير معروف: %s", key)
	}
	return sendInputs([]input{keyEvent(vk, 0), keyEvent(vk, keyUp)})
}

// doText types any text through unicode key events.
func doText(s string) error {
	if s == "" {
		return nil
	}
	var evs []input
	for _, r := range s {
		if r == '\n' || r == '\r' {
			evs = append(evs, keyEvent(0x0D, 0), keyEvent(0x0D, keyUp))
			continue
		}
		if r == '\t' {
			evs = append(evs, keyEvent(0x09, 0), keyEvent(0x09, keyUp))
			continue
		}
		units := []uint16{}
		if r > 0xFFFF {
			v := r - 0x10000
			units = append(units, uint16(0xD800+(v>>10)), uint16(0xDC00+(v&0x3FF)))
		} else {
			units = append(units, uint16(r))
		}
		for _, u := range units {
			var in input
			in.typ = inputKeyboard
			ki := (*keybdInput)(unsafe.Pointer(&in.data[0]))
			ki.wScan = u
			ki.dwFlags = keyUnicode
			evs = append(evs, in)

			var up input
			up.typ = inputKeyboard
			ku := (*keybdInput)(unsafe.Pointer(&up.data[0]))
			ku.wScan = u
			ku.dwFlags = keyUnicode | keyUp
			evs = append(evs, up)
		}
	}
	for len(evs) > 0 {
		n := len(evs)
		if n > 200 {
			n = 200
		}
		if err := sendInputs(evs[:n]); err != nil {
			return err
		}
		evs = evs[n:]
	}
	return nil
}
