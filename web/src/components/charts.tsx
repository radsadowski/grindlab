type MetricChartProps = {
  data: { date: string; value: number | null }[];
  color?: string;
  unit?: string;
  height?: number;
};

/**
 * Compact SVG line chart with area fill, skipping days without data.
 */
export function MetricChart({
  data,
  color = "rgb(52 211 153)",
  height = 72,
}: MetricChartProps) {
  const points = data.filter(
    (point): point is { date: string; value: number } =>
      point.value != null && !Number.isNaN(point.value),
  );
  if (points.length < 2) {
    return (
      <div className="flex h-[72px] items-center justify-center text-xs text-neutral-600">
        {points.length === 1 ? "Only one data point" : "No data yet"}
      </div>
    );
  }

  const width = 560;
  const padding = 4;
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const mid = (min + max) / 2;

  const x = (index: number) => padding + (index / (points.length - 1)) * (width - padding * 2);
  const y = (value: number) => padding + (1 - (value - min) / range) * (height - padding * 2);

  const line = points.map((point, index) => `${x(index)},${y(point.value)}`).join(" ");
  const area = `${padding},${height} ${line} ${width - padding},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[72px] w-full"
      preserveAspectRatio="none"
      role="img"
    >
      <polygon points={area} fill={color} opacity={0.12} />
      <polyline points={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      <line
        x1={padding}
        x2={width - padding}
        y1={y(mid)}
        y2={y(mid)}
        stroke="rgb(64 64 64)"
        strokeWidth={1}
        strokeDasharray="3 3"
      />
    </svg>
  );
}

type BarChartProps = {
  data: { label: string; value: number | null }[];
  color?: string;
  height?: number;
};

/**
 * Compact SVG bar chart, skipping entries without data.
 */
export function BarChart({
  data,
  color = "rgb(52 211 153)",
  height = 72,
}: BarChartProps) {
  const points = data.filter((point): point is { label: string; value: number } =>
    point.value != null && !Number.isNaN(point.value),
  );
  if (points.length === 0) {
    return (
      <div className="flex h-[72px] items-center justify-center text-xs text-neutral-600">
        No data yet
      </div>
    );
  }

  const width = 560;
  const padding = 4;
  const max = Math.max(...points.map((point) => point.value), 1);

  const barWidth = Math.max((width - padding * 2) / points.length - 2, 1);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[72px] w-full"
      preserveAspectRatio="none"
      role="img"
    >
      {points.map((point, index) => {
        const barHeight = Math.max((point.value / max) * (height - padding), 2);
        return (
          <rect
            key={point.label + index}
            x={padding + index * (barWidth + 2)}
            y={height - barHeight}
            width={barWidth}
            height={barHeight}
            rx={2}
            fill={color}
            opacity={0.75}
          />
        );
      })}
    </svg>
  );
}
