// Command amanpc is the desktop agent: it runs on the Windows PC, serves a
// small control page on the local network and, when a relay is configured,
// dials out to it so the PC can be reached from anywhere.
package main

import (
	"crypto/rand"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const version = "0.1.0"

type config struct {
	Key        string `json:"key"`
	Device     string `json:"device"`
	Name       string `json:"name"`
	Port       int    `json:"port"`
	Relay      string `json:"relay"`
	RetainDays int    `json:"retain_days"`
	Shots      int    `json:"shots_minutes"`

	// family side (same Firestore project as the phone app)
	Family     string `json:"family"`
	Role       string `json:"role"`
	DeviceName string `json:"device_name"`
	DeviceID   string `json:"device_id"`
	UID        string `json:"uid"`
	FbToken    string `json:"fb_token"`
	FbRefresh  string `json:"fb_refresh"`
	FbExpiry   int64  `json:"fb_expiry"`
}

func configDir() string {
	if d := os.Getenv("AMANPC_DIR"); d != "" {
		return d
	}
	if os.Getenv("LOCALAPPDATA") != "" {
		return filepath.Join(os.Getenv("LOCALAPPDATA"), "AmanPC")
	}
	home, _ := os.UserHomeDir()
	return filepath.Join(home, ".local", "share", "amanpc")
}

func loadConfig() (*config, error) {
	dir := configDir()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	path := filepath.Join(dir, "config.json")
	c := &config{Port: 8790, RetainDays: 30}
	if b, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(b, c); err != nil {
			return nil, err
		}
	}
	if c.Key == "" {
		c.Key = newKey()
	}
	if c.Device == "" {
		c.Device = strings.ToLower(strings.ReplaceAll(c.Key, "-", ""))[:8]
	}
	if c.Name == "" {
		c.Name, _ = os.Hostname()
	}
	if c.Port == 0 {
		c.Port = 8790
	}
	if c.RetainDays == 0 {
		c.RetainDays = 30
	}
	b, _ := json.MarshalIndent(c, "", "  ")
	if err := os.WriteFile(path, b, 0o600); err != nil {
		return nil, err
	}
	return c, nil
}

const keyAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

func newKey() string {
	buf := make([]byte, 10)
	if _, err := rand.Read(buf); err != nil {
		log.Fatalf("amanpc: random: %v", err)
	}
	out := make([]byte, 0, 11)
	for i, b := range buf {
		if i == 5 {
			out = append(out, '-')
		}
		out = append(out, keyAlphabet[int(b)%len(keyAlphabet)])
	}
	return string(out)
}

