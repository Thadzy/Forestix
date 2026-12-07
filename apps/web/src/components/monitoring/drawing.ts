import type { Map as LibreMap } from "maplibre-gl";
import type { Polygon, Position } from "geojson";
import { TerraDraw, TerraDrawPolygonMode, TerraDrawSelectMode } from "terra-draw";
import { TerraDrawMapLibreGLAdapter } from "terra-draw-maplibre-gl-adapter";
import type { PlotGeometry } from "@/shared/domain";

export function drawing(map: LibreMap, original: PlotGeometry | undefined, finish: (geometry: Polygon) => void) {
  const draw = new TerraDraw({
    adapter: new TerraDrawMapLibreGLAdapter({ map, coordinatePrecision: 8 }),
    modes: [
      new TerraDrawPolygonMode({
        keyEvents: { finish: "Enter", cancel: "Escape" },
        styles: { fillColor: "#1D4E89", outlineColor: "#1D4E89", fillOpacity: .18, outlineWidth: 2 },
      }),
      new TerraDrawSelectMode({
        keyEvents: { delete: null, deselect: null, rotate: null, scale: null },
        flags: { polygon: { feature: { coordinates: { midpoints: true, draggable: true, deletable: true } } } },
        styles: { selectedPolygonColor: "#1D4E89", selectedPolygonOutlineColor: "#1D4E89",
          selectedPolygonFillOpacity: .18, selectionPointColor: "#FFFFFF", selectionPointOutlineColor: "#1D4E89" },
      }),
    ],
  });
  draw.on("finish", (id) => {
    if (original) return;
    const geometry = draw.getSnapshotFeature(id)?.geometry;
    if (geometry?.type === "Polygon") finish(geometry);
  });
  draw.start();
  if (!original) { draw.setMode("polygon"); return { draw }; }
  // Terra Draw edits one exterior ring per feature. Compose holes and MultiPolygons at save.
  const polygons = original.type === "Polygon" ? [original.coordinates] : original.coordinates;
  const ids = polygons.map((polygon) => polygon.map((ring) => {
    const id = crypto.randomUUID();
    const [result] = draw.addFeatures([{ type: "Feature", id, geometry: { type: "Polygon", coordinates: [ring] }, properties: { mode: "polygon" } }]);
    if (!result.valid) { draw.stop(); throw new Error("ไม่สามารถแก้ขอบแปลงนี้ได้"); }
    return id;
  }));
  draw.setMode("select");
  draw.selectFeature(ids[0][0]);
  function readRing(id: string): Position[] {
    const result = draw.getSnapshotFeature(id)?.geometry;
    if (result?.type !== "Polygon") throw new Error("อ่านขอบแปลงไม่ได้");
    return result.coordinates[0];
  }
  return {
    draw,
    rings: ids.flatMap((polygon, i) => polygon.map((id, j) => ({ id, label: `ส่วนที่ ${i + 1} · ${j ? 'วงด้านใน ' + j : 'ขอบนอก'}` }))),
    geometry: (): PlotGeometry => original.type === "Polygon"
      ? { type: "Polygon", coordinates: ids[0].map(readRing) }
      : { type: "MultiPolygon", coordinates: ids.map((polygon) => polygon.map(readRing)) },
  };
}
