import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BarChart, MetricChart } from "./charts";

describe("MetricChart", () => {
  it("has a meaningful accessible name", () => {
    render(
      <MetricChart
        label="Sleep score over the last 30 days"
        data={[
          { date: "2026-11-01", value: 72 },
          { date: "2026-11-02", value: 81 },
        ]}
      />,
    );

    expect(screen.getByRole("img", { name: "Sleep score over the last 30 days" })).toBeInTheDocument();
  });

  it("retains valid points when some days lack a metric", () => {
    const { container } = render(
      <MetricChart
        label="HRV trend"
        data={[
          { date: "2026-11-01", value: 40 },
          { date: "2026-11-02", value: null },
          { date: "2026-11-03", value: 52 },
        ]}
      />,
    );

    expect(container.querySelector("polyline")?.getAttribute("points")?.trim().split(" ")).toHaveLength(2);
  });

  it("explains when only one data point exists", () => {
    render(<MetricChart label="Body battery trend" data={[{ date: "2026-11-01", value: 50 }]} />);

    expect(screen.getByText("Only one data point")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows a useful empty state without data", () => {
    render(<MetricChart label="Sleep trend" data={[{ date: "2026-11-01", value: null }]} />);

    expect(screen.getByText("No data yet")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("BarChart", () => {
  it("has a meaningful accessible name and ignores empty entries", () => {
    const { container } = render(
      <BarChart
        label="Steps over the last 14 days"
        data={[
          { label: "11-01", value: 4000 },
          { label: "11-02", value: null },
          { label: "11-03", value: 6500 },
        ]}
      />,
    );

    expect(screen.getByRole("img", { name: "Steps over the last 14 days" })).toBeInTheDocument();
    expect(container.querySelectorAll("rect")).toHaveLength(2);
  });

  it("shows an empty state without bars", () => {
    render(<BarChart label="Steps trend" data={[{ label: "11-01", value: null }]} />);

    expect(screen.getByText("No data yet")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
