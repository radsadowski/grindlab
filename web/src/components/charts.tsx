type MetricChartProps = {
  data: { date: string; value: number | null }[];
  color?: string;
  unit?: string;
  height?: number;
  label: string;
};

/** Compact SVG line chart with area fill, skipping days without data. */
export function MetricChart({
  data,
  color = "#31936b",
  height = 88,
  label,
}: MetricChartProps) {
  const points = data.filter(
    (point): point is { date: string; value: number } =>
      point.value != null && !Number.isNaN(point.value),
  );
  if (points.length < 2) {
    return (
      <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-line bg-canvas/60 text-xs font-medium text-subtle">
        {points.length === 1 ? "Only one data point" : "No data yet"}
      </div>
    );
  }

  const width = 560;
  const padding = 8;
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const x = (index: number) => padding + (index / (points.length - 1)) * (width - padding * 2);
  const y = (value: number) => padding + (1 - (value - min) / range) * (height - padding * 2);

  const line = points.map((point, index) => `${x(index)},${y(point.value)}`).join(" ");
  const area = `${padding},${height} ${line} ${width - padding},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="block h-24 w-full"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      <desc>{`${points.length} recorded values.`}</desc>
      {[0, 0.5, 1].map((position) => (
        <line
          key={position}
          x1={padding}
          x2={width - padding}
          y1={padding + position * (height - padding * 2)}
          y2={padding + position * (height - padding * 2)}
          stroke="#d9ded3"
          strokeWidth={1}
          strokeDasharray="3 5"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <polygon points={area} fill={color} opacity={0.1} />
      <polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={x(points.length - 1)}
        cy={y(points.at(-1)!.value)}
        r={4}
        fill={color}
        stroke="#fffef9"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

type BarChartProps = {
  data: { label: string; value: number | null }[];
  color?: string;
  height?: number;
  label: string;
};

/** Compact SVG bar chart, skipping entries without data. */
export function BarChart({
  data,
  color = "#31936b",
  height = 88,
  label,
}: BarChartProps) {
  const points = data.filter((point): point is { label: string; value: number } =>
    point.value != null && !Number.isNaN(point.value),
  );
  if (points.length === 0) {
    return (
      <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-line bg-canvas/60 text-xs font-medium text-subtle">
        No data yet
      </div>
    );
  }

  const width = 560;
  const padding = 8;
  const max = Math.max(...points.map((point) => point.value), 1);
  const barWidth = Math.max((width - padding * 2) / points.length - 4, 1);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="block h-24 w-full"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      <desc>{`${points.length} recorded values.`}</desc>
      {points.map((point, index) => {
        const barHeight = Math.max((point.value / max) * (height - padding), 2);
        return (
          <rect
            key={point.label + index}
            x={padding + index * (barWidth + 4)}
            y={height - barHeight}
            width={barWidth}
            height={barHeight}
            rx={3}
            fill={color}
            opacity={index === points.length - 1 ? 1 : 0.55}
          />
        );
      })}
    </svg>
  );
}
