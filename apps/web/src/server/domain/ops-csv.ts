import Papa from "papaparse";
import { uploadLimit } from "@/shared/operations";
import { invalid } from "./context";
import { RequestError } from "../http";

export function csvRows(input: string, required: readonly string[], optional: readonly string[] = []) {
  if (Buffer.byteLength(input) > uploadLimit) throw new RequestError(413, "ไฟล์ต้องไม่เกิน 4 MB");
  const { data, errors } = Papa.parse<string[]>(input, { delimiter: ",", skipEmptyLines: "greedy", preview: 20_002 });
  if (data.length > 20_001) throw new RequestError(413, "CSV ต้องมีไม่เกิน 20,000 แถวข้อมูล");
  const header = data.shift()?.map((field) => field.trim()) ?? [];
  if (errors.some(({ row }) => row === 0) || new Set(header).size !== header.length
    || !required.every((field) => header.includes(field)) || !header.every((field) => required.includes(field) || optional.includes(field))) {
    throw invalid("หัวคอลัมน์ CSV ไม่ตรงกับเทมเพลต");
  }
  if (!data.length) throw invalid("CSV ไม่มีแถวข้อมูล");
  const errorsByRow = new Set(errors.map(({ row }) => row));
  return data.map((cells, index) => {
    const row = index + 2;
    if (cells.length !== header.length || errorsByRow.has(index + 1)) return { row, error: "จำนวนคอลัมน์หรือรูปแบบ CSV ไม่ถูกต้อง" };
    return { row, fields: Object.fromEntries(header.map((key, i) => [key, cells[i].trim()])) };
  });
}
