package main

import (
	"net/http/httptest"
	"testing"
	"time"
)

func TestDemand(t *testing.T) {
	calls := 0
	fetchFleet = func() ([]Point, error) { calls++; return []Point{}, nil }
	for _, origin := range []string{"https://example.org", "https://sezertrk.github.io"} {
		r := httptest.NewRequest("OPTIONS", "http://"+host+"/fleet", nil)
		r.Header.Set("Origin", origin)
		w := httptest.NewRecorder()
		serve(w, r)
		if calls != 0 || (origin == "https://example.org" && w.Code != 403) || (origin == "https://sezertrk.github.io" && w.Code != 204) {
			t.Fatal(w.Code)
		}
	}
	d := time.Date(2026, 12, 21, 5, 30, 0, 0, tz)
	scan(d.Add(-time.Second))
	if calls != 0 {
		t.Fatal("night")
	}
	scan(d)
	scan(d)
	scan(d.Add(59 * time.Second))
	if calls != 1 {
		t.Fatal(calls)
	}
	scan(d.Add(time.Minute))
	if calls != 2 {
		t.Fatal(calls)
	}
}
