package main

// Outbound tunnel to the relay. The PC opens the connection, so no port has to
// be opened on the router and nothing has to be reachable from outside. Every
// request the phone makes to the relay is replayed here against the agent's own
// local server, which keeps one implementation of every command.

import (
	"bufio"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/yasergmover-sudo/aman-pc/internal/tunnel"
)

type tunReq struct {
	ID     string              `json:"id"`
	Method string              `json:"method"`
	Path   string              `json:"path"`
	Header map[string][]string `json:"header"`
	Body   []byte              `json:"body,omitempty"`
}

type tunHead struct {
	ID     string              `json:"id"`
	Status int                 `json:"status"`
	Header map[string][]string `json:"header"`
	Err    string              `json:"err,omitempty"`
}

type tunChunk struct {
	ID   string `json:"id"`
	Data []byte `json:"data,omitempty"`
}

func runTunnel(cfg *config, audit *auditLog) {
	backoff := 2 * time.Second
	for {
		err := tunnelOnce(cfg, audit)
		if err != nil {
			log.Printf("relay: %v — إعادة المحاولة بعد %s", err, backoff)
		}
		time.Sleep(backoff)
		if backoff < 30*time.Second {
			backoff *= 2
		}
	}
}

func tunnelOnce(cfg *config, audit *auditLog) error {
	u, err := url.Parse(cfg.Relay)
	if err != nil {
		return fmt.Errorf("عنوان الريلاي غلط: %v", err)
	}
	host := u.Host
	if !strings.Contains(host, ":") {
		if u.Scheme == "https" {
			host += ":443"
		} else {
			host += ":80"
		}
	}
	var conn net.Conn
	d := &net.Dialer{Timeout: 15 * time.Second, KeepAlive: 30 * time.Second}
	if u.Scheme == "https" {
		conn, err = tls.DialWithDialer(d, "tcp", host, &tls.Config{ServerName: u.Hostname()})
	} else {
		conn, err = d.Dial("tcp", host)
	}
	if err != nil {
		return fmt.Errorf("مش قادر أوصل للريلاي %s: %v", host, err)
	}
	defer conn.Close()

	path := strings.TrimRight(u.Path, "/") + "/tunnel"
	fmt.Fprintf(conn, "POST %s HTTP/1.1\r\nHost: %s\r\nX-Aman-Key: %s\r\nX-Aman-Device: %s\r\nX-Aman-Name: %s\r\nConnection: keep-alive\r\n\r\n",
		path, u.Host, cfg.Key, cfg.Device, url.QueryEscape(cfg.Name))

	br := bufio.NewReaderSize(conn, 64*1024)
	resp, err := http.ReadResponse(br, nil)
	if err != nil {
		return fmt.Errorf("الريلاي ماردّش: %v", err)
	}
	if resp.StatusCode != 200 {
		return fmt.Errorf("الريلاي رفض الاتصال (%s)", resp.Status)
	}
	log.Printf("relay: متصل بـ %s باسم %s", host, cfg.Device)

	var wmu sync.Mutex
	write := func(typ byte, v any) error {
		b, err := json.Marshal(v)
		if err != nil {
			return err
		}
		wmu.Lock()
		defer wmu.Unlock()
		return tunnel.WriteFrame(conn, typ, b)
	}

	local := &http.Client{Timeout: 0}
	localBase := fmt.Sprintf("http://127.0.0.1:%d", cfg.Port)

	for {
		conn.SetReadDeadline(time.Now().Add(10 * time.Minute))
		typ, payload, err := tunnel.ReadFrame(br)
		if err != nil {
			return err
		}
		switch typ {
		case tunnel.TypePing:
			write(tunnel.TypePong, map[string]string{"t": time.Now().Format(time.RFC3339)})
		case tunnel.TypeRequest:
			var rq tunReq
			if err := json.Unmarshal(payload, &rq); err != nil {
				continue
			}
			go handleTunnelReq(local, localBase, rq, write)
		}
	}
}

func handleTunnelReq(client *http.Client, base string, rq tunReq, write func(byte, any) error) {
	req, err := http.NewRequest(rq.Method, base+rq.Path, strings.NewReader(string(rq.Body)))
	if err != nil {
		write(tunnel.TypeRespHead, tunHead{ID: rq.ID, Status: 500, Err: err.Error()})
		return
	}
	for k, vs := range rq.Header {
		for _, v := range vs {
			req.Header.Add(k, v)
		}
	}
	req.Header.Del("Connection")

	resp, err := client.Do(req)
	if err != nil {
		write(tunnel.TypeRespHead, tunHead{ID: rq.ID, Status: 502, Err: err.Error()})
		return
	}
	defer resp.Body.Close()

	write(tunnel.TypeRespHead, tunHead{ID: rq.ID, Status: resp.StatusCode, Header: resp.Header})

	buf := make([]byte, 32*1024)
	for {
		n, err := resp.Body.Read(buf)
		if n > 0 {
			chunk := make([]byte, n)
			copy(chunk, buf[:n])
			if werr := write(tunnel.TypeRespBody, tunChunk{ID: rq.ID, Data: chunk}); werr != nil {
				return
			}
		}
		if err != nil {
			break
		}
	}
	write(tunnel.TypeRespEnd, map[string]string{"id": rq.ID})
}

var _ = io.EOF
