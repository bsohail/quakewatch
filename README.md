# Quakewatch

A live map of the world's earthquakes, built with Go, React, TypeScript and D3.
Data comes from the public [USGS earthquake feed](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php). No API key is needed.

**[See it live](https://quakewatch-mfiz.onrender.com)** (free hosting, so the first load can take about a minute)

![Quakewatch showing live earthquakes](docs/screenshot.png)

## How it works

```
USGS feed --(checked once a minute)--> Go service --(Server-Sent Events)--> React and D3
```

- **One upstream request, any number of viewers.** A single goroutine polls USGS and shares the result with every open browser.
- **Slow browsers can't hold up the rest.** Each message is a complete snapshot, so an unread one is replaced by the newest.
- **Failures are visible.** If USGS stops responding, the last good data stays up and is marked. If the browser loses the server, the page says so and reconnects.
- **Everything on the map is in the list too**, so the page works with a keyboard and a screen reader. The newest 100 are listed; raise the minimum magnitude to narrow them.

Server-Sent Events fit better than WebSockets here because data only flows one way, and the browser handles reconnecting.

## Run it

You need Go 1.24+ and Node 22+.

```
cd web && npm ci && npm run build && cd ..
go run .
```

Open http://localhost:8080. For front-end work, keep the Go service running and start `npm run dev` in `web`.

Run the tests with `go test -race ./...`.

## Deploy it

The Dockerfile builds one small image with the front end inside. Any host that runs containers and sets `PORT` will work. The health check is at `/healthz`.

| Variable | Default |
| --- | --- |
| `PORT` | `8080` |
| `FEED_URL` | USGS, all earthquakes in the past day |
