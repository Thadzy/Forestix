"use client";

import { useRouter } from "next/navigation";
import { MapCanvas } from "@/components/monitoring/map-shared";
import type { MapPlot } from "@/shared/monitoring";

export function FarmMap({ plots, detail = false }: { plots: MapPlot[]; detail?: boolean }) {
  const router = useRouter();
  const selected = detail ? plots[0] : undefined;
  return <div className="farm-map relative h-[clamp(16rem,45dvh,28rem)]">
    <MapCanvas plots={plots} navigation overview={!detail} selected={selected?.id} focus={selected?.geometry}
      onSelect={detail ? undefined : (id) => router.push(`/farm/plots/${id}`)} />
  </div>;
}
