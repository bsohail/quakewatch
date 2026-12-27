package main

import (
	"bufio"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const sample = `{"features":[
 {"id":"old","properties":{"mag":4.1,"place":"Near A","time":1000,"url":"u1","type":"earthquake"},"geometry":{"coordinates":[10,20,30]}},
 {"id":"new","properties":{"mag":-0.3,"place":null,"time":2000,"url":"u2","type":"earthquake"},"geometry":{"coordinates":[1,2,3]}},
 {"id":"blast","properties":{"mag":1.5,"place":"Quarry","time":3000,"url":"u3","type":"quarry blast"},"geometry":{"coordinates":[1,2,3]}},
 {"id":"nomag","properties":{"mag":null,"place":"B","time":4000,"url":"u4","type":"earthquake"},"geometry":{"coordinates":[1,2,3]}}
]}`

func TestParseFeed(t *testing.T) {
	quakes, err := parseFeed(strings.NewReader(sample))
	if err != nil {
		t.Fatal(err)
	}
	if len(quakes) != 2 {
		t.Fatalf("got %d quakes, want 2", len(quakes))
	}
	if quakes[0].ID != "new" || quakes[1].ID != "old" {
		t.Errorf("not newest first: %v", quakes)
	}
	if quakes[0].Place != "Unknown location" {
		t.Errorf("missing place = %q", quakes[0].Place)
	}
}

func TestSlowSubscriberGetsNewestSnapshot(t *testing.T) {
	hub := NewHub()
	ch, unsubscribe := hub.Subscribe()
	defer unsubscribe()
	hub.Publish([]byte("one"))
	hub.Publish([]byte("two")) // must not block
	if got := string(<-ch); got != "two" {
		t.Errorf("got %q, want two", got)
	}
}

func TestFailedCheckKeepsOldDataAndMarksStale(t *testing.T) {
	fail := false
	feed := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		if fail {
			http.Error(w, "down", http.StatusBadGateway)
			return
		}
		w.Write([]byte(sample))
	}))
	defer feed.Close()

	p := NewPoller(feed.URL, time.Hour, NewHub())
	p.poll(context.Background())
	if p.last.Stale || len(p.last.Quakes) != 2 {
		t.Fatalf("first check: %+v", p.last)
	}
	fail = true
	p.poll(context.Background())
	if !p.last.Stale || len(p.last.Quakes) != 2 {
		t.Errorf("after failure: %+v", p.last)
	}
}

func TestStreamSendsLatestSnapshotOnConnect(t *testing.T) {
	hub := NewHub()
	hub.Publish([]byte(`{"quakes":[]}`))
	srv := httptest.NewServer(streamHandler(context.Background(), hub, time.Hour))
	defer srv.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL, nil)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	lines := bufio.NewScanner(res.Body)
	for lines.Scan() {
		if lines.Text() == `data: {"quakes":[]}` {
			return
		}
	}
	t.Fatal("no snapshot received")
}
