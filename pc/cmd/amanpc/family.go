package main

// The family side: the same Firestore project the phone app uses, so a computer
// is just another device in the family. A device's role decides what it does:
// a parent device sends commands, a child device obeys the ones addressed to it.

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	fbKey   = "AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM"
	fbProj  = "aman-elaila"
	fbDocs  = "https://firestore.googleapis.com/v1/projects/" + fbProj + "/databases/(default)/documents/"
	fbSign  = "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=" + fbKey
	fbToken = "https://securetoken.googleapis.com/v1/token?key=" + fbKey
)

type familyState struct {
	Family   string `json:"family"`
	Role     string `json:"role"`
	Name     string `json:"name"`
	UID      string `json:"uid"`
	DeviceID string `json:"device_id"`
	Joined   bool   `json:"joined"`
	Approved bool   `json:"approved"`
	Pending  bool   `json:"pending"`
	LastErr  string `json:"last_err,omitempty"`
	SeenAt   string `json:"seen_at,omitempty"`
}

type family struct {
	cfg      *config
	state    familyState
	token    string
	refresh  string
	expiry   time.Time
	http     *http.Client
	exec     func(*cmdRequest) error
	audit    *auditLog
	lockSeen int64
	pingSeen int64
	wipeSeen int64
	wipe     func()
	approved bool
}

func newFamily(cfg *config, audit *auditLog, exec func(*cmdRequest) error) *family {
	f := &family{
		cfg:   cfg,
		audit: audit,
		exec:  exec,
		http:  &http.Client{Timeout: 20 * time.Second},
	}
	f.state = familyState{
		Family:   cfg.Family,
		Role:     cfg.Role,
		Name:     cfg.DeviceName,
		UID:      cfg.UID,
		DeviceID: cfg.DeviceID,
		Joined:   cfg.Family != "" && cfg.UID != "",
	}
	if cfg.FbToken != "" {
		f.token = cfg.FbToken
		f.refresh = cfg.FbRefresh
		f.expiry = time.Unix(cfg.FbExpiry, 0)
	}
	return f
}

func (f *family) snapshot() familyState {
	f.state.Family = f.cfg.Family
	f.state.Role = f.cfg.Role
	f.state.UID = f.cfg.UID
	f.state.DeviceID = f.cfg.DeviceID
	f.state.Name = f.cfg.DeviceName
	f.state.Joined = f.cfg.Family != "" && f.cfg.UID != ""
	f.state.Approved = f.approved
	f.state.Pending = f.state.Joined && !f.approved
	return f.state
}

// ---- typed Firestore values ----

func fsStr(v string) map[string]any { return map[string]any{"stringValue": v} }
func fsInt(v int64) map[string]any  { return map[string]any{"integerValue": fmt.Sprintf("%d", v)} }
func fsBool(v bool) map[string]any  { return map[string]any{"booleanValue": v} }

func (f *family) call(method, u, body string) (map[string]any, error) {
	var rdr io.Reader
	if body != "" {
		rdr = strings.NewReader(body)
	}
	req, err := http.NewRequest(method, u, rdr)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if f.token != "" {
		req.Header.Set("Authorization", "Bearer "+f.token)
	}
	resp, err := f.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	var out map[string]any
	json.Unmarshal(b, &out)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		msg := ""
		if e, ok := out["error"].(map[string]any); ok {
			msg, _ = e["message"].(string)
		}
		if msg == "" {
			msg = strings.TrimSpace(string(b))
			if len(msg) > 200 {
				msg = msg[:200]
			}
		}
		return out, fmt.Errorf("%s (%d)", msg, resp.StatusCode)
	}
	return out, nil
}

