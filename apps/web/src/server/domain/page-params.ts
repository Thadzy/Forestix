import { z } from "zod";
import { RequestError } from "../http";

export const opsParams = (search: Record<string, string | string[] | undefined>) =>
  Object.fromEntries(Object.entries(search).map(([key, value]) => [key, typeof value === "string" && value.trim() ? value : undefined]));

export const uuid = (value: unknown) => z.uuid().safeParse(value).data;

export function parseFields<K extends string>(schema: { shape: Record<K, z.ZodType> }, search: Record<string, string | undefined>, keys: K[]) {
  return Object.fromEntries(keys.map((key) => [key, schema.shape[key].safeParse(search[key]).success ? search[key] : undefined])) as
    Partial<Record<K, string>>;
}

export function optionalRecord(error: unknown) {
  if (error instanceof RequestError && error.status === 404) return undefined;
  throw error;
}
