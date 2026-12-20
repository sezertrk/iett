package main

import (
	"net/http/httptest"
	"testing"
	"time"
)

func TestTwoHours(t *testing.T) {
	dir = t.TempDir()
	budget = Budget{}
	start := time.Now().UnixMilli()
	want := []string{"142", "142A", "144A", "146", "147"}
	for i := 0; i < 200; i++ {
		at := start + int64(i)*36000
		c, err := budget.reserve(at)
		if err != nil || c != want[i%5] {
			t.Fatal(i, c, err)
		}
		if len(budget.Times) != min(100, i+1) {
			t.Fatal("wrong quota", i)
		}
		if i == 63 || i == 99 || i == 144 {
			budget = Budget{}
			if err = loadBudget(); err != nil {
				t.Fatal(err)
			}
		}
		c, err = budget.reserve(at + 35999)
		if err != nil || c != "" {
			t.Fatal("early", i)
		}
	}
	budget.Blocked = start + 10800000
	if err := budget.save(); err != nil {
		t.Fatal(err)
	}
	budget = Budget{}
	if err := loadBudget(); err != nil {
		t.Fatal(err)
	}
	if c, _ := budget.reserve(start + 7200000); c != "" {
		t.Fatal("pause lost")
	}
}
func TestNoExtraRoutes(t *testing.T) {
	for _, c := range fixed {
		allowed[c] = true
	}
	for _, c := range []string{"142ES", "500T", "146-1"} {
		r := httptest.NewRequest("GET", address+"/live?line="+c, nil)
		r.Header.Set("X-IETT", "local")
		w := httptest.NewRecorder()
		serve(w, r)
		if w.Code != 404 {
			t.Fatal(c, w.Code)
		}
	}
}
