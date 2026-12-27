import { useEffect, useMemo, useRef, useState } from "react";
import { QuakeMap } from "./QuakeMap";
import { Timeline } from "./Timeline";
import { depthBands, depthColor, timeAgo } from "./scales";
import { useQuakes, type Connection, type Snapshot } from "./useQuakes";

const LIST_LIMIT = 100;

export function App() {
  const { snapshot, connection } = useQuakes();
  const [minMag, setMinMag] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const now = useNow(10_000);
  const freshIds = useFreshIds(snapshot);
  const listRef = useRef<HTMLUListElement>(null);

  const quakes = useMemo(
    () => (snapshot?.quakes ?? []).filter((q) => q.mag >= minMag),
    [snapshot, minMag],
  );
  const largest = quakes.reduce<(typeof quakes)[number] | null>((a, q) => (!a || q.mag > a.mag ? q : a), null);

  // Keep a map selection reachable even when it is past the end of the list.
  const listed = quakes.slice(0, LIST_LIMIT);
  const selected = quakes.find((q) => q.id === selectedId);
  if (selected && !listed.includes(selected)) listed.unshift(selected);

  const selectFromMap = (id: string) => {
    setSelectedId(id);
    requestAnimationFrame(() =>
      listRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" }),
    );
  };

  return (
    <main>
      <header>
        <div>
          <h1>Quakewatch</h1>
          <p>Earthquakes around the world in the past 24 hours</p>
        </div>
        <Status connection={connection} snapshot={snapshot} now={now} />
      </header>

      <section className="controls">
        <label htmlFor="mag">
          Minimum magnitude <strong>{minMag.toFixed(1)}</strong>
        </label>
        <input id="mag" type="range" min={0} max={6} step={0.5} value={minMag} onChange={(e) => setMinMag(Number(e.target.value))} />
        <p className="summary" aria-live="polite">
          <strong>{quakes.length}</strong> {quakes.length === 1 ? "quake" : "quakes"}
          {largest && (
            <>
              , largest <strong>M {largest.mag.toFixed(1)}</strong> {largest.place}
            </>
          )}
        </p>
      </section>

      <div className="layout">
        <div>
          <QuakeMap quakes={quakes} selectedId={selectedId} freshIds={freshIds} onSelect={selectFromMap} />
          <ul className="legend">
            {depthBands.map((b) => (
              <li key={b.label}>
                <i style={{ background: b.color }} />
                {b.label}
              </li>
            ))}
            <li>Bigger circle, bigger quake</li>
          </ul>
          <h2>Quakes per hour</h2>
          <Timeline quakes={quakes} now={now} />
        </div>

        <aside>
          <h2>Latest</h2>
          {snapshot && quakes.length === 0 && <p className="empty">No quakes this strong in the past day. Lower the minimum magnitude.</p>}
          {!snapshot && <p className="empty">Loading the latest data…</p>}
          <ul className="list" ref={listRef}>
            {listed.map((q) => (
              <li key={q.id}>
                <button aria-pressed={q.id === selectedId} onClick={() => setSelectedId(q.id === selectedId ? null : q.id)}>
                  <span className="mag" style={{ color: depthColor(q.depth) }}>
                    {q.mag.toFixed(1)}
                  </span>
                  <span>
                    {q.place}
                    <small>
                      {timeAgo(q.time, now)}, {Math.max(0, Math.round(q.depth))} km deep
                    </small>
                  </span>
                </button>
                {q.id === selectedId && (
                  <a href={q.url} target="_blank" rel="noreferrer">
                    USGS event page
                  </a>
                )}
              </li>
            ))}
          </ul>
          {quakes.length > LIST_LIMIT && <p className="empty">Showing the latest {LIST_LIMIT}. The map shows all {quakes.length}.</p>}
        </aside>
      </div>

      <footer>
        Data: <a href="https://earthquake.usgs.gov/earthquakes/feed/">U.S. Geological Survey</a>. Checked every minute. Small quakes
        are mostly reported in and near the United States. For information only, not for safety decisions.
      </footer>
    </main>
  );
}

function Status({ connection, snapshot, now }: { connection: Connection; snapshot: Snapshot | null; now: number }) {
  let tone = "ok";
  let text = "Live";
  if (connection === "connecting" || (connection === "live" && !snapshot)) [tone, text] = ["wait", "Connecting"];
  else if (connection === "reconnecting") [tone, text] = ["bad", "Connection lost, retrying"];
  else if (snapshot?.stale) [tone, text] = ["wait", "USGS not responding"];

  return (
    <div className={`status ${tone}`} role="status">
      <span>{text}</span>
      {!!snapshot?.checkedAt && <small>Checked {timeAgo(snapshot.checkedAt, now)}</small>}
    </div>
  );
}

/** Current time, refreshed often enough to keep "min ago" labels right. */
function useNow(interval: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), interval);
    return () => window.clearInterval(id);
  }, [interval]);
  return now;
}

/** Ids that arrived in the latest snapshot. Empty on first load. */
function useFreshIds(snapshot: Snapshot | null) {
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!snapshot || snapshot.stale) return;
    const ids = new Set(snapshot.quakes.map((q) => q.id));
    const before = seen.current;
    setFresh(new Set(before ? [...ids].filter((id) => !before.has(id)) : []));
    seen.current = ids;
  }, [snapshot]);
  return fresh;
}
