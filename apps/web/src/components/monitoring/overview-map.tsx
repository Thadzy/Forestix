"use client";

import { ArrowRight, MapPin, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { districtLabel, quantity, statusValue, url, type ColorMode, type MapPlot } from "@/shared/monitoring";
import { EmptyState } from "@/components/empty-state";
import { ColorPicker, Legend, MapCanvas } from "./map-shared";
import { SectionHeader, StatusChip } from "./ui";

export function OverviewMap({ plots, season }: { plots: MapPlot[]; season?: string }) {
  const [mode, setMode] = useState<ColorMode>("model");
  const [selected, setSelected] = useState<string | null>(null);
  const plot = useMemo(() => plots.find(({ id }) => id === selected), [plots, selected]);
  return <section className="work-panel overview-map">
    <SectionHeader title="แผนที่แปลง"><ColorPicker value={mode} change={setMode} /></SectionHeader>
    {plots.length ? <>
      <div className="overview-map-frame">
        <MapCanvas plots={plots} mode={mode} selected={selected} onSelect={setSelected} navigation />
        {plot && <div className="overview-popover">
          <button className="icon-button" title="ปิด" aria-label="ปิด" onClick={() => setSelected(null)}><X /></button>
          <strong className="mono">{plot.code}</strong><StatusChip kind={mode} value={statusValue(plot, mode)} />
          <small>{districtLabel(plot.district)} · {quantity(plot.areaRai)} ไร่</small>
          <Link className="work-link" href={url("/plots/" + plot.id, { season })}>เปิดหน้าแปลง <ArrowRight size={14} /></Link>
        </div>}
      </div>
      <footer><Legend mode={mode} compact /><Link className="work-link" href={url("/map", { season, plot: plot?.code })}>เปิดแผนที่ <ArrowRight size={14} /></Link></footer>
    </> : <EmptyState icon={MapPin} title="ยังไม่มีแปลงในบัญชีนี้" />}
  </section>;
}
