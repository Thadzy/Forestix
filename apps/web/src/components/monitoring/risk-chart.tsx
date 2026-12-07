"use client";

import { useEffect, useRef } from "react";
import { init, use as registerChartModules } from "echarts/core";
import { BarChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { EmptyState } from "@/components/empty-state";
import { districtLabel, statusFor, quantity } from "@/shared/monitoring";
import { SectionHeader, StatusChip } from "./ui";
import { mapPalette } from "./map-style";

registerChartModules([BarChart, GridComponent, TooltipComponent, SVGRenderer]);
const levels = ["LOW", "MEDIUM", "HIGH", "INSUFFICIENT_DATA"] as const;
export type DistrictRisk = { district: string; counts: Record<(typeof levels)[number], number> };

export function RiskChart({ rows }: { rows: DistrictRisk[] }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!container.current) return;
    const chart = init(container.current, undefined, { renderer: "svg" });
    chart.setOption({
      animation: false,
      textStyle: { fontFamily: getComputedStyle(container.current).fontFamily, fontSize: 12 },
      grid: { left: 16, right: 20, top: 8, bottom: 12, containLabel: true },
      xAxis: { type: "value", name: "แปลง", minInterval: 1, axisLabel: { color: "#64748B" }, nameTextStyle: { color: "#64748B" },
        splitLine: { lineStyle: { color: "#E2E8F0", type: "dashed" } }, nameLocation: "end", nameGap: 4 },
      yAxis: { type: "category", inverse: true, data: rows.map((row) => districtLabel(row.district)), axisTick: { show: false },
        axisLine: { show: false }, axisLabel: { color: "#64748B", width: 86, overflow: "truncate" } },
      tooltip: { trigger: "axis", renderMode: "richText", valueFormatter: (value: unknown) => quantity(Number(value), 0) + " แปลง" },
      series: levels.map((level) => {
        const [name, tone] = statusFor("risk", level);
        return { name, type: "bar", stack: "district", barMaxWidth: 21, itemStyle: { color: mapPalette[tone][0] },
          data: rows.map((row) => row.counts[level]) };
      }),
    });
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(container.current);
    return () => { resize.disconnect(); chart.dispose(); };
  }, [rows]);
  return <section className="work-panel risk-chart">
    <SectionHeader title="ระดับ Risk ตามอำเภอ" />
    {rows.length ? <>
      <div ref={container} className="risk-chart-canvas" style={{ height: Math.max(175, rows.length * 31 + 38) }} aria-hidden="true" />
      <ul className="chart-legend">{levels.map((level) => <li key={level}><StatusChip kind="risk" value={level} /></li>)}</ul>
      <details className="chart-data"><summary>ดูข้อมูลกราฟ</summary><div className="inline-table"><table>
        <thead><tr><th>อำเภอ</th>{levels.map((level) => <th key={level}>{statusFor("risk", level)[0]}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.district}><td>{districtLabel(row.district)}</td>
          {levels.map((level) => <td key={level} className="mono">{quantity(row.counts[level], 0)}</td>)}</tr>)}</tbody>
      </table></div></details>
    </> : <EmptyState title="ยังไม่มีข้อมูล Risk รายอำเภอ" />}
  </section>;
}
