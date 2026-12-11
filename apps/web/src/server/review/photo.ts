import { z } from "zod";
import sharp from "sharp";
import { uploadLimit } from "../../shared/operations";
import { photoTypes } from "../../shared/review";
import { RequestError } from "../http";

const signatures = { "image/jpeg": Buffer.from([255, 216, 255]), "image/png": Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) };
const maxPixels = 40_000_000;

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
  let sanitized: Buffer;
  try {
    // metadata() reads headers. Reading the pixels forces a full decode with warnings treated as errors.
    const { width, height } = await sharp(bytes, { limitInputPixels: false }).metadata();
    if (width * height > maxPixels) throw new RequestError(413, "รูปต้องมีความละเอียดไม่เกิน 40 ล้านพิกเซล");
    // Re-encode from pixels only so neither EXIF nor the original print density is carried over.
    const { data, info: { width: pixelWidth, height: pixelHeight, channels } } = await sharp(bytes, {
      limitInputPixels: maxPixels, failOn: "warning",
    }).autoOrient().raw().toBuffer({ resolveWithObject: true });
    const image = sharp(data, { raw: { width: pixelWidth, height: pixelHeight, channels } });
    sanitized = await (type.data === "image/jpeg" ? image.jpeg() : image.png({ compressionLevel: 9 })).toBuffer();
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(415, "เปิดไฟล์รูปไม่ได้ กรุณาเลือกรูป JPG หรือ PNG ที่สมบูรณ์");
  }
  if (sanitized.length > uploadLimit) throw new RequestError(413, "รูปหลังประมวลผลเกิน 4 MB กรุณาลดความละเอียด");
  return { contentType: type.data, bytes: sanitized, byteSize: sanitized.length };
}
