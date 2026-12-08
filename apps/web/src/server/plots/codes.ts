const districts: Readonly<Record<string, string>> = {
  "mueang nan": "MN", "เมืองน่าน": "MN",
  "mae charim": "MC", "แม่จริม": "MC",
  "ban luang": "BL", "บ้านหลวง": "BL",
  "na noi": "NN", "นาน้อย": "NN",
  pua: "PUA", "ปัว": "PUA",
  "tha wang pha": "TWP", "ท่าวังผา": "TWP",
  "wiang sa": "WS", "เวียงสา": "WS",
  "thung chang": "TC", "ทุ่งช้าง": "TC",
  "chiang klang": "CK", "เชียงกลาง": "CK",
  "na muen": "NM", "นาหมื่น": "NM",
  "santi suk": "SS", "สันติสุข": "SS",
  "bo kluea": "BK", "บ่อเกลือ": "BK",
  "song khwae": "SK", "สองแคว": "SK",
  "phu phiang": "PP", "ภูเพียง": "PP",
  "chaloem phra kiat": "CPK", "เฉลิมพระเกียรติ": "CPK",
};

export const publicPlotCode = /^(?:NAN-[A-Z]{2,3}|PLT)-[0-9]{4}$/;
export function districtPrefix(district: string, outsideNan = false) {
  if (outsideNan) return "PLT-";
  const name = district.trim().toLowerCase().replace(/^อำเภอ/, "").trim();
  return "NAN-" + (Object.hasOwn(districts, name) ? districts[name] : "UNK") + "-";
}

export function plotCodeAllocator(existing: Iterable<string>) {
  const next = new Map<string, number>();
  for (const code of existing) {
    if (!publicPlotCode.test(code)) continue;
    const prefix = code.slice(0, -4);
    next.set(prefix, Math.max(next.get(prefix) ?? 1, Number(code.slice(-4)) + 1));
  }
  return (district: string, outsideNan = false) => {
    const prefix = districtPrefix(district, outsideNan);
    const index = next.get(prefix) ?? 1;
    if (index > 9999) return null;
    next.set(prefix, index + 1);
    return prefix + String(index).padStart(4, "0");
  };
}
