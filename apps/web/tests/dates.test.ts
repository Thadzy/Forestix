import { describe, expect, it } from "vitest";
import { dateMonth, dateOnly, dateTime } from "@/shared/dates";
import { day } from "@/shared/monitoring";

describe("Thai display dates", () => {
  it("uses Buddhist years and short Thai months for calendar dates and timestamps", () => {
    expect(dateOnly("2026-12-11")).toBe("11 ธ.ค. 2569");
    expect(dateMonth("2026-12")).toBe("ธ.ค. 2569");
    expect(dateTime(new Date("2026-12-11T16:12:00Z"))).toBe("11 ธ.ค. 2569 23:12");
  });

  it("rolls the calendar over at midnight in Bangkok and uses a 24-hour clock", () => {
    expect(dateTime("2026-12-31T16:59:59Z")).toBe("31 ธ.ค. 2569 23:59");
    expect(dateTime("2026-12-31T17:00:00Z")).toBe("1 ม.ค. 2570 00:00");
    expect(dateOnly("2026-12-31T17:00:00Z")).toBe("1 ม.ค. 2570");
    expect(dateTime("2026-12-31T23:59:00Z")).toBe("1 ม.ค. 2570 06:59");
    expect(dateTime("2027-01-01T00:00:00Z")).toBe("1 ม.ค. 2570 07:00");
  });

  it("keeps machine calendar dates and handles missing display dates", () => {
    expect(day("2026-12-31T17:00:00Z")).toBe("2027-01-01");
    expect(dateOnly(null)).toBe("ไม่มีข้อมูล");
    expect(dateTime("invalid")).toBe("ไม่มีข้อมูล");
  });
});
