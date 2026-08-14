import { useMemo } from "react";

// Tiny SVG sparkline. Zero deps. Renders a smooth polyline of `values` scaled
// to fit `width` × `height`. Used inside RepCard to show the last-N-days trend
// per rep.
export function Sparkline({
  values,
  width = 100,
  height = 24,
  color = "currentColor",
  fillOpacity = 0.15,
  strokeWidth = 1.5,
}: {
  values: number[];
  width?: number;
  height?: number;
  color?: string;
  fillOpacity?: number;
  strokeWidth?: number;
}) {
  const { line, area } = useMemo(() => {
    if (values.length === 0) return { line: "", area: "" };
    const max = Math.max(1, ...values);
    const stepX = values.length === 1 ? width : width / (values.length - 1);
    // Reserve 1px inset so the top-value point isn't clipped.
    const usableH = height - 2;
    const pts = values.map((v, i) => {
      const x = i * stepX;
      const y = 1 + (1 - v / max) * usableH;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    });
    const linePath = "M " + pts.join(" L ");
    const areaPath = `${linePath} L ${(width).toFixed(2)},${height.toFixed(2)} L 0,${height.toFixed(2)} Z`;
    return { line: linePath, area: areaPath };
  }, [values, width, height]);

  if (values.length === 0) {
    return (
      <div
        style={{ width, height }}
        className="flex items-center justify-center text-[9px] text-muted-foreground"
      >
        —
      </div>
    );
  }

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible"
      aria-hidden
    >
      <path d={area} fill={color} fillOpacity={fillOpacity} stroke="none" />
      <path d={line} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
