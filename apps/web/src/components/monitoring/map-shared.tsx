"use client";

import dynamic from "next/dynamic";
import { colorModes, statuses, type ColorMode } from "@/shared/monitoring";
import { StatusChip } from "./ui";

export const MapCanvas = dynamic(() => import("./map-canvas"), { ssr: false, loading: () =>
  <div className="map-surface map-loading" role="status">กำลังโหลดแผนที่…</div> });

export function ColorPicker({ value, change }: { value: ColorMode; change: (value: ColorMode) => void }) {
  return <label className="color-picker"><span>สีตาม</span>
    <select className="field" value={value} onChange={(event) => change(event.target.value as ColorMode)}>
      {Object.entries(colorModes).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
    </select></label>;
}

export function Legend({ mode, compact }: { mode: ColorMode; compact?: boolean }) {
  return <div className="map-legend" aria-label="คำอธิบายสัญลักษณ์">
    {!compact && <h3>สัญลักษณ์ · {colorModes[mode]}</h3>}
    <ul>{Object.keys(statuses[mode]).filter((key) => key !== "CRITICAL").map((key) => <li key={key}><StatusChip kind={mode} value={key} /></li>)}
      {!compact && <><li><i className="legend-overlap" />พื้นที่ทับซ้อน</li><li><i className="legend-selected" />แปลงที่เลือก</li></>}
    </ul>
  </div>;
}
