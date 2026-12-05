/** Định dạng ngày giờ (Asia/Ho_Chi_Minh), tiền tệ, mã hiển thị, SĐT & StatusChip (icon + màu + chữ) — 5.2 §2.3, §12.2, §12.5 */

export const CLINIC_TZ = "Asia/Ho_Chi_Minh";
export const VND = new Intl.NumberFormat("vi-VN");

const dtfDateParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: CLINIC_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dtfTimeParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: CLINIC_TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const dtfWeekday = new Intl.DateTimeFormat("en-US", {
  timeZone: CLINIC_TZ,
  weekday: "short",
});

const WEEKDAY_VI = { Sun: "CN", Mon: "T2", Tue: "T3", Wed: "T4", Thu: "T5", Fri: "T6", Sat: "T7" };

function toDate(d) {
  if (!d) return null;
  if (d instanceof Date) return Number.isNaN(d.getTime()) ? null : d;
  const s = String(d).trim();
  // Chuỗi ngày thuần YYYY-MM-DD -> gắn +07:00 để không bị lệch múi giờ UTC
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const x = new Date(`${s}T00:00:00+07:00`);
    return Number.isNaN(x.getTime()) ? null : x;
  }
  const x = new Date(s);
  return Number.isNaN(x.getTime()) ? null : x;
}

export function money(n) {
  return VND.format(Math.round(Number(n) || 0)) + " ₫";
}

export function moneyRef(n) {
  return `${money(n)} <span class="small muted">(Giá tham khảo, thanh toán tại phòng khám)</span>`;
}

export function pad(n) {
  return String(n).padStart(2, "0");
}