// signIn gets an anonymous identity for this install, once.
func (f *family) signIn() error {
	if f.token != "" && time.Now().Before(f.expiry.Add(-2*time.Minute)) {
		return nil
	}
	if f.refresh != "" {
		form := url.Values{}
		form.Set("grant_type", "refresh_token")
		form.Set("refresh_token", f.refresh)
		resp, err := f.http.PostForm(fbToken, form)
		if err == nil {
			var out map[string]any
			json.NewDecoder(resp.Body).Decode(&out)
			resp.Body.Close()
			if tok, ok := out["id_token"].(string); ok && tok != "" {
				f.token = tok
				if rt, ok := out["refresh_token"].(string); ok {
					f.refresh = rt
				}
				if secs, ok := out["expires_in"].(string); ok {
					var n int
					fmt.Sscanf(secs, "%d", &n)
					f.expiry = time.Now().Add(time.Duration(n) * time.Second)
				}
				f.saveTokens()
				return nil
			}
		}
	}
	out, err := f.call("POST", fbSign, `{"returnSecureToken":true}`)
	if err != nil {
		return fmt.Errorf("تسجيل الدخول لفايربيز فشل: %v", err)
	}
	tok, _ := out["idToken"].(string)
	rt, _ := out["refreshToken"].(string)
	uid, _ := out["localId"].(string)
	if tok == "" || uid == "" {
		return fmt.Errorf("فايربيز مردّش بيانات دخول")
	}
	f.token, f.refresh, f.expiry = tok, rt, time.Now().Add(55*time.Minute)
	f.cfg.UID = uid
	if f.cfg.DeviceID == "" {
		f.cfg.DeviceID = randomID(16)
	}
	f.saveTokens()
	return nil
}

func (f *family) saveTokens() {
	f.cfg.FbToken = f.token
	f.cfg.FbRefresh = f.refresh
	f.cfg.FbExpiry = f.expiry.Unix()
	saveConfig(f.cfg)
}

// join adds this computer to the family with the code the parent gave.
func (f *family) join(code, role, name string) error {
	code = strings.ToUpper(strings.TrimSpace(code))
	code = strings.TrimPrefix(code, "F")
	if len(code) < 4 {
		return fmt.Errorf("كود العيلة قصير")
	}
	if role != "parent" && role != "child" {
		return fmt.Errorf("الدور لازم يكون parent أو child")
	}
	if err := f.signIn(); err != nil {
		return err
	}
	fam := "f" + code
	fields := map[string]any{
		"role":     fsStr(role),
		"name":     fsStr(name),
		"code":     fsStr(code),
		"approved": fsBool(false),
	}
	body := map[string]any{"fields": fields}
	raw, _ := json.Marshal(body)
	u := fbDocs + "families/" + fam + "/members/" + f.cfg.UID
	if _, err := f.call("PATCH", u, string(raw)); err != nil {
		return fmt.Errorf("الانضمام للعيلة فشل: %v", err)
	}

	f.cfg.Family = fam
	f.cfg.Role = role
	f.cfg.DeviceName = name
	if f.cfg.DeviceID == "" {
		f.cfg.DeviceID = randomID(16)
	}
	saveConfig(f.cfg)

	// A new member stays blocked until a parent approves it, so the device
	// document may be refused for a while. That is expected, not an error.
	if err := f.heartbeat(); err != nil {
		f.state.Pending = true
		f.state.LastErr = ""
		return nil
	}
	f.approved = true
	f.state.Approved = true
	f.logAlert("audit", "الكمبيوتر «"+name+"» انضم للعيلة ك"+arabicRole(role))
	return nil
}

func arabicRole(r string) string {
	if r == "parent" {
		return "ولي أمر"
	}
	return "طفل"
}

// heartbeat keeps this device visible to the family.
func (f *family) heartbeat() error {
	if f.cfg.Family == "" || f.cfg.DeviceID == "" {
		return nil
	}
	fields := map[string]any{
		"deviceName": fsStr(f.cfg.DeviceName),
		"kind":       fsStr("computer"),
		"role":       fsStr(f.cfg.Role),
		"model":      fsStr(hostModel()),
		"memberUid":  fsStr(f.cfg.UID),
		"online":     fsBool(true),
		"ts":         fsInt(time.Now().UnixMilli()),
	}
	raw, _ := json.Marshal(map[string]any{"fields": fields})
	keys := []string{"deviceName", "kind", "role", "model", "memberUid", "online", "ts"}
	u := fbDocs + "families/" + f.cfg.Family + "/devices/" + f.cfg.DeviceID
	for _, k := range keys {
		u += "&updateMask.fieldPaths=" + k
	}
	u = strings.Replace(u, "/devices/"+f.cfg.DeviceID+"&", "/devices/"+f.cfg.DeviceID+"?", 1)
	_, err := f.call("PATCH", u, string(raw))
	return err
}

func (f *family) logAlert(kind, text string) {
	if f.cfg.Family == "" {
		return
	}
	if err := f.signIn(); err != nil {
		return
	}
	fields := map[string]any{
		"kind": fsStr(kind),
		"text": fsStr(text),
		"from": fsStr(f.cfg.UID),
		"ts":   fsInt(time.Now().UnixMilli()),
	}
	raw, _ := json.Marshal(map[string]any{"fields": fields})
	u := fbDocs + "families/" + f.cfg.Family + "/alerts"
	f.call("POST", u, string(raw))
}

