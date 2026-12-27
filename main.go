// Quakewatch streams the public USGS earthquake feed to browsers.
//
// One goroutine polls USGS, no matter how many people are watching. Each
// browser holds a Server-Sent Events connection and receives a full snapshot
// first, then a new snapshot only when the data has changed.
package main

import (
	"context"
	"embed"
	"errors"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
)

//go:embed all:web/dist
var webFiles embed.FS

func main() {
	addr := ":" + envOr("PORT", "8080")
	feedURL := envOr("FEED_URL", "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson")

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	hub := NewHub()
	poller := NewPoller(feedURL, time.Minute, hub)
	go poller.Run(ctx)

	dist, err := fs.Sub(webFiles, "web/dist")
	if err != nil {
		slog.Error("load web files", "err", err)
		os.Exit(1)
	}

	mux := http.NewServeMux()
	mux.Handle("GET /api/stream", streamHandler(ctx, hub, 20*time.Second))
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Write([]byte("ok"))
	})
	mux.Handle("GET /", http.FileServerFS(dist))

	srv := &http.Server{
		Addr:              addr,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		// No WriteTimeout: it would cut off long-lived event streams.
	}

	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		srv.Shutdown(shutdownCtx)
	}()

	slog.Info("listening", "addr", addr, "feed", feedURL)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		slog.Error("server stopped", "err", err)
		os.Exit(1)
	}
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
