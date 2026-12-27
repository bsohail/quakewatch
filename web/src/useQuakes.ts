import { useEffect, useState } from "react";

export interface Quake {
  id: string;
  mag: number;
  place: string;
  time: number;
  lon: number;
  lat: number;
  depth: number;
  url: string;
}

export interface Snapshot {
  quakes: Quake[];
  checkedAt: number;
  stale: boolean;
}

export type Connection = "connecting" | "live" | "reconnecting";

/** Subscribes to the event stream. The browser reconnects by itself. */
export function useQuakes() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [connection, setConnection] = useState<Connection>("connecting");

  useEffect(() => {
    let source: EventSource;
    let retry: number | undefined;

    const connect = () => {
      source = new EventSource("/api/stream");
      source.onopen = () => setConnection("live");
      source.addEventListener("snapshot", (e) => {
        setSnapshot(JSON.parse((e as MessageEvent<string>).data));
      });
      source.onerror = () => {
        setConnection("reconnecting");
        // After an HTTP error the browser gives up, so start again ourselves.
        if (source.readyState === EventSource.CLOSED) {
          retry = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      window.clearTimeout(retry);
      source.close();
    };
  }, []);

  return { snapshot, connection };
}
