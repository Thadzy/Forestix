export const defaultNdviDrop = 0.2;

export type ImageryMonth = {
  month: string;
  imageId?: string;
  date?: string;
  cloud?: number;
  reason?: "no_scene" | "cloud" | "no_pixels" | "no_data";
};

export type ImageryComparison = {
  threshold: number;
  before: ImageryMonth;
  after: ImageryMonth;
  grid: { width: number; height: number; outline: string };
  change: { path: string; changed: number; changedPercent: number | null; coveragePercent: number | null } | null;
};

// The service applies an NDVI threshold per pixel. Any qualifying area can be reviewed.
export function hasReviewableChange(change?: ImageryComparison["change"]) {
  return (change?.changedPercent ?? 0) > 0;
}
