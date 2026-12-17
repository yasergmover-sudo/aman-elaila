// Package tunnel implements the tiny framing used between the PC agent and the
// relay. Both ends are ours, so the format is deliberately minimal:
//
//	[1 byte type][4 byte big-endian length][length bytes payload]
package tunnel

import (
	"encoding/binary"
	"errors"
	"io"
)

// Frame types.
const (
	TypeRequest  byte = 1 // relay -> agent: a proxied HTTP request
	TypeRespHead byte = 2 // agent -> relay: status + headers
	TypeRespBody byte = 3 // agent -> relay: body chunk
	TypeRespEnd  byte = 4 // agent -> relay: response finished
	TypePing     byte = 5
	TypePong     byte = 6
)

// MaxFrame caps a single frame payload (screenshots are chunked under this).
const MaxFrame = 8 << 20

// WriteFrame writes one framed payload.
func WriteFrame(w io.Writer, typ byte, payload []byte) error {
	if len(payload) > MaxFrame {
		return errors.New("tunnel: frame too large")
	}
	hdr := make([]byte, 5)
	hdr[0] = typ
	binary.BigEndian.PutUint32(hdr[1:], uint32(len(payload)))
	if _, err := w.Write(hdr); err != nil {
		return err
	}
	if len(payload) == 0 {
		return nil
	}
	_, err := w.Write(payload)
	return err
}

// ReadFrame reads one framed payload.
func ReadFrame(r io.Reader) (byte, []byte, error) {
	hdr := make([]byte, 5)
	if _, err := io.ReadFull(r, hdr); err != nil {
		return 0, nil, err
	}
	n := binary.BigEndian.Uint32(hdr[1:])
	if n > MaxFrame {
		return 0, nil, errors.New("tunnel: frame too large")
	}
	payload := make([]byte, n)
	if n > 0 {
		if _, err := io.ReadFull(r, payload); err != nil {
			return 0, nil, err
		}
	}
	return hdr[0], payload, nil
}
