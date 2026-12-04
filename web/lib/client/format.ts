/** The API sends ISO UTC strings; every screen shows Thai time. */
const TZ = "Asia/Bangkok";
const dateTime = new Intl.DateTimeFormat("th-TH", { timeZone: TZ, day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const time = new Intl.DateTimeFormat("th-TH", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("th-TH", { timeZone: TZ, day: "numeric", month: "short" });

export const fmtDateTime = (iso: string) => `${dateTime.format(new Date(iso))} น.`;
export const fmtTime = (iso: string) => `${time.format(new Date(iso))} น.`;

/** Today → "14:05 น.", older → "3 ธ.ค. 14:05 น." (for chat lines). */
export function fmtWhen(iso: string) {
  const d = new Date(iso);
  return day.format(d) === day.format(new Date()) ? fmtTime(iso) : `${day.format(d)} ${fmtTime(iso)}`;
}

/** Join codes are 8 characters; show them as ABCD-EFGH (the server ignores the dash). */
export const fmtCode = (code: string) => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

/** Value for <input type="datetime-local"> in the browser's own time. */
export function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