// normalizeKey makes typing the key on a phone forgiving: case and dashes and
// stray spaces are ignored.
func normalizeKey(s string) string {
	var b strings.Builder
	for _, r := range strings.ToUpper(s) {
		if (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func main() {
	var (
		portF    = flag.Int("port", 0, "LAN port (default from config, 8790)")
		relayF   = flag.String("relay", "", "relay base URL, e.g. http://1.2.3.4:9443")
		deviceF  = flag.String("device", "", "device id on the relay")
		nameF    = flag.String("name", "", "display name for this PC")
		install  = flag.Bool("install", false, "install for the current user and start with Windows (needs one admin prompt for the firewall rule)")
		uninst   = flag.Bool("uninstall", false, "remove autostart and the firewall rule")
		showLink = flag.Bool("link", false, "print the control link and exit")
		joinF    = flag.String("join", "", "family code to join (e.g. ABC123)")
		roleF    = flag.String("role", "", "role in the family: parent or child")
		retainF  = flag.Int("retain", 0, "days to keep history (0 = keep the saved setting)")
		shotsF   = flag.Int("shots", -1, "screenshot every N minutes (0 = off)")
	)
	flag.Parse()

	if *uninst {
		if err := uninstallSelf(); err != nil {
			fmt.Println("فشل الإزالة:", err)
			os.Exit(1)
		}
		fmt.Println("اتشال.")
		return
	}

	cfg, err := loadConfig()
	if err != nil {
		log.Fatalf("amanpc: config: %v", err)
	}
	if *portF > 0 {
		cfg.Port = *portF
	}
	if *relayF != "" {
		cfg.Relay = *relayF
	}
	if *deviceF != "" {
		cfg.Device = *deviceF
	}
	if *nameF != "" {
		cfg.Name = *nameF
	}
	if *retainF > 0 {
		cfg.RetainDays = *retainF
	}
	if *shotsF >= 0 {
		cfg.Shots = *shotsF
	}
	// persist flag overrides so the autostart entry keeps them
	saveConfig(cfg)

	links := localLinks(cfg)
	if *showLink {
		for _, l := range links {
			fmt.Println(l)
		}
		fmt.Println("المفتاح:", cfg.Key)
		return
	}

	log.SetFlags(log.Ltime)
	log.Printf("amanpc %s — %s", version, cfg.Name)

	if *install {
		if err := installSelf(cfg); err != nil {
			fmt.Println("تحذير أثناء التثبيت:", err)
		}
	}

	audit := openAudit()
	srv := newServer(cfg, audit)

	fam := newFamily(cfg, audit, func(c *cmdRequest) error {
		_, err := srv.exec(c)
		return err
	})
	srv.fam = fam
	fam.wipe = func() {
		clearAll()
		srv.audit.reset()
		srv.usage.reset()
		srv.alerts.reset()
	}
	if *joinF != "" || *roleF != "" {
		code := *joinF
		if code == "" {
			code = strings.TrimPrefix(cfg.Family, "f")
		}
		role := *roleF
		if role == "" {
			role = cfg.Role
		}
		name := cfg.Name
		if err := fam.join(code, role, name); err != nil {
			fmt.Println("  الانضمام للعيلة:", err)
		} else {
			fmt.Printf("  انضم للعيلة %s ك%s\n", cfg.Family, arabicRole(cfg.Role))
		}
	}
	if cfg.Family != "" {
		go fam.obey(make(chan struct{}))
	}
	go srv.usage.watch(45 * time.Second)
	go srv.alerts.watch(30 * time.Second)
	go runShots(cfg)
	pruneEverything(cfg.RetainDays)
	go func() {
		for {
			time.Sleep(6 * time.Hour)
			pruneEverything(cfg.RetainDays)
		}
	}()
	addr := fmt.Sprintf(":%d", cfg.Port)
	httpSrv := &http.Server{
		Addr:              addr,
		Handler:           srv.routes(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	if cfg.Relay != "" {
		go runTunnel(cfg, audit)
	}

	fmt.Println()
	fmt.Println("  أمان على الكمبيوتر شغال.")
	fmt.Println("  المفتاح:", cfg.Key)
	if cfg.Relay != "" {
		fmt.Printf("  رابط من أي مكان: %s\n", relayLink(cfg))
	}
	for _, l := range links {
		fmt.Println("  رابط على نفس الشبكة:", l)
	}
	fmt.Println()

	if err := httpSrv.ListenAndServe(); err != nil {
		log.Fatalf("amanpc: %v", err)
	}
}

func saveConfig(c *config) {
	b, _ := json.MarshalIndent(c, "", "  ")
	_ = os.WriteFile(filepath.Join(configDir(), "config.json"), b, 0o600)
}

func localLinks(c *config) []string {
	ips := localIPs()
	out := make([]string, 0, len(ips))
	for _, ip := range ips {
		out = append(out, fmt.Sprintf("http://%s:%d/", ip, c.Port))
	}
	if len(out) == 0 {
		out = append(out, fmt.Sprintf("http://127.0.0.1:%d/", c.Port))
	}
	return out
}

func relayLink(c *config) string {
	if c.Relay == "" {
		return ""
	}
	return strings.TrimRight(c.Relay, "/") + "/t/" + c.Device + "/"
}

func localIPs() []string {
	var out []string
	ifaces, err := net.Interfaces()
	if err != nil {
		return out
	}
	for _, ifc := range ifaces {
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, err := ifc.Addrs()
		if err != nil {
			continue
		}
		for _, a := range addrs {
			if ipnet, ok := a.(*net.IPNet); ok {
				if ip4 := ipnet.IP.To4(); ip4 != nil && !ip4.IsLoopback() {
					out = append(out, ip4.String())
				}
			}
		}
	}
	return out
}