/** YYYY-MM-DD cố định theo múi giờ Asia/Ho_Chi_Minh */
export function dateKey(d) {
  const x = toDate(d);
  if (!x) return "";
  const parts = Object.fromEntries(dtfDateParts.formatToParts(x).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** dd/MM/yyyy cố định theo múi giờ Asia/Ho_Chi_Minh */
export function fmtDate(d) {
  const x = toDate(d);
  if (!x) return "—";
  const parts = Object.fromEntries(dtfDateParts.formatToParts(x).map((p) => [p.type, p.value]));
  return `${parts.day}/${parts.month}/${parts.year}`;
}

/** HH:mm 24h cố định theo múi giờ Asia/Ho_Chi_Minh */
export function fmtTime(d) {
  const x = toDate(d);
  if (!x) return "—";
  const parts = Object.fromEntries(dtfTimeParts.formatToParts(x).map((p) => [p.type, p.value]));
  const h = parts.hour === "24" ? "00" : parts.hour;
  return `${h}:${parts.minute}`;
}

export function fmtDateTime(d) {
  const x = toDate(d);
  if (!x) return "—";
  return `${fmtDate(x)} ${fmtTime(x)}`;
}

export function fmtRange(start, durationMin) {
  const x = toDate(start);
  if (!x) return "—";
  const end = new Date(x.getTime() + (Number(durationMin) || 0) * 60000);
  return `${fmtTime(x)}–${fmtTime(end)}`;
}

export function weekday(d) {
  const x = toDate(d);
  if (!x) return "";
  return WEEKDAY_VI[dtfWeekday.format(x)] || "";
}

/** "Còn 2 giờ 15 phút" | "Còn 42 phút" | "Đã quá hạn 1 giờ" (làm tròn theo phút) */
export function countdown(target, now = Date.now()) {
  const x = toDate(target);
  if (!x) return "—";
  const ms = x.getTime() - now;
  const abs = Math.abs(ms);
  const mins = Math.floor(abs / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  let text;
  if (h >= 24) text = `${Math.floor(h / 24)} ngày ${h % 24} giờ`;
  else if (h > 0) text = m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
  else text = `${m} phút`;
  return ms < 0 ? `Đã quá hạn ${text}` : `Còn ${text}`;
}

/** Che SĐT dạng 0912 *** 678 ở nơi không cần hiện đầy đủ (5.2 nguyên tắc UX #7) */
export function shortPhone(p) {
  const s = String(p || "").replace(/\s+/g, "");
  if (s.length < 7) return s || "—";
  return `${s.slice(0, 4)} *** ${s.slice(-3)}`;
}

export function fmtPatientCode(id) {
  if (!id) return "—";
  const s = String(id);
  return s.startsWith("BN-") ? s : `BN-${s.padStart(6, "0")}`;
}

export function fmtTaskCode(id) {
  if (!id) return "—";
  const s = String(id);
  return s.startsWith("CT-") ? s : `CT-${s.padStart(6, "0")}`;
}

export function fmtComplaintCode(id) {
  if (!id) return "—";
  const s = String(id);
  return s.startsWith("KN-") ? s : `KN-${s.padStart(6, "0")}`;
}

export function fmtApptCode(id, date) {
  if (!id) return "—";
  const s = String(id);
  if (s.startsWith("LH-")) return s;
  const yr = (toDate(date) || new Date()).getFullYear();
  return `LH-${yr}-${s.padStart(6, "0")}`;
}

/** 6 trạng thái lịch hẹn chuẩn 5.2 §12.2: cùng nhãn, cùng màu, cùng icon ở cả 2 cổng */
export const STATUS = {
  PENDING: { label: "Chờ xác nhận", cls: "pending", icon: "⏳", note: "Lễ tân sẽ xác nhận trước hạn giữ chỗ." },
  CONFIRMED: { label: "Đã xác nhận", cls: "confirmed", icon: "✓", note: "Vui lòng đến trước 10 phút." },
  CHECKED_IN: { label: "Đã đến", cls: "checked", icon: "●", note: "Đã tiếp nhận, vui lòng chờ gọi tên." },
  COMPLETED: { label: "Đã hoàn tất", cls: "done", icon: "✔", note: "Buổi khám đã hoàn tất." },
  CANCELLED: { label: "Đã hủy", cls: "cancelled", icon: "✕", note: "Khung giờ đã được giải phóng." },
  NO_SHOW: { label: "Không đến", cls: "noshow", icon: "!", note: "Không ghi nhận khách đến." },
};

export const CARE_STATUS = {
  WAITING: { label: "Chờ chăm sóc", cls: "pending", icon: "⏳" },
  IN_PROGRESS: { label: "Đang xử lý", cls: "confirmed", icon: "▶" },
  NEED_SPECIALIST: { label: "Cần hỗ trợ chuyên môn", cls: "noshow", icon: "🩺" },
  NEEDS_MEDICAL: { label: "Cần hỗ trợ chuyên môn", cls: "noshow", icon: "🩺" },
  CLOSED: { label: "Đã đóng", cls: "done", icon: "✔" },
};

export const COMPLAINT_STATUS = {
  OPEN: { label: "Mở", cls: "noshow", icon: "!" },
  IN_PROGRESS: { label: "Đang xử lý", cls: "confirmed", icon: "▶" },
  WAITING_RESPONSE: { label: "Chờ phản hồi", cls: "pending", icon: "⏳" },
  CLOSED: { label: "Đóng", cls: "done", icon: "✔" },
};

export const SOURCE = {
  CUSTOMER: "Khách tự đặt",
  ONLINE: "Khách tự đặt",
  RECEPTION: "Lễ tân",
  PHONE: "Điện thoại",
  SOCIAL: "MXH",
  WALK_IN: "Vãng lai",
  EMERGENCY: "Cấp cứu",
  FOLLOW_UP: "Tái khám",
};

export const ROLE_LABEL = {
  MANAGER: "Quản lý phòng khám",
  RECEPTIONIST: "Lễ tân",
  DOCTOR: "Bác sĩ",
  CUSTOMER: "Khách hàng",
};

export function statusMeta(code) {
  return STATUS[code] || { label: code || "—", cls: "cancelled", icon: "•", note: "" };
}

export function statusTag(code) {
  const m = statusMeta(code);
  return `<span class="tag ${m.cls}" title="${m.note}"><span class="tag-ico" aria-hidden="true">${m.icon}</span>${m.label}</span>`;
}

export function careStatusTag(code) {
  const m = CARE_STATUS[code] || { label: code || "—", cls: "cancelled", icon: "•" };
  return `<span class="tag ${m.cls}"><span class="tag-ico" aria-hidden="true">${m.icon}</span>${m.label}</span>`;
}

export function complaintStatusTag(code) {
  const m = COMPLAINT_STATUS[code] || { label: code || "—", cls: "cancelled", icon: "•" };
  return `<span class="tag ${m.cls}"><span class="tag-ico" aria-hidden="true">${m.icon}</span>${m.label}</span>`;
}

export function sourceLabel(code) {
  return SOURCE[code] || code || "—";
}

export function roleLabel(code) {
  return ROLE_LABEL[code] || code || "—";
}

export const MIN_BOOKING_MS = 4 * 3600 * 1000; // quy tắc đổi/hủy trước 4 giờ
export const HOLD_MINUTES = 30;
