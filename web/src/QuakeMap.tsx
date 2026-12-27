import { memo, useMemo } from "react";
import { geoGraticule10, geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import world from "world-atlas/land-110m.json";
import type { Quake } from "./useQuakes";
import { depthColor, magRadius } from "./scales";

const W = 960;
const H = 470;
const topology = world as unknown as Topology<{ land: GeometryCollection }>;
const land = feature(topology, topology.objects.land);
const projection = geoNaturalEarth1().fitExtent([[4, 4], [W - 4, H - 4]], { type: "Sphere" });
const path = geoPath(projection);
const landPath = path(land) ?? "";
const spherePath = path({ type: "Sphere" }) ?? "";
const gridPath = path(geoGraticule10()) ?? "";

// The coastline never changes, so it is drawn once and skipped on updates.
const BaseMap = memo(() => (
  <g>
    <path d={spherePath} className="sea" />
    <path d={gridPath} className="grid" />
    <path d={landPath} className="land" />
  </g>
));

interface Props {
  quakes: Quake[];
  selectedId: string | null;
  freshIds: Set<string>;
  onSelect: (id: string) => void;
}

export function QuakeMap({ quakes, selectedId, freshIds, onSelect }: Props) {
  // Small quakes go on top so large ones don't hide them.
  const points = useMemo(
    () =>
      [...quakes]
        .sort((a, b) => b.mag - a.mag)
        .map((q) => ({ q, xy: projection([q.lon, q.lat]) ?? [0, 0] })),
    [quakes],
  );
  const selected = points.find((p) => p.q.id === selectedId);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`World map of ${quakes.length} earthquakes. The same events are in the list.`}>
      <BaseMap />
      {points.map(({ q, xy: [x, y] }) => (
        <g key={q.id} onClick={() => onSelect(q.id)} className="quake">
          {freshIds.has(q.id) && <circle cx={x} cy={y} r={magRadius(q.mag)} className="pulse" />}
          <circle cx={x} cy={y} r={magRadius(q.mag)} fill={depthColor(q.depth)} className="dot" />
          <title>{`M ${q.mag.toFixed(1)}, ${q.place}`}</title>
        </g>
      ))}
      {selected && (
        <circle cx={selected.xy[0]} cy={selected.xy[1]} r={magRadius(selected.q.mag) + 5} className="ring" />
      )}
    </svg>
  );
}
