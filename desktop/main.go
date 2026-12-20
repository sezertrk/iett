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

const host = "127.0.0.1:17842"
const address = "http://" + host

var tz = time.FixedZone("TR", 10800)
var client = &http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

type Point [6]any
type Scan struct {
	At     int64              `json:"at_ms"`
	Minute int64              `json:"minute"`
	Rows   map[string][]Point `json:"rows"`
}
type Status struct {
	OK, Errors, New, Lines, Used int
	Next                         int64
	NextLine                     string
	Last                         int64
	Retry                        int64
	Error, Disk                  string
}

var mu sync.Mutex
var stats Status

var allowed = map[string]bool{}
var fixed = []string{"142", "142A", "144A", "146", "147"}

var latest = map[string]Scan{}
var history []Scan
var dir string
var budget Budget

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
				for c := range s.Rows {
					if !allowed[c] {
						delete(s.Rows, c)
					}
				}
				if len(s.Rows) > 0 {
					history = append(history, s)
				}
			}
		}
		f.Close()
	}
}

const interval int64 = 36000

type Budget struct {
	Times   []int64
	Index   int
	Blocked int64
}

func (b *Budget) trim(now int64) {
	for len(b.Times) > 0 && b.Times[0] <= now-3600000 {
		b.Times = b.Times[1:]
	}
}
func (b Budget) due(now int64) int64 {
	next := max(now, b.Blocked)
	if n := len(b.Times); n > 0 {
		next = max(next, b.Times[n-1]+interval)
		if n >= 100 {
			next = max(next, b.Times[n-100]+3600000)
		}
	}
	return next
}
func quotaFile() string { return filepath.Join(dir, "saatlik-kota.json") }
func loadBudget() error {
	raw, e := os.ReadFile(quotaFile())
	if os.IsNotExist(e) {
		return nil
	}
	if e != nil {
		return e
	}
	var b Budget
	if json.Unmarshal(raw, &b) != nil || b.Index < 0 || b.Index >= len(fixed) {
		return fmt.Errorf("Kota dosyası okunamadı")
	}
	budget = b
	return nil
}
func (b Budget) save() error {
	raw, e := json.Marshal(b)
	if e != nil {
		return e
	}
	path := quotaFile()
	if e = os.WriteFile(path+".tmp", raw, 0600); e != nil {
		return e
	}
	return os.Rename(path+".tmp", path)
}
func (b *Budget) reserve(now int64) (string, error) {
	b.trim(now)
	if b.due(now) > now {
		return "", nil
	}
	c := fixed[b.Index]
	next := *b
	next.Index = (next.Index + 1) % len(fixed)
	next.Times = append(next.Times, now)
	if e := next.save(); e != nil {
		return "", e
	}
	*b = next
	return c, nil
}
func loop() {
	last := map[string]string{}
	seen := map[string]bool{}
	for _, s := range history {
		for _, rows := range s.Rows {
			for _, p := range rows {
				last[fmt.Sprint(p[0], "/", p[1])] = fmt.Sprint(p[2])
			}
		}
	}
	for {
		mu.Lock()
		now := time.Now().UnixMilli()
		code, e := budget.reserve(now)
		wait := budget.due(now) - now
		if e != nil {
			stats.Disk = e.Error()
			wait = 30000
		}
		mu.Unlock()
		if code == "" {
			time.Sleep(time.Duration(wait) * time.Millisecond)
			continue
		}
		rows, err := query(code)
		t := time.Now()
		mu.Lock()
		if err != nil {
			stats.Errors++
			stats.Error = code + " · " + err.Error()
			if strings.Contains(stats.Error, "sorgu sınırı") || strings.Contains(stats.Error, "HTTP 403") {
				budget.Blocked = t.Add(time.Hour).UnixMilli()
				if e := budget.save(); e != nil {
					stats.Disk = e.Error()
				}
				fmt.Println("Bekleme:", t.Add(time.Hour).Format("15:04:05"))
			}
			fmt.Println(stats.Error)
		} else {
			stats.OK++
			stats.Last = t.UnixMilli()
			seen[code] = true
			stats.Lines = len(seen)
			latest[code] = Scan{At: stats.Last, Rows: map[string][]Point{code: rows}}
			fresh := []Point{}
			for _, p := range rows {
				k := fmt.Sprint(p[0], "/", p[1])
				ts := fmt.Sprint(p[2])
				if ts <= last[k] {
					continue
				}
				last[k] = ts
				stats.New++
				fresh = append(fresh, p)
			}
			s := Scan{t.UnixMilli(), t.Unix() / 60, map[string][]Point{code: fresh}}
			history = append(history, s)
			for len(history) > 0 && history[0].At < s.At-1800000 {
				history[0] = Scan{}
				history = history[1:]
			}
			f, e := os.OpenFile(filename(t), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
			if e == nil {
				e = json.NewEncoder(f).Encode(s)
				f.Close()
			}
			if e != nil {
				stats.Disk = e.Error()
			}
		}
		fmt.Printf("%s | %s | %d/100 sorgu | %d yeni GPS | Siradaki: %s %s\n", t.Format("15:04:05"), code, len(budget.Times), stats.New, fixed[budget.Index], time.UnixMilli(budget.due(t.UnixMilli())).Format("15:04:05"))
		mu.Unlock()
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
		now := time.Now().UnixMilli()
		budget.trim(now)
		stats.Used = len(budget.Times)
		stats.Retry = budget.Blocked
		stats.Next = budget.due(now)
		stats.NextLine = fixed[budget.Index]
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
		s := latest[c]
		if s.At < time.Now().UnixMilli()-240000 {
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
	for _, c := range fixed {
		allowed[c] = true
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
	if err = loadBudget(); err != nil {
		fmt.Println(err)
		time.Sleep(30 * time.Second)
		return
	}
	fmt.Println("142 | 142A | 144A | 146 | 147 : 36 saniyede 1 sorgu, saatte en fazla 100.")
	go loop()
	if runtime.GOOS == "windows" {
		exec.Command("rundll32.exe", "url.dll,FileProtocolHandler", address).Start()
	}
	http.Serve(ln, http.HandlerFunc(serve))
}
