const thaiDateOptions = {
  timeZone: "Asia/Bangkok",
  day: "numeric",
  month: "short",
  year: "numeric",
} as const;

const thaiDate = new Intl.DateTimeFormat("th-TH-u-ca-buddhist-nu-latn", thaiDateOptions);
const thaiMonth = new Intl.DateTimeFormat("th-TH-u-ca-buddhist-nu-latn", {
  timeZone: thaiDateOptions.timeZone, month: thaiDateOptions.month, year: thaiDateOptions.year,
});
const thaiDateTime = new Intl.DateTimeFormat("th-TH-u-ca-buddhist-nu-latn", {
  ...thaiDateOptions, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function format(value: Date | string | null | undefined, formatter: Intl.DateTimeFormat) {
  const date = typeof value === "string" ? new Date(value) : value;
  return date && Number.isFinite(date.getTime()) ? formatter.format(date) : "ไม่มีข้อมูล";
}

export const dateOnly = (value?: Date | string | null) => format(value, thaiDate);
export const dateMonth = (value?: Date | string | null) => format(value, thaiMonth);
export const dateTime = (value?: Date | string | null) => format(value, thaiDateTime);