func fsVal(v any) any {
	m, ok := v.(map[string]any)
	if !ok {
		return nil
	}
	for _, k := range []string{"stringValue", "integerValue", "booleanValue", "doubleValue"} {
		if x, ok := m[k]; ok {
			return x
		}
	}
	return nil
}

// checkApproved reads this member's own row: a parent flips approved to true.
func (f *family) checkApproved() bool {
	if f.cfg.Family == "" || f.cfg.UID == "" {
		return false
	}
	out, err := f.call("GET", fbDocs+"families/"+f.cfg.Family+"/members/"+f.cfg.UID, "")
	if err != nil {
		return false
	}
	fields, _ := out["fields"].(map[string]any)
	v, _ := fsVal(fields["approved"]).(bool)
	return v
}

func (f *family) getSettings() map[string]any {
	if f.cfg.Family == "" || f.cfg.UID == "" {
		return nil
	}
	out, err := f.call("GET", fbDocs+"families/"+f.cfg.Family+"/settings/"+f.cfg.UID, "")
	if err != nil {
		f.state.LastErr = err.Error()
		return nil
	}
	fields, _ := out["fields"].(map[string]any)
	res := map[string]any{}
	for k, v := range fields {
		res[k] = fsVal(v)
	}
	return res
}

func fsNum(v any) int64 {
	switch x := v.(type) {
	case string:
		var n int64
		fmt.Sscanf(x, "%d", &n)
		return n
	case float64:
		return int64(x)
	}
	return 0
}

func fsText(v any) string {
	s, _ := v.(string)
	return s
}

// obey runs the loop a child device lives by: watch settings, act on new
// commands, and record what happened in the family log.
func (f *family) obey(stop chan struct{}) {
	var lastCmd, lastMsg int64
	tick := time.NewTicker(8 * time.Second)
	defer tick.Stop()
	beat := time.NewTicker(60 * time.Second)
	defer beat.Stop()
	for {
		select {
		case <-stop:
			return
		case <-beat.C:
			if !f.approved && f.checkApproved() {
				f.approved = true
				f.state.Pending = false
			}
			if err := f.heartbeat(); err != nil {
				f.state.LastErr = err.Error()
			} else {
				f.state.LastErr = ""
				f.state.SeenAt = time.Now().Format("15:04:05")
			}
		case <-tick.C:
			if err := f.signIn(); err != nil {
				f.state.LastErr = err.Error()
				continue
			}
			if !f.approved {
				if f.checkApproved() {
					f.approved = true
					f.state.Pending = false
					f.heartbeat()
					f.logAlert("audit", "ولي الأمر وافق على الكمبيوتر «"+f.cfg.DeviceName+"»")
				} else {
					continue
				}
			}
			if f.cfg.Role != "child" {
				continue
			}
			s := f.getSettings()
			if s == nil {
				continue
			}
			if at := fsNum(s["msgAt"]); at > 0 && at != lastMsg {
				lastMsg = at
				secs := int(fsNum(s["msgSecs"]))
				if secs <= 0 {
					secs = 30
				}
				text := fsText(s["msgText"])
				if text != "" {
					err := f.exec(&cmdRequest{Action: "msg", Text: text, Seconds: secs, Dismiss: true})
					f.record("msg", text, err)
				}
			}
			if at := fsNum(s["cmdAt"]); at > 0 && at != lastCmd {
				lastCmd = at
				typ := fsText(s["cmdType"])
				arg := fsText(s["cmdArg"])
				if typ != "" {
					req := commandFor(typ, arg)
					if req == nil {
						f.record(typ, arg, fmt.Errorf("أمر غير معروف"))
						continue
					}
					err := f.exec(req)
					f.record(typ, arg, err)
				}
			}
			if at := fsNum(s["pingAt"]); at > 0 && at != f.pingSeen {
				f.pingSeen = at
				err := f.exec(&cmdRequest{Action: "msg", Text: "ولي الأمر بيسأل عن الجهاز", Seconds: 10, Dismiss: true})
				f.record("ping", "بينج من ولي الأمر", err)
			}
			if at := fsNum(s["wipeAt"]); at > 0 && at != f.wipeSeen {
				f.wipeSeen = at
				if f.wipe != nil {
					f.wipe()
				}
				f.record("wipe", "مسح كل السجلات على الجهاز", nil)
			}
			if at := fsNum(s["lockAt"]); at > 0 && at != f.lockSeen {
				f.lockSeen = at
				err := f.exec(&cmdRequest{Action: "sys", Op: "lock"})
				f.record("lock", "قفل الشاشة", err)
			}
		}
	}
}

