"use client";

import { FileUp, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { FeatureCollection } from "geojson";
import type { PlotGeometry } from "@/shared/domain";
import { quantity, percent } from "@/shared/monitoring";
import { plotGeometry } from "@/server/geo/geometry";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { api, json, message, UiError } from "./api";
import { BusyButton } from "./feedback";

export type FarmOption = { id: string; code: string; name: string };
export type GeometryWarning = { plotCode: string; squareMeters: number; percentA: number };
import { outsideNanWarning } from "@/shared/monitoring";

type Draft = { geometry: PlotGeometry; areaRai: number; outsideNan: boolean; overlaps: GeometryWarning[]; edit?: { id: string; version: number } };

export function PlotForm({ draft, close, farmers, seasons, seasonId, districts, onSave }: {
  draft: Draft; close: () => void; farmers: FarmOption[]; seasons: FarmOption[]; seasonId?: string; districts: string[];
  onSave: (plot: { id: string; code: string }, overlaps: GeometryWarning[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const edit = draft.edit;
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}><DialogContent>
    <DialogTitle>{edit ? "บันทึกขอบแปลง" : "ลงทะเบียนแปลงใหม่"}</DialogTitle>
    <DialogDescription>พื้นที่ <span className="mono">{quantity(draft.areaRai)}</span> ไร่ {edit && "· ระบบจะเก็บขอบเดิมไว้ในประวัติ"}</DialogDescription>
    {draft.outsideNan && <p className="work-warning">{outsideNanWarning}</p>}
    <OverlapWarnings overlaps={draft.overlaps} />
    <form className="work-form" onSubmit={async (event) => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      setBusy(true);
      setError("");
      try {
        const result = await api<{ plot: { id: string; code: string }; overlaps: GeometryWarning[] }>(edit ? "/api/plots/" + edit.id : "/api/plots",
          json(edit ? "PATCH" : "POST", { ...fields, seasonId: fields.seasonId || undefined, expectedVersion: edit?.version, geometry: draft.geometry }));
        onSave(result.plot, result.overlaps);
      } catch (fault) { setError(message(fault)); }
      finally { setBusy(false); }
    }}>
      {!edit && <>
        <label>ชื่อแปลง<input className="field" name="name" required maxLength={150} /></label>
        <label>เกษตรกร<select className="field" name="farmerId" required defaultValue=""><option value="">เลือกเกษตรกร</option>
          {farmers.map((row) => <option key={row.id} value={row.id}>{row.code} · {row.name}</option>)}
        </select></label>
        <div className="work-form-grid"><label>อำเภอ<input className="field" name="district" list="plot-districts" required maxLength={100} />
          <datalist id="plot-districts">{districts.map((name) => <option key={name} value={name} />)}</datalist></label>
          <label>ฤดูกาล<select className="field" name="seasonId" defaultValue={seasonId ?? ""} required={!!seasons.length} disabled={!seasons.length}>
            <option value="">เลือกฤดูกาล</option>{seasons.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select></label></div>
      </>}
      <label>เหตุผล<textarea className="field" name="reason" rows={2} minLength={3} maxLength={1000} required defaultValue={edit ? "" : "ลงทะเบียนแปลงใหม่"} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="work-actions"><BusyButton busy={busy} type="submit">{edit ? "บันทึกขอบแปลง" : "ลงทะเบียน"}</BusyButton>
        <Button type="button" variant="outline" disabled={busy} onClick={close}>ยกเลิก</Button></div>
    </form>
  </DialogContent></Dialog>;
}

export function OverlapWarnings({ overlaps }: { overlaps: GeometryWarning[] }) {
  if (!overlaps.length) return null;
  return <div className="work-warning"><TriangleAlert aria-hidden="true" size={16} /><div><strong>พบพื้นที่ทับซ้อน {quantity(overlaps.length, 0)} แปลง</strong>
    <ul>{overlaps.map((row) => <li key={row.plotCode}><code>{row.plotCode}</code> · {quantity(row.squareMeters / 1600)} ไร่ ({percent(row.percentA)})</li>)}</ul>
  </div></div>;
}

type Preview = { total: number; valid: number; invalid: number; outsideNan: number; errors: { row: number; error: string }[];
  preview: { row: number; code?: string; district?: string; error?: string; warning?: string }[] };

export function UploadForm({ close, showGeometries, onImport }: {
  close: () => void; showGeometries: (geometries: PlotGeometry[]) => void; onImport: (count: number, job: string) => void;
}) {
  const [input, setInput] = useState<{ filename: string; collection: FeatureCollection }>();
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [reviewMap, setReviewMap] = useState(false);
  const [error, setError] = useState("");
  async function load(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    setInput(undefined);
    setPreview(undefined);
    showGeometries([]);
    setError("");
    try {
      if (file.size > 4_000_000) throw new UiError("ไฟล์ต้องไม่เกิน 4 MB");
      let collection: FeatureCollection;
      try { collection = JSON.parse((await file.text()).replace(/^\uFEFF/, "")); }
      catch { throw new UiError("อ่านไฟล์ GeoJSON ไม่ได้"); }
      if (collection?.type !== "FeatureCollection" || !Array.isArray(collection.features) || !collection.features.length) {
        throw new UiError("ไฟล์ต้องเป็น GeoJSON FeatureCollection ที่มีอย่างน้อยหนึ่งแปลง");
      }
      const payload = { filename: file.name, collection };
      const options = json("POST", { ...payload, mode: "preview" });
      if (new TextEncoder().encode(options.body as string).byteLength > 4_000_000) throw new UiError("ข้อมูลรวมต้องไม่เกิน 4 MB");
      const result = await api<Preview>("/api/plots/import", options);
      const errors = new Set(result.errors.map(({ row }) => row));
      const geometries = collection.features.flatMap((row, index) => {
        if (errors.has(index + 1)) return [];
        const parsed = plotGeometry.safeParse(row.geometry);
        return parsed.success ? [parsed.data] : [];
      });
      setInput(payload);
      setPreview(result);
      showGeometries(geometries);
    } catch (fault) { setError(message(fault)); }
    finally { setBusy(false); }
  }
  if (reviewMap) return <aside className="map-import-preview" aria-label="ตัวอย่างขอบแปลง">
    <span>{quantity(preview?.valid, 0)} แปลงในตัวอย่าง</span><Button onClick={() => setReviewMap(false)}>กลับไปตรวจไฟล์</Button>
  </aside>;
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}><DialogContent className="upload-dialog">
    <DialogTitle>อัปโหลด GeoJSON</DialogTitle>
    <DialogDescription>ตรวจผลรายแถวและดูขอบแปลงบนแผนที่ก่อนนำเข้า</DialogDescription>
    <div className="work-form">
      <div className="file-drop" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void load(event.dataTransfer.files[0]); }}>
        <FileUp aria-hidden="true" size={24} /><label>ลากไฟล์มาวาง หรือเลือกไฟล์<input type="file" disabled={busy}
          accept=".geojson,.json,application/geo+json,application/json" onChange={(event) => { void load(event.target.files?.[0]); event.target.value = ""; }} /></label>
        <small>GeoJSON Polygon หรือ MultiPolygon · สูงสุด 4 MB</small><a className="work-link" href="/plots-template.geojson" download>ดาวน์โหลดไฟล์ตัวอย่าง</a>
      </div>
      {error && <p role="alert" className="form-error">{error}</p>}
      {preview && <><p><strong>{input?.filename}</strong> · ผ่าน {quantity(preview.valid, 0)} · ต้องแก้ {quantity(preview.invalid, 0)}</p>
        {preview.outsideNan > 0 && <p className="work-warning">{outsideNanWarning} · {quantity(preview.outsideNan, 0)} แปลง</p>}
        <div className="inline-table"><table><thead><tr><th>แถว</th><th>Plot ID</th><th>ผลตรวจ</th></tr></thead><tbody>
          {[...preview.preview, ...preview.errors.filter(({ row }) => row > preview.preview.length)].map((row) => <tr key={row.row}>
            <td className="mono">{row.row}</td><td className="mono">{"code" in row ? row.code ?? "–" : "–"}</td>
            <td className={row.error ? "form-error" : undefined}>{row.error ?? ("warning" in row ? row.warning : undefined) ?? "ผ่าน"}</td>
          </tr>)}
        </tbody></table></div>
        {preview.total > preview.preview.length && <small>แสดง {preview.preview.length} แถวแรกและรายการที่ต้องแก้ทั้งหมด</small>}
      </>}
      <div className="work-actions">
        <BusyButton busy={busy} disabled={!preview?.valid} onClick={async () => {
          if (!input) return;
          setBusy(true);
          setError("");
          try {
            const result = await api<{ inserted: number; jobId: string; invalid: number }>("/api/plots/import", json("POST", { ...input, mode: "commit" }));
            onImport(result.inserted, result.jobId);
          } catch (fault) { setError(message(fault)); }
          finally { setBusy(false); }
        }}>นำเข้าแถวที่ผ่าน</BusyButton>
        {preview && <Button variant="outline" disabled={busy || !preview.valid} onClick={() => setReviewMap(true)}>ดูบนแผนที่</Button>}
      </div>
    </div>
  </DialogContent></Dialog>;
}
