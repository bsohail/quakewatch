import { scalePow, scaleThreshold } from "d3-scale";

// Magnitude is logarithmic, so size grows faster than the number itself.
const radius = scalePow().exponent(2).domain([0, 8]).range([2, 28]).clamp(true);
export const magRadius = (mag: number) => radius(Math.max(0, mag));

/** Depth bands used by seismologists: shallow, intermediate and deep. */
export const depthBands = [
  { label: "Shallow, under 70 km", color: "#ffb347" },
  { label: "Intermediate, 70 to 300 km", color: "#f2637e" },
  { label: "Deep, over 300 km", color: "#a78bfa" },
];
const color = scaleThreshold<number, string>()
  .domain([70, 300])
  .range(depthBands.map((b) => b.color));
export const depthColor = (km: number) => color(km);

export function timeAgo(then: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min ago`;
}
