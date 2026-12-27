package main

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"
)

// Hub keeps the latest snapshot and passes new ones to every open stream.
type Hub struct {
	mu     sync.Mutex
	latest []byte
	subs   map[chan []byte]struct{}
}

func NewHub() *Hub {
	return &Hub{subs: make(map[chan []byte]struct{})}
}

// Publish never blocks. Snapshots are complete, so if a slow browser hasn't
// read the previous one yet, it is safe to replace it with the newer one.
func (h *Hub) Publish(msg []byte) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.latest = msg
	for ch := range h.subs {
		select {
		case <-ch: // drop the unread snapshot, if any
		default:
		}
		ch <- msg
	}
}

// Subscribe returns a channel that already holds the latest snapshot, if there
// is one, and a function that must be called to unsubscribe.
func (h *Hub) Subscribe() (<-chan []byte, func()) {
	ch := make(chan []byte, 1)
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.latest != nil {
		ch <- h.latest
	}
	h.subs[ch] = struct{}{}
	return ch, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		delete(h.subs, ch)
	}
}

// streamHandler serves Server-Sent Events. The heartbeat keeps proxies from
// closing a quiet connection.
func streamHandler(ctx context.Context, hub *Hub, heartbeat time.Duration) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		rc := http.NewResponseController(w)
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("X-Accel-Buffering", "no")

		ch, unsubscribe := hub.Subscribe()
		defer unsubscribe()
		ticker := time.NewTicker(heartbeat)
		defer ticker.Stop()

		fmt.Fprint(w, "retry: 3000\n\n")
		if rc.Flush() != nil {
			return
		}
		for {
			var err error
			select {
			case <-ctx.Done():
				return
			case <-r.Context().Done():
				return
			case msg := <-ch:
				_, err = fmt.Fprintf(w, "event: snapshot\ndata: %s\n\n", msg)
			case <-ticker.C:
				_, err = fmt.Fprint(w, ": keep-alive\n\n")
			}
			if err != nil || rc.Flush() != nil {
				return
			}
		}
	})
}
