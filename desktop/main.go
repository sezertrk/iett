// Build from repository root: go build -o iett desktop/main.go (stage assets first)
package main

import (
	"bufio"
	_ "embed"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

//go:embed index.html
var page []byte

//go:embed lines.json
var catalog []byte

const host = "127.0.0.1:17842"
const address = "http://" + host

var tz = time.FixedZone("TR", 10800)
var client = &http.Client{Timeout: 10 * time.Second}

type Point [6]any
type Scan struct {
	At     int64              `json:"at_ms"`
	Minute int64              `json:"minute"`
	Rows   map[string][]Point `json:"rows"`
}
type Status struct {
	OK, Errors, New, Lines, Priority int
	Last                             int64
	Retry                            int64
	Error, Disk                      string
}

var mu sync.Mutex
var stats Status
var lines []string
var allowed = map[string]bool{}
var fixed = []string{"142", "142A", "142ES", "144A", "146", "147"}
var focus = map[string]time.Time{}
var latest = map[string]Scan{}
var history []Scan
var dir string
var pause time.Time

func query(code string) ([]Point, error) {
	body := `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><GetHatOtoKonum_json xmlns="http://tempuri.org/"><HatKodu>` + code + `</HatKodu></GetHatOtoKonum_json></soap:Body></soap:Envelope>`
	req, _ := http.NewRequest("POST", "https://api.ibb.gov.tr/iett/FiloDurum/SeferGerceklesme.asmx", strings.NewReader(body))
	req.Header.Set("Content-Type", "text/xml; charset=utf-8")
	req.Header.Set("SOAPAction", `"http://tempuri.org/GetHatOtoKonum_json"`)
	res, e := client.Do(req)
	if e != nil {
		return nil, e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		b, _ := io.ReadAll(io.LimitReader(res.Body, 4096))
		if res.StatusCode == 429 || strings.Contains(strings.ToLower(string(b)), "rate limit") {
			return nil, fmt.Errorf("İBB sorgu sınırı")
		}
		return nil, fmt.Errorf("HTTP %d", res.StatusCode)
	}
	var env struct {
		Result string `xml:"Body>GetHatOtoKonum_jsonResponse>GetHatOtoKonum_jsonResult"`
	}
	if e = xml.NewDecoder(io.LimitReader(res.Body, 4000000)).Decode(&env); e != nil {
		return nil, e
	}
	var rows []map[string]any
	if e = json.Unmarshal([]byte(env.Result), &rows); e != nil {
		return nil, e
	}
	out := []Point{}
	for _, r := range rows {
		branch := fmt.Sprint(r["guzergahkodu"])
		stamp := strings.Replace(fmt.Sprint(r["son_konum_zamani"]), "T", " ", 1)
		t, err := time.ParseInLocation("2006-01-02 15:04:05", stamp, tz)
		if err != nil || time.Since(t) > 5*time.Minute || time.Since(t) < -30*time.Second || !strings.HasPrefix(branch, code+"_") || r["kapino"] == nil {
			continue
		}
		out = append(out, Point{r["kapino"], branch, t.Format("2006-01-02 15:04:05"), r["enlem"], r["boylam"], r["yakinDurakKodu"]})
	}
	return out, nil
}
func filename(t time.Time) string { return filepath.Join(dir, t.In(tz).Format("2006-01-02")+".jsonl") }
func restore() {
	for _, t := range []time.Time{time.Now().Add(-24 * time.Hour), time.Now()} {
		f, e := os.Open(filename(t))
		if e != nil {
			continue
		}
		scanner := bufio.NewScanner(f)
		scanner.Buffer(make([]byte, 65536), 4000000)
		for scanner.Scan() {
			var s Scan
			if json.Unmarshal(scanner.Bytes(), &s) == nil && s.At > time.Now().UnixMilli()-1800000 {
				history = append(history, s)
			}
		}
		f.Close()
	}
}
func loop() {
	jobs := make(chan string, 8)
	type result struct {
		code string
		rows []Point
		err  error
	}
	done := make(chan result, 10)
	for i := 0; i < 8; i++ {
		go func() {
			for c := range jobs {
				rows, e := query(c)
				done <- result{c, rows, e}
			}
		}()
	}
	next := map[string]time.Time{}
	busy := map[string]bool{}
	last := map[string]string{}
	seen := map[string]bool{}
	cursor := 0
	fail := 0
	hot := 0
	backoff := time.Minute
	tick := time.NewTicker(450 * time.Millisecond)
	flush := time.NewTicker(time.Second)
	updates := map[string][]Point{}
	for {
		select {
		case now := <-tick.C:
			if now.Before(pause) || len(jobs) > 0 {
				continue
			}
			mu.Lock()
			fast := append([]string{}, fixed...)
			for c, t := range focus {
				if now.After(t) {
					delete(focus, c)
				} else {
					fast = append(fast, c)
				}
			}
			mu.Unlock()
			priority := map[string]bool{}
			pick := ""
			for _, c := range fast {
				priority[c] = true
				if !busy[c] && !now.Before(next[c]) && (pick == "" || next[c].Before(next[pick])) {
					pick = c
				}
			}
			if pick == "" || hot >= 2 {
				for n := 0; n < len(lines); n++ {
					c := lines[cursor]
					cursor = (cursor + 1) % len(lines)
					if !priority[c] && !busy[c] && now.After(next[c]) {
						pick = c
						break
					}
				}
			}
			if pick != "" {
				if priority[pick] {
					hot++
				} else {
					hot = 0
				}
				busy[pick] = true
				next[pick] = now.Add(6 * time.Second)
				jobs <- pick
			}
		case r := <-done:
			delete(busy, r.code)
			now := time.Now()
			mu.Lock()
			if r.err != nil {
				stats.Errors++
				stats.Error = r.code + " · " + r.err.Error()
				fail++
				if strings.Contains(stats.Error, "sorgu sınırı") || strings.Contains(stats.Error, "HTTP 403") {
					if !pause.After(now) {
						pause = now.Add(backoff)
						if backoff < 8*time.Minute {
							backoff *= 2
						}
						tick.Reset(900 * time.Millisecond)
						fmt.Println("Bekleme:", pause.Format("15:04:05"))
					}
				} else if fail >= 12 {
					pause = now.Add(30 * time.Second)
					fail = 0
				}
				if stats.Errors < 4 {
					fmt.Println(stats.Error)
				}
			} else {
				fail = 0
				stats.OK++
				if stats.OK%500 == 0 {
					backoff = time.Minute
					tick.Reset(450 * time.Millisecond)
				}
				stats.Last = now.UnixMilli()
				seen[r.code] = true
				stats.Lines = len(seen)
				latest[r.code] = Scan{At: stats.Last, Rows: map[string][]Point{r.code: r.rows}}
				updates[r.code] = []Point{}
				for _, p := range r.rows {
					k := fmt.Sprint(p[0], "/", p[1])
					ts := fmt.Sprint(p[2])
					if ts <= last[k] {
						continue
					}
					last[k] = ts
					stats.New++
					updates[r.code] = append(updates[r.code], p)
				}
				if stats.OK <= 6 || stats.OK%100 == 0 {
					fmt.Printf("%s | %d/811 hat | %d yeni GPS | %d hata\n", now.Format("15:04:05"), stats.Lines, stats.New, stats.Errors)
				}
			}
			mu.Unlock()
		case now := <-flush.C:
			if len(updates) == 0 {
				continue
			}
			s := Scan{now.UnixMilli(), now.Unix() / 60, updates}
			updates = map[string][]Point{}
			mu.Lock()
			history = append(history, s)
			for len(history) > 0 && history[0].At < s.At-1800000 {
				history[0] = Scan{}
				history = history[1:]
			}
			mu.Unlock()
			f, e := os.OpenFile(filename(now), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
			if e == nil {
				e = json.NewEncoder(f).Encode(s)
				f.Close()
			}
			if e != nil {
				mu.Lock()
				stats.Disk = e.Error()
				mu.Unlock()
			}
		}
	}
}
func serve(w http.ResponseWriter, r *http.Request) {
	if r.Host != host || r.Method != "GET" || (r.Header.Get("Origin") != "" && r.Header.Get("Origin") != address) {
		http.Error(w, "Forbidden", 403)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Frame-Options", "DENY")
	if r.URL.Path == "/" {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(page)
		return
	}
	if r.Header.Get("X-IETT") != "local" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	mu.Lock()
	var data any
	switch r.URL.Path {
	case "/status":
		stats.Retry = pause.UnixMilli()
		stats.Priority = len(focus)
		data = stats
	case "/recent":
		after, _ := strconv.ParseInt(r.URL.Query().Get("after"), 10, 64)
		batch := []Scan{}
		for _, s := range history {
			if s.At > after && s.At > time.Now().UnixMilli()-1800000 {
				batch = append(batch, s)
			}
		}
		data = batch
	case "/live":
		c := r.URL.Query().Get("line")
		if !allowed[c] {
			mu.Unlock()
			http.NotFound(w, r)
			return
		}
		if _, ok := focus[c]; ok || len(focus) < 16 {
			focus[c] = time.Now().Add(12 * time.Second)
		}
		s := latest[c]
		if s.At < time.Now().UnixMilli()-60000 {
			mu.Unlock()
			http.Error(w, "pending", 503)
			return
		}
		data = s.Rows[c]
	default:
		mu.Unlock()
		http.NotFound(w, r)
		return
	}
	mu.Unlock()
	json.NewEncoder(w).Encode(data)
}
func main() {
	if json.Unmarshal(catalog, &lines) != nil || len(lines) != 811 {
		panic("Hat listesi okunamadı")
	}
	for _, c := range lines {
		if c != "" {
			allowed[c] = true
		}
	}
	root, err := os.UserConfigDir()
	if err != nil {
		panic(err)
	}
	dir = filepath.Join(root, "IETT-Yerel", "GPS")
	if err = os.MkdirAll(dir, 0700); err != nil {
		panic(err)
	}
	ln, e := net.Listen("tcp", host)
	if e != nil {
		fmt.Println("Port kullanımda: " + address)
		time.Sleep(6 * time.Second)
		return
	}
	fmt.Println("IETT | " + address + " | Durdurmak icin pencereyi kapatin.\nKayitlar: " + dir)
	restore()
	go loop()
	if runtime.GOOS == "windows" {
		exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", address).Start()
	}
	http.Serve(ln, http.HandlerFunc(serve))
}
