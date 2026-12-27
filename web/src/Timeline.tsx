import { bin, max } from "d3-array";
import { scaleLinear } from "d3-scale";
import type { Quake } from "./useQuakes";

const W = 960;
const H = 110;
const BASE = 84;
const HOUR = 3_600_000;

export function Timeline({ quakes, now }: { quakes: Quake[]; now: number }) {
  const x = scaleLinear().domain([-24, 0]).range([8, W - 8]);
  const hours = Array.from({ length: 24 }, (_, i) => i - 24);
  const bins = bin<number, number>().domain([-24, 0]).thresholds(hours.slice(1))(
    quakes.map((q) => (q.time - now) / HOUR).filter((h) => h >= -24 && h <= 0),
  );
  const tallest = max(bins, (b) => b.length) ?? 0;
  const peak = bins.find((b) => b.length === tallest)!;
  const y = scaleLinear().domain([0, Math.max(1, tallest)]).range([BASE, 28]);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Earthquakes per hour over 24 hours. Busiest hour: ${tallest}.`}>
      {bins.map((b) => (
        <rect
          key={b.x0}
          x={x(b.x0!) + 1.5}
          width={Math.max(0, x(b.x1!) - x(b.x0!) - 3)}
          y={y(b.length)}
          height={BASE - y(b.length)}
          rx={2}
          className="bar"
        >
          <title>{`${b.length} quakes, ${-b.x1!} to ${-b.x0!} hours ago`}</title>
        </rect>
      ))}
      {tallest > 0 && (
        <text x={x(peak.x0! + 0.5)} y={y(tallest) - 5} className="tick" textAnchor="middle">
          {tallest}
        </text>
      )}
      <line x1={8} x2={W - 8} y1={BASE} y2={BASE} className="axis" />
      {[-24, -18, -12, -6, 0].map((h) => (
        <text key={h} x={x(h)} y={H - 6} className="tick" textAnchor={h === -24 ? "start" : h === 0 ? "end" : "middle"}>
          {h === 0 ? "now" : `${-h} h ago`}
        </text>
      ))}
    </svg>
  );
}
