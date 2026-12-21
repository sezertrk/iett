package main

import (
	_ "embed"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"net"
	"net/http"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"time"
)

//go:embed index.html
var page []byte

const host = "127.0.0.1:17843"

var tz = time.FixedZone("TR", 10800)
var client = &http.Client{Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

type Point [4]string
type Frame struct {
	At     int64   `json:"at"`
	Points []Point `json:"points"`
	Error  string  `json:"error"`
}

var mu sync.Mutex
var current = Frame{Error: "İBB bekleniyor"}

func parse(r io.Reader) ([]Point, error) {
	var x struct {
		Data string `xml:"Body>GetFiloAracKonum_jsonResponse>GetFiloAracKonum_jsonResult"`
	}
	if e := xml.NewDecoder(io.LimitReader(r, 8000000)).Decode(&x); e != nil {
		return nil, e
	}
	var a []map[string]any
	if e := json.Unmarshal([]byte(x.Data), &a); e != nil {
		return nil, e
	}
	p := []Point{}
	for _, v := range a {
		if v["KapiNo"] != nil {
			p = append(p, Point{fmt.Sprint(v["KapiNo"]), fmt.Sprint(v["Saat"]), fmt.Sprint(v["Enlem"]), fmt.Sprint(v["Boylam"])})
		}
	}
	if len(p) == 0 {
		return nil, fmt.Errorf("boş filo")
	}
	return p, nil
}
func query() ([]Point, error) {
	body := `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><GetFiloAracKonum_json xmlns="http://tempuri.org/"/></soap:Body></soap:Envelope>`
	r, _ := http.NewRequest("POST", "https://api.ibb.gov.tr/iett/FiloDurum/SeferGerceklesme.asmx", strings.NewReader(body))
	r.Header.Set("Content-Type", "text/xml; charset=utf-8")
	r.Header.Set("SOAPAction", `"http://tempuri.org/GetFiloAracKonum_json"`)
	res, e := client.Do(r)
	if e != nil {
		return nil, e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("HTTP %d", res.StatusCode)
	}
	return parse(res.Body)
}

var next time.Time
var fetchFleet = query

func scan(now time.Time) Frame {
	mu.Lock()
	defer mu.Unlock()
	now = now.In(tz)
	start := 330
	if now.Weekday() == 0 || now.Weekday() == 6 {
		start = 335
	}
	if now.Hour()*60+now.Minute() < start {
		return Frame{Error: "Gece arası"}
	}
	if now.Before(next) {
		return current
	}
	next = now.Add(time.Minute)
	p, e := fetchFleet()
	if e != nil {
		current.Error = e.Error()
		next = now.Add(5 * time.Minute)
		if current.Error == "HTTP 429" {
			next = now.Add(time.Hour)
		}
	} else {
		current = Frame{time.Now().UnixMilli(), p, ""}
	}
	fmt.Println(now.Format("15:04:05"), len(p), "GPS", current.Error)
	return current
}
func serve(w http.ResponseWriter, r *http.Request) {
	if r.Host != host {
		http.Error(w, "host", 403)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	switch r.URL.Path {
	case "/":
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(page)
	case "/fleet":
		origin := r.Header.Get("Origin")
		if origin != "https://sezertrk.github.io" && origin != "http://"+host {
			http.Error(w, "origin", 403)
			return
		}
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "X-IETT")
		w.Header().Set("Access-Control-Allow-Private-Network", "true")
		if r.Method == "OPTIONS" {
			w.WriteHeader(204)
			return
		}
		if r.Method != "POST" || r.Header.Get("X-IETT") != "fleet" {
			http.Error(w, "request", 403)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(scan(time.Now()))
	default:
		http.NotFound(w, r)
	}
}
func main() {
	l, e := net.Listen("tcp", host)
	if e != nil {
		fmt.Println(e)
		return
	}
	addr := "http://" + host + "/"
	fmt.Println(addr, "Durdurmak için pencereyi kapatın.")
	if runtime.GOOS == "windows" {
		exec.Command("rundll32", "url.dll,FileProtocolHandler", "https://sezertrk.github.io/iett/").Start()
	}

	http.Serve(l, http.HandlerFunc(serve))
}
