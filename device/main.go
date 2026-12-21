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
func loop() {
	for {
		now := time.Now().In(tz)
		start := 330
		if now.Weekday() == 0 || now.Weekday() == 6 {
			start = 335
		}
		if now.Hour()*60+now.Minute() < start {
			time.Sleep(time.Until(now.Truncate(time.Minute).Add(time.Minute)))
			continue
		}
		p, e := query()
		wait := time.Minute
		mu.Lock()
		if e != nil {
			current.Error = e.Error()
			wait = 5 * time.Minute
			if current.Error == "HTTP 429" {
				wait = time.Hour
			}
		} else {
			current = Frame{time.Now().UnixMilli(), p, ""}
		}
		fmt.Println(now.Format("15:04:05"), len(p), "GPS", current.Error)
		mu.Unlock()
		time.Sleep(max(time.Second, time.Until(now.Add(wait))))
	}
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
		w.Header().Set("Content-Type", "application/json")
		mu.Lock()
		defer mu.Unlock()
		json.NewEncoder(w).Encode(current)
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
		exec.Command("rundll32", "url.dll,FileProtocolHandler", addr).Start()
	}
	go loop()
	http.Serve(l, http.HandlerFunc(serve))
}