func (f *family) record(action, detail string, err error) {
	e := entry{Action: "عيلة: " + action, Detail: detail, From: "family", OK: err == nil}
	if err != nil {
		e.Error = err.Error()
	}
	f.audit.add(e)
	if err != nil {
		f.logAlert("remote", action+" فشل: "+err.Error())
		return
	}
	f.logAlert("remote", action+" اتنفذ: "+detail)
}

// commandFor maps a family command to the same command the phone sends.
func commandFor(typ, arg string) *cmdRequest {
	switch strings.ToLower(strings.TrimSpace(typ)) {
	case "home":
		return &cmdRequest{Action: "sys", Op: "desktop"}
	case "back":
		return &cmdRequest{Action: "key", Keys: []string{"alt", "left"}}
	case "open", "app":
		return &cmdRequest{Action: "app", Op: "open", Target: arg}
	case "close", "kill":
		return &cmdRequest{Action: "app", Op: "close", Target: arg}
	case "lock":
		return &cmdRequest{Action: "sys", Op: "lock"}
	case "monitoroff", "screenoff":
		return &cmdRequest{Action: "sys", Op: "monitoroff"}
	case "desktop":
		return &cmdRequest{Action: "sys", Op: "desktop"}
	case "type", "text":
		return &cmdRequest{Action: "text", Text: arg}
	case "key":
		return &cmdRequest{Action: "key", Key: arg}
	}
	return nil
}

// devices lists the family's devices so a parent can see what it can control.
func (f *family) devices() ([]map[string]any, error) {
	if f.cfg.Family == "" {
		return nil, fmt.Errorf("مش في عيلة")
	}
	if err := f.signIn(); err != nil {
		return nil, err
	}
	out, err := f.call("GET", fbDocs+"families/"+f.cfg.Family+"/devices?pageSize=50", "")
	if err != nil {
		return nil, err
	}
	docs, _ := out["documents"].([]any)
	res := make([]map[string]any, 0, len(docs))
	for _, d := range docs {
		doc, _ := d.(map[string]any)
		name, _ := doc["name"].(string)
		id := name[strings.LastIndex(name, "/")+1:]
		fields, _ := doc["fields"].(map[string]any)
		item := map[string]any{"id": id}
		for k, v := range fields {
			item[k] = fsVal(v)
		}
		res = append(res, item)
	}
	return res, nil
}

// sendTo tells another device in the family to do something.
func (f *family) sendTo(deviceID, typ, arg string) error {
	if err := f.signIn(); err != nil {
		return err
	}
	// the command lives in the target device's settings doc
	var fields map[string]any
	var mask string
	if typ == "msg" {
		fields = map[string]any{
			"msgText": fsStr(arg),
			"msgSecs": fsInt(30),
			"msgAt":   fsInt(time.Now().UnixMilli()),
		}
		mask = "?updateMask.fieldPaths=msgText&updateMask.fieldPaths=msgSecs&updateMask.fieldPaths=msgAt"
	} else {
		fields = map[string]any{
			"cmdType": fsStr(typ),
			"cmdArg":  fsStr(arg),
			"cmdAt":   fsInt(time.Now().UnixMilli()),
		}
		mask = "?updateMask.fieldPaths=cmdType&updateMask.fieldPaths=cmdArg&updateMask.fieldPaths=cmdAt"
	}
	raw, _ := json.Marshal(map[string]any{"fields": fields})
	u := fbDocs + "families/" + f.cfg.Family + "/settings/" + deviceID + mask
	_, err := f.call("PATCH", u, string(raw))
	return err
}

func randomID(n int) string {
	const hexc = "0123456789abcdef"
	b := make([]byte, n)
	seed := time.Now().UnixNano()
	for i := range b {
		seed = seed*6364136223846793005 + 1442695040888963407
		b[i] = hexc[uint8(seed>>33)%16]
	}
	return string(b)
}

func hostModel() string {
	return "Windows PC"
}

var _ = bytes.MinRead
