import { z } from "zod";
import { uploadLimit } from "../../shared/operations";
import { photoTypes } from "../../shared/review";
import { RequestError } from "../http";

const signatures = { "image/jpeg": Buffer.from([255, 216, 255]), "image/png": Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) };

export async function visitPhoto(file: File | null) {
  if (!file || (!file.name && !file.size)) return null;
  if (file.size > uploadLimit) throw new RequestError(413, "รูปต้องมีขนาดไม่เกิน 4 MB");
  const type = z.enum(photoTypes).safeParse(file.type);
  if (!type.success) throw new RequestError(415, "แนบรูป JPG หรือ PNG เท่านั้น");
  const bytes = Buffer.from(await file.arrayBuffer());
  const signature = signatures[type.data];
  if (!bytes.subarray(0, signature.length).equals(signature)) {
    throw new RequestError(415, "ชนิดไฟล์รูปไม่ตรงกับข้อมูลในไฟล์");
  }
  return { contentType: type.data, bytes, byteSize: bytes.length };
}
