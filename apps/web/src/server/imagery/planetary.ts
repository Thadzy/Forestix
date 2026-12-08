import { z } from "zod";
import { limit } from "../auth/rate-limit";
import { RequestError } from "../http";
import { ndviFromBands, type Grid } from "./grid";

const origin = "https://planetarycomputer.microsoft.com";
const collection = "sentinel-2-l2a";
const searchPath = "/api/stac/v1/search";
const cloudLimit = 80;
export const maxImageBytes = 1_000_000;
export type Scene = { id: string; date: string; cloud: number; baseline: number };
type Bbox = Readonly<Grid["bbox"]>;

const itemSchema = z.object({
  id: z.string().regex(/^S2[A-Z]_MSIL2A_[A-Z0-9_]+$/),
  properties: z.object({
    datetime: z.iso.datetime(),
    "eo:cloud_cover": z.number().min(0).max(100),
    "s2:processing_baseline": z.coerce.number().positive(),
  }),
  assets: z.object({ B04: z.object({}), B03: z.object({}), B02: z.object({}), B08: z.object({}), SCL: z.object({}) }),
});
const searchSchema = z.object({
  features: z.array(z.unknown()),
  links: z.array(z.object({ rel: z.string(), href: z.url(), method: z.string().optional() })).default([]),
});

export function rankScenes(scenes: readonly Scene[]) {
  return scenes.filter((scene) => scene.cloud <= cloudLimit).sort((a, b) =>
    a.cloud - b.cloud || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

async function get(url: URL, signal: AbortSignal) {
  signal.throwIfAborted();
  limit("imagery-provider:requests", 180);
  const response = await fetch(url, { signal, cache: "no-store", redirect: "error" });
  if (!response.ok) {
    if (response.status === 429) throw new RequestError(503, "แหล่งภาพดาวเทียมจำกัดการเรียกใช้ กรุณาลองอีกครั้งภายหลัง");
    throw new Error("Planetary Computer HTTP " + response.status);
  }
  return response;
}

function searchUrl(bbox: Bbox, datetime: string, options: Record<string, string> = {}) {
  const url = new URL(searchPath, origin);
  url.search = new URLSearchParams({ collections: collection, bbox: bbox.join(","), datetime, limit: "100", ...options }).toString();
  return url;
}

export async function latestCatalogMonthBefore(bbox: Bbox, month: string, signal: AbortSignal) {
  const upper = new Date(Date.parse(month + "-01T00:00:00Z") - 1).toISOString();
  if (upper < "2015-06-01") return undefined;
  const url = searchUrl(bbox, "2015-06-01T00:00:00Z/" + upper, {
    limit: "1", sortby: "-datetime", query: JSON.stringify({ "eo:cloud_cover": { lte: cloudLimit } }),
  });
  const { features } = searchSchema.parse(await (await get(url, signal)).json());
  if (features.length) return itemSchema.parse(features[0]).properties.datetime.slice(0, 7);
}

export async function searchScenes(bbox: Bbox, month: string, signal: AbortSignal) {
  const start = new Date(month + "-01T00:00:00Z");
  const end = new Date(+start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const last = new Date(+end - 1);
  const search = searchUrl(bbox, start.toISOString() + "/" + last.toISOString());
  const scenes: Scene[] = [];
  let url: URL | undefined = search;
  let pages = 0;
  while (url) {
    if (++pages > 10) throw new Error("Planetary Computer search exceeded the page limit");
    const result = searchSchema.parse(await (await get(url, signal)).json());
    for (const item of result.features) {
      const { id, properties } = itemSchema.parse(item);
      scenes.push({ id, date: properties.datetime, cloud: properties["eo:cloud_cover"], baseline: properties["s2:processing_baseline"] });
    }
    const next = result.links.find(({ rel }) => rel === "next");
    url = next ? new URL(next.href) : undefined;
    if (url && (url.origin !== origin || url.pathname !== searchPath || (next?.method && next.method !== "GET"))) {
      throw new Error("Unsupported Planetary Computer pagination link");
    }
  }
  return scenes;
}

function cropUrl(grid: Grid, scene: Scene, format: "png" | "npy", assets: string[]) {
  const url = new URL("/api/data/v1/item/bbox/" + grid.bbox.join(",") + "/" + grid.width + "x" + grid.height + "." + format, origin);
  // The public item endpoint resolves and signs its Azure assets itself.
  url.search = new URLSearchParams({
    collection, item: scene.id, dst_crs: "EPSG:4326", nodata: "0",
    ...(format === "png" ? { rescale: scene.baseline >= 4 ? "1000,4500" : "0,3500" } : {}),
  }).toString();
  for (const asset of assets) url.searchParams.append("assets", asset);
  return url;
}

async function boundedBytes(response: Response, limit: number) {
  if (!response.body || Number(response.headers.get("content-length")) >= limit) throw new Error("Invalid raster size");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size >= limit) {
        await reader.cancel();
        throw new Error("Raster exceeds size limit");
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally { reader.releaseLock(); }
}

function decodeNpy(bytes: Buffer, { width, height }: Grid) {
  // Data API returns C-order uint16 planes B04, B08, SCL and the validity mask.
  if (bytes.length < 10 || bytes[0] !== 0x93 || bytes.toString("ascii", 1, 6) !== "NUMPY" || bytes[6] !== 1 || bytes[7] !== 0) {
    throw new Error("Unsupported NPY header");
  }
  const offset = 10 + bytes.readUInt16LE(8);
  const header = bytes.toString("ascii", 10, offset);
  const count = width * height;
  if (!/'descr': '<u2'/.test(header) || !/'fortran_order': False/.test(header) ||
      !header.includes("'shape': (4, " + height + ", " + width + ")") || bytes.length !== offset + count * 8) {
    throw new Error("Unexpected Sentinel raster shape");
  }
  return [0, 1, 2, 3].map((band) => Uint16Array.from({ length: count }, (_, i) =>
    bytes.readUInt16LE(offset + (band * count + i) * 2)));
}

export async function cropNdvi(grid: Grid, scene: Scene, signal: AbortSignal) {
  const bytes = await boundedBytes(await get(cropUrl(grid, scene, "npy", ["B04", "B08", "SCL"]), signal), maxImageBytes);
  const [red, nir, scl, mask] = decodeNpy(bytes, grid);
  return { values: ndviFromBands(red, nir, scl, mask, scene.baseline), scl };
}

export async function cropRgb(grid: Grid, scene: Scene, signal: AbortSignal) {
  const bytes = await boundedBytes(await get(cropUrl(grid, scene, "png", ["B04", "B03", "B02"]), signal), maxImageBytes);
  if (bytes.length < 24 || bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a" ||
      bytes.readUInt32BE(16) !== grid.width || bytes.readUInt32BE(20) !== grid.height) throw new Error("Unexpected Sentinel PNG");
  return bytes;
}
