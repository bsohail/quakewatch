package main

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"time"
)

// Quake is the trimmed-down event sent to browsers.
type Quake struct {
	ID    string  `json:"id"`
	Mag   float64 `json:"mag"`
	Place string  `json:"place"`
	Time  int64   `json:"time"` // Unix milliseconds
	Lon   float64 `json:"lon"`
	Lat   float64 `json:"lat"`
	Depth float64 `json:"depth"` // kilometres
	URL   string  `json:"url"`
}

// Snapshot is the complete state a browser needs to draw the page.
type Snapshot struct {
	Quakes []Quake `json:"quakes"`
	// CheckedAt is the last successful check of USGS, in Unix milliseconds.
	CheckedAt int64 `json:"checkedAt"`
	// Stale is true when the most recent check failed and older data is shown.
	Stale bool `json:"stale"`
}

type usgsFeed struct {
	Features []struct {
		ID         string `json:"id"`
		Properties struct {
			Mag   *float64 `json:"mag"`
			Place *string  `json:"place"`
			Time  int64    `json:"time"`
			URL   string   `json:"url"`
			Type  string   `json:"type"`
		} `json:"properties"`
		Geometry struct {
			Coordinates []float64 `json:"coordinates"`
		} `json:"geometry"`
	} `json:"features"`
}

// parseFeed converts USGS GeoJSON to quakes, newest first. It skips quarry
// blasts and other non-earthquake events, and events with no magnitude yet.
func parseFeed(r io.Reader) ([]Quake, error) {
	var feed usgsFeed
	if err := json.NewDecoder(r).Decode(&feed); err != nil {
		return nil, fmt.Errorf("decode feed: %w", err)
	}
	quakes := make([]Quake, 0, len(feed.Features))
	for _, f := range feed.Features {
		p, c := f.Properties, f.Geometry.Coordinates
		if p.Type != "earthquake" || p.Mag == nil || len(c) < 3 {
			continue
		}
		place := "Unknown location"
		if p.Place != nil && *p.Place != "" {
			place = *p.Place
		}
		quakes = append(quakes, Quake{
			ID: f.ID, Mag: *p.Mag, Place: place, Time: p.Time,
			Lon: c[0], Lat: c[1], Depth: c[2], URL: p.URL,
		})
	}
	slices.SortFunc(quakes, func(a, b Quake) int {
		return cmp.Or(cmp.Compare(b.Time, a.Time), cmp.Compare(a.ID, b.ID))
	})
	return quakes, nil
}

// Poller fetches the feed on a fixed interval and publishes to the hub.
type Poller struct {
	url      string
	interval time.Duration
	hub      *Hub
	client   *http.Client
	last     Snapshot
}

func NewPoller(url string, interval time.Duration, hub *Hub) *Poller {
	return &Poller{url: url, interval: interval, hub: hub, client: &http.Client{Timeout: 15 * time.Second}}
}

func (p *Poller) Run(ctx context.Context) {
	ticker := time.NewTicker(p.interval)
	defer ticker.Stop()
	for {
		p.poll(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (p *Poller) poll(ctx context.Context) {
	quakes, err := p.fetch(ctx)
	if err != nil {
		slog.Warn("feed check failed", "err", err)
		p.last.Stale = true
	} else {
		p.last = Snapshot{Quakes: quakes, CheckedAt: time.Now().UnixMilli()}
	}
	if p.last.Quakes == nil {
		p.last.Quakes = []Quake{} // encode as [], not null
	}
	msg, err := json.Marshal(p.last)
	if err != nil {
		slog.Error("encode snapshot", "err", err)
		return
	}
	p.hub.Publish(msg)
}

func (p *Poller) fetch(ctx context.Context) ([]Quake, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, p.url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "quakewatch-demo")
	res, err := p.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("feed returned %s", res.Status)
	}
	return parseFeed(io.LimitReader(res.Body, 20<<20))
}
