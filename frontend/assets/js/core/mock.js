/**
 * MockAdapter — mô phỏng REST API 5.3 bằng dữ liệu cục bộ (localStorage).
 * Dùng khi config.mode = "mock" để frontend chạy được trước khi backend 7.1 sẵn sàng.
 * Cùng shape request/response với API thật => đổi mode sang "live" không phải sửa màn hình.
 */
import { ApiError } from "./http.js";
import { dateKey, pad, HOLD_MINUTES } from "./format.js";

const DB_KEY = "qldapm_mock_72";
const DAY = 86400000;

const SERVICES = [
  { id: "S01", group: "Tổng quát", name: "Khám tổng quát & tư vấn", duration: 30, price: 150000 },
  { id: "S02", group: "Tổng quát", name: "Cạo vôi răng + đánh bóng", duration: 45, price: 400000 },
  { id: "S03", group: "Tiểu phẫu", name: "Nhổ răng khôn (1 răng)", duration: 60, price: 1500000 },
  { id: "S04", group: "Tiểu phẫu", name: "Cắt nướu / điều trị nha chu", duration: 60, price: 1200000 },
  { id: "S05", group: "Phục hình", name: "Trám răng thẩm mỹ", duration: 40, price: 500000 },
  { id: "S06", group: "Phục hình", name: "Bọc răng sứ (1 răng)", duration: 90, price: 3500000 },
  { id: "S07", group: "Liệu trình dài", name: "Niềng răng — khám & chụp phim", duration: 60, price: 800000 },
  { id: "S08", group: "Liệu trình dài", name: "Tẩy trắng răng", duration: 75, price: 2500000 },
];

const DOCTORS = [
  { id: "D01", name: "BS. Trần Minh", title: "Nha khoa tổng quát", active: true, leave: [] },
  { id: "D02", name: "BS. Lê Thu Hà", title: "Nha khoa thẩm mỹ", active: true, leave: [] },
  { id: "D03", name: "BS. Nguyễn Quốc Bảo", title: "Tiểu phẫu", active: true, leave: [] },
  { id: "D04", name: "BS. Phạm Anh", title: "Chỉnh nha", active: false, leave: [] },
];

const CHAIRS = ["GH1", "GH2", "GH3", "GH4"];

const STAFF = [
  { id: "U01", username: "letan01", password: "demo1234", name: "Nguyễn Thu Hằng", role: "RECEPTIONIST" },
  { id: "U02", username: "bacsi01", password: "demo1234", name: "Trần Minh", role: "DOCTOR" },
  { id: "U03", username: "quanly01", password: "demo1234", name: "Phạm Quốc Bảo", role: "MANAGER" },
];

function isoAt(dayOffset, h, m = 0) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

function seed() {
  let seq = 120;
  const nextCode = () => `LH-2026-${String(++seq).padStart(6, "0")}`;
  const appts = [];

  const add = (o) => appts.push({
    id: "A" + (1000 + appts.length),
    code: nextCode(),
    chairId: CHAIRS[appts.length % CHAIRS.length],
    status: "CONFIRMED",
    source: "CUSTOMER",
    isPriority: false,
    holdUntil: null,
    note: "",
    cancelReason: null,
    createdAt: new Date(Date.now() - 3600000).toISOString(),
    ...o,
  });

  // Hôm nay — để L1/L3 có dữ liệu
  add({ patientName: "Phạm Ngọc Diệp", phone: "0912345678", serviceIds: ["S01"], doctorId: "D01", start: isoAt(0, 8, 30), duration: 30, status: "CHECKED_IN", source: "CUSTOMER" });
  add({ patientName: "Vũ Hoàng Nam", phone: "0908111222", serviceIds: ["S02"], doctorId: "D01", start: isoAt(0, 9, 15), duration: 45, status: "CONFIRMED", source: "RECEPTION" });
  add({ patientName: "Đỗ Thị Mai", phone: "0937444555", serviceIds: ["S05"], doctorId: "D02", start: isoAt(0, 10, 30), duration: 40, status: "CONFIRMED", source: "CUSTOMER" });
  add({ patientName: "Khách vãng lai", phone: "0977333444", serviceIds: ["S01"], doctorId: "D03", start: isoAt(0, 13, 30), duration: 30, status: "CHECKED_IN", source: "WALK_IN" });
  add({ patientName: "Lý Gia Hân", phone: "0966555666", serviceIds: ["S06"], doctorId: "D02", start: isoAt(0, 15, 0), duration: 90, status: "CONFIRMED", source: "CUSTOMER" });
  add({ patientName: "Nguyễn Văn Tú", phone: "0911222333", serviceIds: ["S03"], doctorId: "D03", start: isoAt(0, 16, 30), duration: 60, status: "NO_SHOW", source: "CUSTOMER" });

  // Chờ duyệt — L1
  add({ patientName: "Trần Bảo Châu", phone: "0988777888", serviceIds: ["S01", "S02"], doctorId: null, start: isoAt(1, 9, 0), duration: 75, status: "PENDING", source: "CUSTOMER", holdUntil: new Date(Date.now() + 18 * 60000).toISOString() });
  add({ patientName: "Hoàng Minh Anh", phone: "0903111999", serviceIds: ["S07"], doctorId: null, start: isoAt(1, 14, 0), duration: 60, status: "PENDING", source: "CUSTOMER", holdUntil: new Date(Date.now() + 6 * 60000).toISOString() });
  add({ patientName: "Phan Thanh Tùng", phone: "0944222000", serviceIds: ["S05"], doctorId: "D01", start: isoAt(1, 10, 0), duration: 40, status: "PENDING", source: "CUSTOMER", holdUntil: new Date(Date.now() - 5 * 60000).toISOString(), chairId: "GH2" });

  // Sắp tới — K7 của khách 0912345678
  add({ patientName: "Phạm Ngọc Diệp", phone: "0912345678", serviceIds: ["S05"], doctorId: "D02", start: isoAt(2, 10, 0), duration: 40, status: "CONFIRMED", source: "CUSTOMER", chairId: "GH1" });
  add({ patientName: "Phạm Ngọc Diệp", phone: "0912345678", serviceIds: ["S02"], doctorId: "D01", start: isoAt(10, 15, 0), duration: 45, status: "PENDING", source: "CUSTOMER", holdUntil: new Date(Date.now() + 25 * 60000).toISOString(), chairId: "GH3" });

  // Đã qua — K7 tab Đã qua
  add({ patientName: "Phạm Ngọc Diệp", phone: "0912345678", serviceIds: ["S01"], doctorId: "D01", start: isoAt(-7, 9, 0), duration: 30, status: "COMPLETED", source: "CUSTOMER" });
  add({ patientName: "Phạm Ngọc Diệp", phone: "0912345678", serviceIds: ["S08"], doctorId: "D02", start: isoAt(-20, 14, 0), duration: 75, status: "CANCELLED", source: "CUSTOMER", cancelReason: "Khách bận đột xuất" });

  return { seq, appointments: appts, blacklist: ["0999888777"], otp: {}, version: 1, care: seedCare() };
}

function seedCare() {
  return {
    seq: 900,
    customers: [
      { customerId: "1", phone: "0900000001", blacklisted: false, patientNames: "Nguyễn Gia Bảo", optedOut: false },
      { customerId: "2", phone: "0900000002", blacklisted: false, patientNames: "Trần Thị Hạnh", optedOut: false },
      { customerId: "6", phone: "0900000006", blacklisted: true, patientNames: "", optedOut: true },
    ],
    tasks: [
      {
        taskId: "801", taskType: "POST_VISIT_CHECK", source: "SYSTEM", status: "WAITING",
        overdue: false, overdueMinutes: 0,
        scheduledAt: isoAt(-1, 16), visibleFrom: isoAt(-1, 16), slaDeadline: isoAt(1, 16),
        createdAt: isoAt(-1, 16), completedAt: null,
        resultNote: null, medicalRequestNote: null, medicalResponseNote: null,
        scenarioCategory: "MINOR_SURGERY", appointmentId: "1001", appointmentTime: isoAt(-1, 15),
        doctorId: "3", doctorName: "BS. Nguyễn Quốc Bảo",
        patientId: "101", patientName: "Nguyễn Gia Bảo", customerId: "1", phone: "0900000001",
        optedOut: false, assigneeId: null, assigneeName: null,
      },
      {
        taskId: "802", taskType: "RECALL", source: "SYSTEM", status: "WAITING",
        overdue: true, overdueMinutes: 240,
        scheduledAt: isoAt(-2, 9), visibleFrom: isoAt(-2, 9), slaDeadline: isoAt(0, 9),
        createdAt: isoAt(-9, 9), completedAt: null,
        resultNote: null, medicalRequestNote: null, medicalResponseNote: null,
        scenarioCategory: "GENERAL", appointmentId: "1002", appointmentTime: isoAt(-9, 9),
        doctorId: "1", doctorName: "BS. Trần Minh",
        patientId: "102", patientName: "Trần Thị Hạnh", customerId: "2", phone: "0900000002",
        optedOut: false, assigneeId: null, assigneeName: null,
      },
      {
        taskId: "803", taskType: "POST_VISIT_CHECK", source: "SYSTEM", status: "IN_PROGRESS",
        overdue: false, overdueMinutes: 0,
        scheduledAt: isoAt(0, 10), visibleFrom: isoAt(0, 10), slaDeadline: isoAt(2, 10),
        createdAt: isoAt(0, 10), completedAt: null,
        resultNote: null, medicalRequestNote: null, medicalResponseNote: null,
        scenarioCategory: "PROSTHETIC", appointmentId: "1003", appointmentTime: isoAt(0, 9),
        doctorId: "2", doctorName: "BS. Lê Thu Hà",
        patientId: "103", patientName: "Lý Gia Hân", customerId: "2", phone: "0900000002",
        optedOut: false, assigneeId: "U01", assigneeName: "Nguyễn Thu Hằng",
      },
      {
        taskId: "804", taskType: "POST_VISIT_CHECK", source: "SYSTEM", status: "NEEDS_MEDICAL",
        overdue: false, overdueMinutes: 0,
        scheduledAt: isoAt(-1, 11), visibleFrom: isoAt(-1, 11), slaDeadline: isoAt(1, 11),
        createdAt: isoAt(-1, 11), completedAt: null,
        resultNote: null, medicalRequestNote: "Khách báo đau kéo dài sau nhổ răng.", medicalResponseNote: null,
        scenarioCategory: "MINOR_SURGERY", appointmentId: "1004", appointmentTime: isoAt(-1, 10),
        doctorId: "3", doctorName: "BS. Nguyễn Quốc Bảo",
        patientId: "104", patientName: "Đỗ Thị Mai", customerId: "1", phone: "0900000001",
        optedOut: false, assigneeId: "U01", assigneeName: "Nguyễn Thu Hằng",
      },
      {
        taskId: "805", taskType: "RECALL", source: "SYSTEM", status: "CLOSED",
        overdue: false, overdueMinutes: 0,
        scheduledAt: isoAt(-5, 9), visibleFrom: isoAt(-5, 9), slaDeadline: isoAt(-3, 9),
        createdAt: isoAt(-12, 9), completedAt: isoAt(-4, 15),
        resultNote: "Khách đã đặt lịch tái khám.", medicalRequestNote: null, medicalResponseNote: null,
        scenarioCategory: "GENERAL", appointmentId: "1005", appointmentTime: isoAt(-12, 9),
        doctorId: "1", doctorName: "BS. Trần Minh",
        patientId: "101", patientName: "Nguyễn Gia Bảo", customerId: "1", phone: "0900000001",
        optedOut: false, assigneeId: "U01", assigneeName: "Nguyễn Thu Hằng",
      },
    ],
    feedback: [
      {
        feedbackId: "501", appointmentId: "1001", patientId: "101", patientName: "Nguyễn Gia Bảo",
        customerId: "1", doctorId: "3", doctorName: "BS. Nguyễn Quốc Bảo", ratingScore: 2,
        comment: "Chờ lâu hơn giờ hẹn, nhân viên chưa nhiệt tình.", alert: true, hidden: false,
        createdAt: isoAt(-1, 18), complaintId: "701", complaintStatus: "OPEN",
      },
      {
        feedbackId: "502", appointmentId: "1003", patientId: "103", patientName: "Lý Gia Hân",
        customerId: "2", doctorId: "2", doctorName: "BS. Lê Thu Hà", ratingScore: 5,
        comment: "Bác sĩ nhẹ nhàng, giải thích rõ ràng.", alert: false, hidden: false,
        createdAt: isoAt(0, 12), complaintId: null, complaintStatus: null,
      },
      {
        feedbackId: "503", appointmentId: "1004", patientId: "104", patientName: "Đỗ Thị Mai",
        customerId: "1", doctorId: "3", doctorName: "BS. Nguyễn Quốc Bảo", ratingScore: 3,
        comment: "Đau nhiều sau nhổ răng, cần bác sĩ tư vấn thêm.", alert: true, hidden: true,
        createdAt: isoAt(-1, 19), complaintId: null, complaintStatus: null,
      },
    ],
    complaints: [
      {
        complaintId: "701", patientId: "101", patientName: "Nguyễn Gia Bảo", phone: "0900000001",
        feedbackId: "501", ratingScore: 2, content: "Chờ lâu hơn giờ hẹn, nhân viên chưa nhiệt tình.",
        severity: "MEDIUM", handlerId: "U01", handlerName: "Nguyễn Thu Hằng",
        actionTaken: null, result: null, status: "OPEN",
        slaDeadline: isoAt(1, 18), overdue: false, hidden: false,
        createdAt: isoAt(-1, 18), closedAt: null,
      },
      {
        complaintId: "702", patientId: "104", patientName: "Đỗ Thị Mai", phone: "0900000001",
        feedbackId: null, ratingScore: null, content: "Phản ánh đau kéo dài sau điều trị.",
        severity: "HIGH", handlerId: "U01", handlerName: "Nguyễn Thu Hằng",
        actionTaken: "Đã chuyển bác sĩ hỗ trợ chuyên môn.", result: "Khách hài lòng sau tư vấn.",
        status: "CLOSED", slaDeadline: isoAt(-2, 9), overdue: false, hidden: false,
        createdAt: isoAt(-4, 9), closedAt: isoAt(-3, 15),
      },
    ],
    logs: [
      { notifId: "601", customerId: "1", appointmentId: "1001", careTaskId: "801", notifType: "APPOINTMENT_REMINDER", channel: "ZALO_ZNS", recipientPhone: "0900000001", content: "Nhắc lịch hẹn 24h", status: "SUCCESS", errorCode: null, providerMsgId: "ZNS-601", createdAt: isoAt(-2, 15), sentAt: isoAt(-2, 15) },
      { notifId: "602", customerId: "1", appointmentId: "1001", careTaskId: "801", notifType: "POST_VISIT_CHECK", channel: "SMS", recipientPhone: "0900000001", content: "Hỏi thăm sau khám", status: "FAILED", errorCode: "SMS_500", providerMsgId: null, createdAt: isoAt(-1, 16), sentAt: null },
      { notifId: "603", customerId: "2", appointmentId: "1003", careTaskId: "803", notifType: "APPOINTMENT_CONFIRMED", channel: "ZALO_ZNS", recipientPhone: "0900000002", content: "Lịch hẹn đã xác nhận", status: "SUCCESS", errorCode: null, providerMsgId: "ZNS-603", createdAt: isoAt(0, 8), sentAt: isoAt(0, 8) },
      { notifId: "604", customerId: "6", appointmentId: null, careTaskId: null, notifType: "RECALL", channel: "SMS", recipientPhone: "0900000006", content: "Mời tái khám", status: "SKIPPED", errorCode: null, providerMsgId: null, createdAt: isoAt(-3, 10), sentAt: null },
    ],
    upcoming: [
      { appointmentId: "1006", dateTime: isoAt(1, 9, 0), status: "CONFIRMED", note: "Tái khám", patientId: "101", patientName: "Nguyễn Gia Bảo", patientAge: 32, customerId: "1", phone: "0900000001", doctorName: "BS. Trần Minh", services: "Khám tổng quát", hasMinorSurgery: false, confirmedByCall: false, optedOut: false },
      { appointmentId: "1007", dateTime: isoAt(1, 14, 0), status: "CONFIRMED", note: "Nhổ răng khôn", patientId: "103", patientName: "Lý Gia Hân", patientAge: 27, customerId: "2", phone: "0900000002", doctorName: "BS. Nguyễn Quốc Bảo", services: "Nhổ răng khôn", hasMinorSurgery: true, confirmedByCall: false, optedOut: false },
    ],
  };
}

function ensureCare() {
  if (!db.care || !Array.isArray(db.care.tasks)) {
    db.care = seedCare();
    save(db);
  }
  return db.care;
}

function load() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const db = JSON.parse(raw);
      if (db && db.version === 1) return db;
    }
  } catch { /* ignore */ }
  const db = seed();
  save(db);
  return db;
}

function save(db) {
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch { /* ignore */ }
}

export function resetMockData() {
  const db = seed();
  save(db);
}

const db = load();
ensureCare();

function svc(id) { return SERVICES.find((s) => s.id === id); }
function byid(id) { return db.appointments.find((a) => a.id === id); }

function servicesOf(a) {
  return a.serviceIds.map(svc).filter(Boolean);
}

function durationOf(a) {
  return a.duration || servicesOf(a).reduce((t, s) => t + s.duration, 0) + 10;
}

function publicAppt(a) {
  const list = servicesOf(a);
  return {
    id: a.id,
    code: a.code,
    patientName: a.patientName,
    phone: a.phone,
    serviceIds: a.serviceIds,
    services: list.map((s) => ({ id: s.id, name: s.name, duration: s.duration, price: s.price })),
    doctorId: a.doctorId,
    doctorName: (DOCTORS.find((d) => d.id === a.doctorId) || {}).name || null,
    chairId: a.chairId,
    start: a.start,
    duration: durationOf(a),
    status: a.status,
    source: a.source,
    isPriority: a.isPriority,
    holdUntil: a.holdUntil,
    cancelReason: a.cancelReason,
    note: a.note,
    createdAt: a.createdAt,
  };
}

function withinBookingWindow(startIso) {
  const t = new Date(startIso).getTime();
  return t - Date.now() >= 2 * 3600 * 1000 && t - Date.now() <= 30 * DAY;
}

function conflicts(startIso, duration, doctorId, chairId, ignoreId) {
  const s = new Date(startIso).getTime();
  const e = s + duration * 60000;
  return db.appointments.some((a) => {
    if (a.id === ignoreId) return false;
    if (["CANCELLED", "NO_SHOW"].includes(a.status)) return false;
    const as = new Date(a.start).getTime();
    const ae = as + durationOf(a) * 60000;
    if (as >= e || ae <= s) return false;
    if (doctorId && a.doctorId === doctorId) return true;
    if (chairId && a.chairId === chairId) return true;
    return false;
  });
}

const OPEN = [[8, 0], [11, 30]];
const OPEN_PM = [[13, 30], [17, 30]];

function slotsFor(dayKey, durationMin, doctorId) {
  const day = new Date(dayKey + "T00:00:00");
  const out = [];
  const pushRange = (from, to) => {
    for (let m = from; m + durationMin <= to; m += 30) {
      const d = new Date(day);
      d.setHours(Math.floor(m / 60), m % 60, 0, 0);
      const iso = d.toISOString();
      if (!withinBookingWindow(iso)) continue;
      const doctors = doctorId ? [doctorId] : DOCTORS.filter((x) => x.active).map((x) => x.id);
      const free = doctors.some((doc) => CHAIRS.some((c) => !conflicts(iso, durationMin, doc, c)));
      out.push({ start: iso, available: free });
    }
  };
  pushRange(OPEN[0][0] * 60 + OPEN[0][1], OPEN[1][0] * 60 + OPEN[1][1]);
  pushRange(OPEN_PM[0][0] * 60 + OPEN_PM[0][1], OPEN_PM[1][0] * 60 + OPEN_PM[1][1]);
  return out;
}

function verifyOtp(phone, code) {
  const rec = db.otp[phone];
  if (!rec) throw new ApiError(400, "OTP_NOT_FOUND", "Chưa yêu cầu mã OTP cho số này.");
  if (Date.now() > rec.expiresAt) throw new ApiError(400, "OTP_EXPIRED", "Mã đã hết hạn. Vui lòng gửi lại.");
  if (code !== rec.code) {
    rec.tries += 1;
    if (rec.tries >= 5) throw new ApiError(429, "OTP_LOCKED", "Tạm khóa xác thực 30 phút. Gọi 1900 1234 nếu cần.");
    save(db);
    throw new ApiError(400, "OTP_INVALID", `Mã OTP không đúng. Bạn còn ${5 - rec.tries} lần thử.`);
  }
}

/** Bảng route mock: [method, regex, handler] */
const routes = [
  ["POST", /^\/api\/v1\/auth\/staff\/login$/, (m, body) => {
    const s = STAFF.find((x) => x.username === String(body.username || "").trim().toLowerCase());
    if (!s || s.password !== body.password) throw new ApiError(401, "E1", "Tên đăng nhập hoặc mật khẩu không đúng.");
    return { token: "mock." + s.id, staff: { id: s.id, name: s.name, role: s.role, username: s.username } };
  }],

  ["POST", /^\/api\/v1\/auth\/customer\/check-phone$/, (m, body) => {
    const phone = String(body.phone || "");
    if (!/^0\d{9}$/.test(phone)) throw new ApiError(422, "PHONE_INVALID", "SĐT phải gồm 10 chữ số, bắt đầu bằng 0.");
    const blacklisted = db.blacklist.includes(phone);
    const mine = db.appointments.filter((a) => a.phone === phone);
    return {
      phone,
      isBlacklisted: blacklisted,
      hasProfile: mine.length > 0,
      suggestedDoctorId: mine.length && mine[0].doctorId ? mine[0].doctorId : null,
      lastVisit: mine.length ? mine[mine.length - 1].start : null,
    };
  }],

  ["POST", /^\/api\/v1\/auth\/otp\/request$/, (m, body) => {
    const phone = String(body.phone || "");
    const prev = db.otp[phone];
    if (prev && Date.now() - prev.sentAt < 60000 && prev.sentAt > 0) {
      throw new ApiError(429, "OTP_RESEND_TOO_SOON", "Vui lòng chờ hết 60 giây trước khi gửi lại.");
    }
    db.otp[phone] = { code: "123456", sentAt: Date.now(), expiresAt: Date.now() + 5 * 60000, tries: 0 };
    save(db);
    return { sent: true, expiresIn: 300, resendAfter: 60, channel: "ZALO_ZNS" };
  }],

  ["POST", /^\/api\/v1\/auth\/otp\/verify$/, (m, body) => {
    const phone = String(body.phone || "");
    if (!body.consent) throw new ApiError(422, "CONSENT_REQUIRED", "Cần đồng ý xử lý dữ liệu cá nhân để tiếp tục.");
    verifyOtp(phone, String(body.code || ""));
    delete db.otp[phone];
    save(db);
    return { token: "mock.customer." + phone, customer: { phone, name: body.patient?.fullName || null } };
  }],

  ["GET", /^\/api\/v1\/public\/services$/, () => SERVICES.map((s) => ({ ...s, isActive: true }))],

  ["GET", /^\/api\/v1\/public\/doctors$/, () => DOCTORS.map((d) => ({ id: d.id, name: d.name, title: d.title, isActive: d.active }))],

  ["GET", /^\/api\/v1\/public\/appointments\/available-slots$/, (m, body, q) => {
    const date = q.get("date") || dateKey(new Date(Date.now() + DAY));
    const ids = q.getAll("serviceIds").filter(Boolean);
    const base = ids.reduce((t, id) => t + ((svc(id) || {}).duration || 0), 0);
    const duration = (base || 30) + 10;
    return { date, duration, slots: slotsFor(date, duration, q.get("doctorId") || null) };
  }],

  ["POST", /^\/api\/v1\/customer\/appointments$/, (m, body) => {
    const { phone, patient, serviceIds, doctorId, start } = body;
    if (!patient?.fullName || !patient?.birthYear) throw new ApiError(422, "PATIENT_REQUIRED", "Thiếu họ tên hoặc năm sinh người khám.");
    if (!serviceIds?.length) throw new ApiError(422, "SERVICE_REQUIRED", "Chọn ít nhất 1 dịch vụ.");
    if (!start) throw new ApiError(422, "TIME_REQUIRED", "Chưa chọn khung giờ.");
    if (!withinBookingWindow(start)) throw new ApiError(422, "OUT_OF_WINDOW", "Chỉ đặt được từ 2 giờ đến 30 ngày trước giờ hẹn.");
    const dur = serviceIds.reduce((t, id) => t + ((svc(id) || {}).duration || 0), 0) + 10 + (patient.isNew ? 15 : 0);
    const doc = doctorId || DOCTORS.find((d) => d.active).id;
    const chair = CHAIRS.find((c) => !conflicts(start, dur, doc, c));
    if (!chair) throw new ApiError(409, "SLOT_TAKEN", "Khung giờ vừa được người khác giữ. Vui lòng chọn giờ khác.");
    db.seq += 1;
    const appt = {
      id: "A" + Date.now(),
      code: `LH-2026-${String(db.seq).padStart(6, "0")}`,
      patientName: patient.fullName,
      phone,
      serviceIds,
      doctorId: doc,
      chairId: chair,
      start,
      duration: dur,
      status: "PENDING",
      source: "CUSTOMER",
      isPriority: false,
      holdUntil: new Date(Date.now() + HOLD_MINUTES * 60000).toISOString(),
      note: patient.note || "",
      cancelReason: null,
      createdAt: new Date().toISOString(),
    };
    db.appointments.push(appt);
    save(db);
    return { ...publicAppt(appt), notifyStatus: "SENT" };
  }],

  ["GET", /^\/api\/v1\/customer\/appointments$/, (m, body, q) => {
    const phone = q.get("phone");
    const scope = q.get("scope") || "upcoming";
    const now = Date.now();
    const list = db.appointments
      .filter((a) => a.phone === phone)
      .filter((a) => (scope === "past" ? new Date(a.start).getTime() < now : new Date(a.start).getTime() >= now))
      .sort((a, b) => (scope === "past" ? new Date(b.start) - new Date(a.start) : new Date(a.start) - new Date(b.start)))
      .map(publicAppt);
    return { scope, items: list };
  }],

  ["GET", /^\/api\/v1\/customer\/appointments\/([^/]+)\/ics$/, (m) => {
    const a = byid(m[1]);
    if (!a) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy lịch hẹn.");
    const dt = new Date(a.start).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    return { text: `BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//AnTam//7.2//VI\nBEGIN:VEVENT\nUID:${a.id}\nDTSTART:${dt}\nSUMMARY:Khám tại Nha khoa An Tâm (${a.code})\nDESCRIPTION:${servicesOf(a).map((s) => s.name).join(", ")}\nEND:VEVENT\nEND:VCALENDAR\n` };
  }],

  ["PUT", /^\/api\/v1\/customer\/appointments\/([^/]+)\/reschedule$/, (m, body) => {
    const a = byid(m[1]);
    if (!a) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy lịch hẹn.");
    if (!["PENDING", "CONFIRMED"].includes(a.status)) throw new ApiError(409, "NOT_EDITABLE", "Lịch này không thể đổi.");
    if (new Date(a.start).getTime() - Date.now() < 4 * 3600000) throw new ApiError(409, "TOO_LATE", "Chỉ có thể tự đổi trước giờ hẹn 4 giờ. Vui lòng gọi 1900 1234.");
    if (conflicts(body.start, durationOf(a), body.doctorId || a.doctorId, a.chairId, a.id)) throw new ApiError(409, "SLOT_TAKEN", "Khung giờ vừa được người khác giữ. Vui lòng chọn giờ khác.");
    a.start = body.start;
    if (body.doctorId) a.doctorId = body.doctorId;
    a.status = "PENDING";
    a.holdUntil = new Date(Date.now() + HOLD_MINUTES * 60000).toISOString();
    save(db);
    return publicAppt(a);
  }],

  ["PATCH", /^\/api\/v1\/customer\/appointments\/([^/]+)\/cancel$/, (m, body) => {
    const a = byid(m[1]);
    if (!a) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy lịch hẹn.");
    if (!["PENDING", "CONFIRMED"].includes(a.status)) throw new ApiError(409, "NOT_CANCELLABLE", "Lịch này không thể hủy.");
    if (new Date(a.start).getTime() - Date.now() < 4 * 3600000) throw new ApiError(409, "TOO_LATE", "Chỉ có thể tự hủy trước giờ hẹn 4 giờ. Vui lòng gọi 1900 1234.");
    a.status = "CANCELLED";
    a.cancelReason = body.reason || "Khách tự hủy";
    save(db);
    return publicAppt(a);
  }],

  ["GET", /^\/api\/v1\/staff\/appointments$/, (m, body, q) => {
    const date = q.get("date");
    const status = q.get("status");
    const doctorId = q.get("doctorId");
    const source = q.get("source");
    const items = db.appointments
      .filter((a) => (date ? dateKey(a.start) === date : true))
      .filter((a) => (status ? a.status === status : true))
      .filter((a) => (doctorId ? a.doctorId === doctorId : true))
      .filter((a) => (source ? a.source === source : true))
      .sort((a, b) => new Date(a.start) - new Date(b.start))
      .map(publicAppt);
    return { items };
  }],

  ["POST", /^\/api\/v1\/staff\/appointments$/, (m, body) => {
    const { phone, patient, serviceIds, temporaryService, doctorId, start, source, isPriority, note } = body;
    if (!patient?.fullName) throw new ApiError(422, "PATIENT_REQUIRED", "Thiếu họ tên người khám.");
    if (!/^0\d{9}$/.test(String(phone || ""))) throw new ApiError(422, "PHONE_INVALID", "SĐT phải gồm 10 chữ số.");
    if (!serviceIds?.length && !temporaryService) throw new ApiError(422, "SERVICE_REQUIRED", "Chọn ít nhất 1 dịch vụ hoặc dịch vụ tạm.");
    const effectiveStart = start || new Date().toISOString();
    const officialDur = (serviceIds || []).reduce((t, id) => t + ((svc(id) || {}).duration || 0), 0);
    const tempDur = temporaryService ? (Number(temporaryService.durationMinutes) || 30) : 0;
    const dur = officialDur + tempDur + 5 + (patient.isNew ? 15 : 0);
    const doc = doctorId || DOCTORS.find((d) => d.active).id;
    const chair = CHAIRS.find((c) => !conflicts(effectiveStart, dur, doc, c)) || CHAIRS[0];
    if (!chair) throw new ApiError(409, "SLOT_TAKEN", "Khung giờ đã kín. Chọn khung khác.");
    db.seq += 1;
    const status = source === "WALK_IN" ? "CHECKED_IN" : "CONFIRMED";
    const appt = {
      id: "A" + Date.now(),
      code: `LH-2026-${String(db.seq).padStart(6, "0")}`,
      patientName: patient.fullName,
      phone,
      serviceIds: serviceIds || [],
      temporaryService: temporaryService || null,
      doctorId: doc,
      chairId: chair,
      start: effectiveStart,
      duration: dur,
      status,
      source: source || "RECEPTION",
      isPriority: !!isPriority,
      holdUntil: null,
      note: note || (temporaryService?.description ? `[Dịch vụ tạm: ${temporaryService.description}]` : ""),
      cancelReason: null,
      createdAt: new Date().toISOString(),
    };
    db.appointments.push(appt);
    save(db);
    return publicAppt(appt);
  }],

  ["PATCH", /^\/api\/v1\/staff\/appointments\/([^/]+)\/confirm$/, (m, body) => {
    const a = byid(m[1]);
    if (!a) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy lịch hẹn.");
    if (a.status !== "PENDING") throw new ApiError(409, "NOT_PENDING", "Chỉ duyệt được lịch đang chờ xác nhận.");
    if (a.holdUntil && new Date(a.holdUntil).getTime() < Date.now()) throw new ApiError(409, "HOLD_EXPIRED", "Lịch đã hết hạn giữ chỗ — cần từ chối và hẹn lại.");
    if (!body.doctorId) throw new ApiError(422, "DOCTOR_REQUIRED", "Chọn bác sĩ trước khi duyệt.");
    if (conflicts(a.start, durationOf(a), body.doctorId, null, a.id)) throw new ApiError(409, "DOCTOR_BUSY", "Bác sĩ đã có lịch trong khung này.");
    a.doctorId = body.doctorId;
    if (body.chairId) a.chairId = body.chairId;
    a.status = "CONFIRMED";
    a.holdUntil = null;
    save(db);
    return publicAppt(a);
  }],

  ["PUT", /^\/api\/v1\/staff\/appointments\/([^/]+)\/reschedule$/, (m, body) => {
    const a = byid(m[1]);
    if (!a) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy lịch hẹn.");
    if (["COMPLETED", "CANCELLED"].includes(a.status)) throw new ApiError(409, "NOT_EDITABLE", "Lịch này không thể đổi.");
    if (conflicts(body.start, durationOf(a), body.doctorId || a.doctorId, body.chairId || a.chairId, a.id)) throw new ApiError(409, "SLOT_TAKEN", "Khung giờ đã kín.");
    a.start = body.start;
    if (body.doctorId) a.doctorId = body.doctorId;
    if (body.chairId) a.chairId = body.chairId;
    save(db);
    return publicAppt(a);
  }],

  ["PATCH", /^\/api\/v1\/staff\/appointments\/([^/]+)\/cancel$/, (m, body) => {
    const a = byid(m[1]);
    if (!a) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy lịch hẹn.");
    if (!body.cancelReason) throw new ApiError(422, "REASON_REQUIRED", "Bắt buộc nhập lý do hủy.");
    a.status = "CANCELLED";
    a.cancelReason = body.cancelReason;
    save(db);
    return publicAppt(a);
  }],

  ["PATCH", /^\/api\/v1\/staff\/appointments\/([^/]+)\/check-in$/, (m) => {
    const a = byid(m[1]);
    if (!a) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy lịch hẹn.");
    if (!["CONFIRMED", "NO_SHOW"].includes(a.status)) throw new ApiError(409, "BAD_TRANSITION", "Chỉ check-in được lịch đã xác nhận.");
    a.status = "CHECKED_IN";
    a.arrivedAt = new Date().toISOString();
    save(db);
    return publicAppt(a);
  }],

  ["PATCH", /^\/api\/v1\/staff\/appointments\/([^/]+)\/no-show$/, (m) => {
    const a = byid(m[1]);
    if (!a) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy lịch hẹn.");
    if (!["CONFIRMED", "PENDING"].includes(a.status)) throw new ApiError(409, "BAD_TRANSITION", "Chỉ đánh dấu Không đến cho lịch đã xác nhận.");
    a.status = "NO_SHOW";
    save(db);
    return publicAppt(a);
  }],

  ["POST", /^\/api\/v1\/staff\/appointments\/([^/]+)\/reverse-no-show$/, (m, body) => {
    const a = byid(m[1]);
    if (!a) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy lịch hẹn.");
    if (a.status !== "NO_SHOW") throw new ApiError(409, "BAD_TRANSITION", "Chỉ hoàn tác được lịch Không đến.");
    if (!body.reversedReason) throw new ApiError(422, "REASON_REQUIRED", "Bắt buộc nhập lý do hoàn tác.");
    a.status = "CHECKED_IN";
    a.reversedReason = body.reversedReason;
    save(db);
    return publicAppt(a);
  }],

  ["GET", /^\/api\/v1\/staff\/care\/tasks$/, (m, body, q) => {
    const c = ensureCare();
    const status = q.get("status");
    const type = q.get("type");
    const overdue = q.get("overdue");
    const includeNotYetDue = q.get("includeNotYetDue") === "true";
    const page = Number(q.get("page")) || 0;
    const size = Number(q.get("size")) || 20;
    const now = Date.now();
    const isOverdue = (t) => t.status !== "CLOSED" && !!t.slaDeadline && new Date(t.slaDeadline).getTime() < now;
    const all = c.tasks
      .filter((t) => (status ? t.status === status : true))
      .filter((t) => (type ? t.taskType === type : true))
      .filter((t) => (overdue !== null && overdue !== "" ? isOverdue(t) === (overdue === "true") : true))
      .filter((t) => (includeNotYetDue ? true : !t.visibleFrom || new Date(t.visibleFrom).getTime() <= now))
      .sort((a, b) => new Date(a.slaDeadline || 0) - new Date(b.slaDeadline || 0))
      .map((t) => ({ ...t, overdue: isOverdue(t) }));
    return { items: all.slice(page * size, page * size + size), total: all.length, page, size };
  }],

  ["GET", /^\/api\/v1\/staff\/care\/tasks\/([^/]+)$/, (m) => {
    const t = ensureCare().tasks.find((x) => x.taskId === m[1]);
    if (!t) throw new ApiError(404, "TASK_NOT_FOUND", "Không tìm thấy công việc CSKH.");
    return t;
  }],

  ["PATCH", /^\/api\/v1\/staff\/care\/tasks\/([^/]+)\/start$/, (m) => {
    const t = ensureCare().tasks.find((x) => x.taskId === m[1]);
    if (!t) throw new ApiError(404, "TASK_NOT_FOUND", "Không tìm thấy công việc CSKH.");
    if (t.status !== "WAITING") throw new ApiError(409, "BAD_TRANSITION", "Chỉ nhận xử lý việc đang Chờ chăm sóc.");
    t.status = "IN_PROGRESS";
    t.assigneeId = "U01";
    t.assigneeName = "Nguyễn Thu Hằng";
    save(db);
    return t;
  }],

  ["PATCH", /^\/api\/v1\/staff\/care\/tasks\/([^/]+)\/request-medical-support$/, (m, body) => {
    const t = ensureCare().tasks.find((x) => x.taskId === m[1]);
    if (!t) throw new ApiError(404, "TASK_NOT_FOUND", "Không tìm thấy công việc CSKH.");
    if (!body.note) throw new ApiError(422, "NOTE_REQUIRED", "Bắt buộc nhập nội dung cần bác sĩ hỗ trợ.");
    if (t.status === "CLOSED") throw new ApiError(409, "BAD_TRANSITION", "Việc đã đóng.");
    t.status = "NEEDS_MEDICAL";
    t.medicalRequestNote = body.note;
    t.assigneeId = t.assigneeId || "U01";
    t.assigneeName = t.assigneeName || "Nguyễn Thu Hằng";
    save(db);
    return t;
  }],

  ["PATCH", /^\/api\/v1\/staff\/care\/tasks\/([^/]+)\/close$/, (m, body) => {
    const t = ensureCare().tasks.find((x) => x.taskId === m[1]);
    if (!t) throw new ApiError(404, "TASK_NOT_FOUND", "Không tìm thấy công việc CSKH.");
    if (t.status !== "IN_PROGRESS") throw new ApiError(409, "BAD_TRANSITION", "Chỉ đóng được việc đang xử lý.");
    if (!body.resultNote) throw new ApiError(422, "RESULT_NOTE_REQUIRED", "Bắt buộc nhập kết quả xử lý.");
    t.status = "CLOSED";
    t.resultNote = body.resultNote;
    t.completedAt = new Date().toISOString();
    t.overdue = false;
    save(db);
    return t;
  }],

  ["POST", /^\/api\/v1\/staff\/care\/tasks\/([^/]+)\/send-recall$/, (m) => {
    const t = ensureCare().tasks.find((x) => x.taskId === m[1]);
    if (!t) throw new ApiError(404, "TASK_NOT_FOUND", "Không tìm thấy công việc CSKH.");
    if (t.taskType !== "RECALL") throw new ApiError(409, "NOT_RECALL", "Chỉ gửi tin mời tái khám cho việc Nhắc tái khám.");
    if (t.optedOut) throw new ApiError(409, "OPTED_OUT", "Khách đã từ chối nhận tin CSKH.");
    const c = ensureCare();
    c.logs.unshift({
      notifId: String(600 + (c.logs.length + 1)), customerId: t.customerId, appointmentId: t.appointmentId,
      careTaskId: t.taskId, notifType: "RECALL", channel: "ZALO_ZNS", recipientPhone: t.phone,
      content: "Mời khách tái khám", status: "SUCCESS", errorCode: null,
      providerMsgId: "ZNS-" + Date.now(), createdAt: new Date().toISOString(), sentAt: new Date().toISOString(),
    });
    save(db);
    return t;
  }],

  ["GET", /^\/api\/v1\/staff\/care\/upcoming-appointments$/, (m, body, q) => {
    const hours = Number(q.get("hours")) || 48;
    const max = Date.now() + hours * 3600000;
    return ensureCare().upcoming
      .filter((a) => new Date(a.dateTime).getTime() <= max)
      .sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));
  }],

  ["POST", /^\/api\/v1\/staff\/care\/upcoming-appointments\/([^/]+)\/confirm-call$/, (m, body) => {
    const c = ensureCare();
    const a = c.upcoming.find((x) => x.appointmentId === m[1]);
    if (!a) throw new ApiError(404, "APPOINTMENT_NOT_FOUND", "Không tìm thấy lịch hẹn sắp đến.");
    if (!body.resultNote) throw new ApiError(422, "RESULT_NOTE_REQUIRED", "Bắt buộc ghi kết quả cuộc gọi.");
    a.confirmedByCall = true;
    const t = {
      taskId: String(++c.seq), taskType: "CONFIRM_CALL", source: "SYSTEM", status: "CLOSED",
      overdue: false, overdueMinutes: 0, scheduledAt: a.dateTime, visibleFrom: a.dateTime,
      slaDeadline: a.dateTime, createdAt: new Date().toISOString(), completedAt: new Date().toISOString(),
      resultNote: body.resultNote, medicalRequestNote: null, medicalResponseNote: null,
      scenarioCategory: null, appointmentId: a.appointmentId, appointmentTime: a.dateTime,
      doctorId: null, doctorName: a.doctorName, patientId: a.patientId, patientName: a.patientName,
      customerId: a.customerId, phone: a.phone, optedOut: a.optedOut,
      assigneeId: "U01", assigneeName: "Nguyễn Thu Hằng",
    };
    c.tasks.unshift(t);
    save(db);
    return t;
  }],

  ["GET", /^\/api\/v1\/staff\/care\/dashboard$/, () => {
    const c = ensureCare();
    const now = Date.now();
    const open = c.tasks.filter((t) => t.status !== "CLOSED");
    const isOverdue = (x) => !!x.slaDeadline && new Date(x.slaDeadline).getTime() < now;
    const openComplaints = c.complaints.filter((x) => x.status !== "CLOSED");
    return {
      waitingTasks: open.filter((t) => t.status === "WAITING").length,
      inProgressTasks: open.filter((t) => t.status === "IN_PROGRESS").length,
      needsMedicalTasks: open.filter((t) => t.status === "NEEDS_MEDICAL").length,
      overdueTasks: open.filter(isOverdue).length,
      openComplaints: openComplaints.length,
      overdueComplaints: openComplaints.filter(isOverdue).length,
      alertFeedbacks: c.feedback.filter((f) => f.alert && !f.hidden).length,
      failedNotifications24h: c.logs.filter((l) => l.status === "FAILED" && now - new Date(l.createdAt).getTime() <= DAY).length,
      redAlerts: c.feedback.filter((f) => f.alert && !f.hidden),
      latestFeedback: c.feedback.slice(0, 5),
    };
  }],

  ["GET", /^\/api\/v1\/staff\/care\/feedback$/, (m, body, q) => {
    const alertOnly = q.get("alertOnly") === "true";
    const includeHidden = q.get("includeHidden") === "true";
    const page = Number(q.get("page")) || 0;
    const size = Number(q.get("size")) || 20;
    const all = ensureCare().feedback
      .filter((f) => (alertOnly ? f.alert : true))
      .filter((f) => (includeHidden ? true : !f.hidden))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return { items: all.slice(page * size, page * size + size), total: all.length, page, size };
  }],

  ["GET", /^\/api\/v1\/staff\/care\/complaints$/, (m, body, q) => {
    const status = q.get("status");
    const includeHidden = q.get("includeHidden") === "true";
    const page = Number(q.get("page")) || 0;
    const size = Number(q.get("size")) || 20;
    const all = ensureCare().complaints
      .filter((x) => (status ? x.status === status : true))
      .filter((x) => (includeHidden ? true : !x.hidden))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return { items: all.slice(page * size, page * size + size), total: all.length, page, size };
  }],

  ["GET", /^\/api\/v1\/staff\/care\/complaints\/([^/]+)$/, (m) => {
    const x = ensureCare().complaints.find((c) => c.complaintId === m[1]);
    if (!x) throw new ApiError(404, "COMPLAINT_NOT_FOUND", "Không tìm thấy khiếu nại.");
    return x;
  }],

  ["POST", /^\/api\/v1\/staff\/care\/complaints$/, (m, body) => {
    if (!body.patientId) throw new ApiError(422, "PATIENT_REQUIRED", "Thiếu bệnh nhân.");
    if (!body.content) throw new ApiError(422, "CONTENT_REQUIRED", "Bắt buộc nhập nội dung khiếu nại.");
    const c = ensureCare();
    const x = {
      complaintId: String(++c.seq), patientId: String(body.patientId), patientName: "Bệnh nhân #" + body.patientId,
      phone: null, feedbackId: body.feedbackId ? String(body.feedbackId) : null, ratingScore: null,
      content: body.content, severity: body.severity || "MEDIUM",
      handlerId: "U01", handlerName: "Nguyễn Thu Hằng",
      actionTaken: null, result: null, status: "OPEN",
      slaDeadline: new Date(Date.now() + 2 * DAY).toISOString(), overdue: false, hidden: false,
      createdAt: new Date().toISOString(), closedAt: null,
    };
    c.complaints.unshift(x);
    save(db);
    return x;
  }],

  ["PATCH", /^\/api\/v1\/staff\/care\/complaints\/([^/]+)\/status$/, (m, body) => {
    const x = ensureCare().complaints.find((c) => c.complaintId === m[1]);
    if (!x) throw new ApiError(404, "COMPLAINT_NOT_FOUND", "Không tìm thấy khiếu nại.");
    if (!body.status) throw new ApiError(422, "STATUS_REQUIRED", "Bắt buộc chọn trạng thái đích.");
    if (body.status === "CLOSED" && (!body.actionTaken || !body.result)) {
      throw new ApiError(422, "CLOSE_REQUIRED", "Đóng khiếu nại bắt buộc nhập biện pháp và kết quả.");
    }
    x.status = body.status;
    if (body.actionTaken) x.actionTaken = body.actionTaken;
    if (body.result) x.result = body.result;
    if (body.status === "CLOSED") x.closedAt = new Date().toISOString();
    save(db);
    return x;
  }],

  ["GET", /^\/api\/v1\/staff\/care\/customers$/, (m, body, q) => {
    const key = String(q.get("q") || "").trim().toLowerCase();
    return ensureCare().customers
      .filter((c) => !key || c.phone.includes(key) || String(c.patientNames || "").toLowerCase().includes(key))
      .map(({ customerId, phone, blacklisted, patientNames }) => ({ customerId, phone, blacklisted, patientNames }));
  }],

  ["GET", /^\/api\/v1\/staff\/care\/customers\/([^/]+)$/, (m) => {
    const c = ensureCare();
    const cu = c.customers.find((x) => x.customerId === m[1]);
    if (!cu) throw new ApiError(404, "CUSTOMER_NOT_FOUND", "Không tìm thấy khách hàng.");
    const tasks = c.tasks.filter((t) => t.customerId === cu.customerId);
    const feedback = c.feedback.filter((f) => f.customerId === cu.customerId);
    return {
      customerId: cu.customerId, phone: cu.phone, blacklisted: cu.blacklisted,
      createdAt: isoAt(-365, 9), patients: [{ patientId: "10" + cu.customerId, fullName: cu.patientNames || "Chưa có hồ sơ", birthYear: 1995, gender: "FEMALE" }],
      appointmentCounts: { TOTAL: tasks.length, COMPLETED: tasks.filter((t) => t.status === "CLOSED").length },
      activeNoShowCount: cu.blacklisted ? 3 : 0,
      activeOptOuts: cu.optedOut ? [{ optOutId: "1", channel: "ALL", excludedNotifTypes: ["RECALL", "POST_VISIT_CHECK"], reason: "Khách yêu cầu", createdAt: isoAt(-10, 9), createdBy: "U01" }] : [],
      recentVisits: tasks.slice(0, 5).map((t) => ({ appointmentId: t.appointmentId, dateTime: t.appointmentTime, doctorName: t.doctorName, patientName: t.patientName, services: "Dịch vụ", status: "COMPLETED" })),
      recentTasks: tasks.slice(0, 5),
      recentNotifications: c.logs.filter((l) => l.customerId === cu.customerId).slice(0, 5),
      recentFeedback: feedback.slice(0, 5),
    };
  }],

  ["PUT", /^\/api\/v1\/staff\/care\/customers\/([^/]+)\/opt-out$/, (m, body) => {
    const cu = ensureCare().customers.find((x) => x.customerId === m[1]);
    if (!cu) throw new ApiError(404, "CUSTOMER_NOT_FOUND", "Không tìm thấy khách hàng.");
    cu.optedOut = !!body.optedOut;
    ensureCare().tasks.forEach((t) => { if (t.customerId === cu.customerId) t.optedOut = cu.optedOut; });
    save(db);
    return null;
  }],

  ["GET", /^\/api\/v1\/staff\/care\/notification-logs$/, (m, body, q) => {
    const customerId = q.get("customerId");
    const status = q.get("status");
    const type = q.get("type");
    const page = Number(q.get("page")) || 0;
    const size = Number(q.get("size")) || 20;
    const all = ensureCare().logs
      .filter((l) => (customerId ? l.customerId === customerId : true))
      .filter((l) => (status ? l.status === status : true))
      .filter((l) => (type ? l.notifType === type : true))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return { items: all.slice(page * size, page * size + size), total: all.length, page, size };
  }],

  ["GET", /^\/api\/v1\/doctor\/care\/medical-support-tasks$/, () => ensureCare().tasks.filter((t) => t.status === "NEEDS_MEDICAL")],

  ["PATCH", /^\/api\/v1\/doctor\/care\/tasks\/([^/]+)\/medical-response$/, (m, body) => {
    const t = ensureCare().tasks.find((x) => x.taskId === m[1]);
    if (!t) throw new ApiError(404, "TASK_NOT_FOUND", "Không tìm thấy công việc CSKH.");
    if (t.status !== "NEEDS_MEDICAL") throw new ApiError(409, "BAD_TRANSITION", "Việc không ở trạng thái Cần hỗ trợ chuyên môn.");
    if (!body.note) throw new ApiError(422, "NOTE_REQUIRED", "Bắt buộc nhập phản hồi chuyên môn.");
    t.status = "IN_PROGRESS";
    t.medicalResponseNote = body.note;
    save(db);
    return t;
  }],

  ["GET", /^\/api\/v1\/manager\/care\/reports\/summary$/, () => {
    const c = ensureCare();
    const now = Date.now();
    const countBy = (arr, key) => arr.reduce((acc, x) => { acc[x[key]] = (acc[x[key]] || 0) + 1; return acc; }, {});
    const notif = countBy(c.logs, "channel");
    const sent = c.logs.filter((l) => l.status === "SUCCESS").length;
    return {
      from: null, to: null,
      tasksByStatus: countBy(c.tasks, "status"),
      tasksByType: countBy(c.tasks, "taskType"),
      overdueOpenTasks: c.tasks.filter((t) => t.status !== "CLOSED" && t.slaDeadline && new Date(t.slaDeadline).getTime() < now).length,
      notificationsByChannelAndStatus: notif,
      notificationSuccessRate: c.logs.length ? sent / c.logs.length : null,
      feedbackCount: c.feedback.length,
      averageRating: c.feedback.length ? c.feedback.reduce((s, f) => s + (Number(f.ratingScore) || 0), 0) / c.feedback.length : null,
      alertFeedbackCount: c.feedback.filter((f) => f.alert).length,
      complaintsByStatus: countBy(c.complaints, "status"),
      overdueTasks: c.tasks.filter((t) => t.status !== "CLOSED" && t.slaDeadline && new Date(t.slaDeadline).getTime() < now),
    };
  }],

  ["PATCH", /^\/api\/v1\/manager\/care\/feedback\/([^/]+)\/(hide|unhide)$/, (m, body) => {
    const f = ensureCare().feedback.find((x) => x.feedbackId === m[1]);
    if (!f) throw new ApiError(404, "FEEDBACK_NOT_FOUND", "Không tìm thấy phản hồi.");
    if (!body.reason) throw new ApiError(422, "REASON_REQUIRED", "Bắt buộc nhập lý do.");
    f.hidden = m[2] === "hide";
    save(db);
    return null;
  }],

  ["PATCH", /^\/api\/v1\/manager\/care\/complaints\/([^/]+)\/(hide|unhide)$/, (m, body) => {
    const x = ensureCare().complaints.find((c) => c.complaintId === m[1]);
    if (!x) throw new ApiError(404, "COMPLAINT_NOT_FOUND", "Không tìm thấy khiếu nại.");
    if (!body.reason) throw new ApiError(422, "REASON_REQUIRED", "Bắt buộc nhập lý do.");
    x.hidden = m[2] === "hide";
    save(db);
    return null;
  }],

  ["POST", /^\/api\/v1\/auth\/staff\/logout$/, () => ({ ok: true })],

  ["GET", /^\/api\/v1\/staff\/chairs$/, () => CHAIRS.map((c) => ({ id: c, name: `Ghế ${c}`, status: "ACTIVE" }))],

  ["GET", /^\/api\/v1\/staff\/schedules$/, (m, body, q) => {
    const date = q.get("date");
    const leaves = (db.leaves || [])
      .filter((l) => l.status === "APPROVED" && (!date || l.leaveDate === date))
      .map((l) => ({ doctorId: l.staffId, doctorName: l.doctorName, date: l.leaveDate, start: l.startTime, end: l.endTime, reason: l.reason }));
    return { date, leaves };
  }],

  ["GET", /^\/api\/v1\/staff\/doctor-schedules$/, (m, body, q) => {
    if (!Array.isArray(db.schedules)) {
      const today = dateKey(new Date());
      const tomorrow = dateKey(new Date(Date.now() + DAY));
      db.schedules = [
        { id: "SCH1", staffId: "D01", doctorName: "BS. Trần Minh", shiftDate: today, startTime: "08:00", endTime: "17:30", status: "ACTIVE" },
        { id: "SCH2", staffId: "D01", doctorName: "BS. Trần Minh", shiftDate: tomorrow, startTime: "08:00", endTime: "17:30", status: "ACTIVE" },
      ];
      save(db);
    }
    const staffId = q.get("staffId");
    const fromDate = q.get("fromDate");
    return db.schedules.filter((s) => (!staffId || s.staffId === staffId) && (!fromDate || s.shiftDate >= fromDate));
  }],

  ["POST", /^\/api\/v1\/staff\/schedules$/, (m, body) => {
    db.schedules = Array.isArray(db.schedules) ? db.schedules : [];
    const doc = DOCTORS.find((d) => d.id === String(body.staffId)) || DOCTORS[0];
    const item = {
      id: "SCH" + Date.now(),
      staffId: doc.id,
      doctorName: doc.name,
      shiftDate: body.shiftDate,
      startTime: String(body.startTime || "08:00").slice(0, 5),
      endTime: String(body.endTime || "17:00").slice(0, 5),
      status: "ACTIVE",
    };
    db.schedules.unshift(item);
    save(db);
    return item;
  }],

  ["POST", /^\/api\/v1\/doctor\/leaves$/, (m, body) => {
    db.leaves = db.leaves || [];
    const lv = {
      id: "LV" + Date.now(),
      staffId: body.staffId || "D01",
      doctorName: (DOCTORS.find((d) => d.id === (body.staffId || "D01")) || DOCTORS[0]).name,
      leaveDate: body.leaveDate,
      startTime: String(body.startTime || "08:00").slice(0, 5),
      endTime: String(body.endTime || "12:00").slice(0, 5),
      reason: body.reason || "Nghỉ đột xuất",
      status: "PENDING",
      approvedByName: null,
    };
    db.leaves.unshift(lv);
    save(db);
    return lv;
  }],

  ["GET", /^\/api\/v1\/staff\/leaves$/, (m, body, q) => {
    db.leaves = db.leaves || [];
    const st = q.get("status");
    return db.leaves.filter((l) => (!st ? true : l.status === st));
  }],

  ["PATCH", /^\/api\/v1\/manager\/leaves\/([^/]+)\/approval$/, (m, body) => {
    db.leaves = db.leaves || [];
    const lv = db.leaves.find((l) => l.id === m[1]);
    if (!lv) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy đơn nghỉ.");
    lv.status = body.decision;
    lv.approvedByName = "Phạm Quốc Bảo";
    save(db);
    const affected = lv.status === "APPROVED"
      ? db.appointments.filter((a) => a.status === "CONFIRMED" && a.doctorId === lv.staffId && dateKey(a.start) === lv.leaveDate)
      : [];
    return { leave: lv, conflictCount: affected.length, affectedAppointments: affected };
  }],

  ["GET", /^\/api\/v1\/staff\/appointments\/leave-conflicts$/, () => {
    const approved = (db.leaves || []).filter((l) => l.status === "APPROVED");
    const out = [];
    for (const lv of approved) {
      for (const a of db.appointments) {
        if (a.status === "CONFIRMED" && a.doctorId === lv.staffId && dateKey(a.start) === lv.leaveDate) {
          out.push({
            appointmentId: a.id,
            appointmentCode: a.code,
            patientName: a.patientName,
            phone: a.phone,
            doctorName: lv.doctorName,
            dateTime: a.start,
            leaveId: lv.id,
            leaveDate: lv.leaveDate,
            leaveStartTime: lv.startTime,
            leaveEndTime: lv.endTime,
            leaveReason: lv.reason,
          });
        }
      }
    }
    return out;
  }],

  ["GET", /^\/api\/v1\/manager\/blacklist$/, () => (db.blacklist || []).map((phone, i) => ({
    customerId: String(100 + i),
    phone,
    patientNames: ["Khách vi phạm (Mock)"],
    activeNoShowCount: 3,
    threshold: 3,
    windowMonths: 12,
    stillExceedsThreshold: true,
    isBlacklisted: true,
  }))],

  ["POST", /^\/api\/v1\/manager\/blacklist\/([^/]+)\/unlock$/, (m, body) => {
    if (!body.reason) throw new ApiError(422, "REASON_REQUIRED", "Bắt buộc nhập lý do mở khóa.");
    const idx = Number(m[1]) - 100;
    if (idx >= 0 && idx < (db.blacklist || []).length) {
      db.blacklist.splice(idx, 1);
      save(db);
    }
    return { isBlacklisted: false, warning: "Đã mở khóa đặc cách trong chế độ Mock." };
  }],

  /* ---------- Mock cho các endpoint 8.1 bổ sung (Hồ sơ 360, K8, K9, UC-14 B2, CSV & Audit) ---------- */
  ["GET", /^\/api\/v1\/staff\/patients$/, (m, body, q) => {
    const kw = (q.get("q") || "").toLowerCase();
    const patients = ensureCare().patients || [
      { patientId: "101", patientCode: "BN-000101", customerId: "1", phone: "0900000001", fullName: "Nguyễn Gia Bảo", birthYear: 1995, gender: "MALE", address: "Quận 1, TP.HCM", hasMedicalAlert: true, blacklisted: false, medicalHistory: "Dị ứng Penicillin nhẹ" },
      { patientId: "102", patientCode: "BN-000102", customerId: "2", phone: "0900000002", fullName: "Trần Thị Hạnh", birthYear: 1990, gender: "FEMALE", address: "Quận 3, TP.HCM", hasMedicalAlert: false, blacklisted: false, medicalHistory: "" },
    ];
    ensureCare().patients = patients;
    const filtered = patients.filter((p) => !kw || p.fullName.toLowerCase().includes(kw) || p.phone.includes(kw) || p.patientCode.toLowerCase().includes(kw));
    return { items: filtered.map(({ medicalHistory, ...rest }) => rest), total: filtered.length, page: 0, size: 20 };
  }],

  ["GET", /^\/api\/v1\/staff\/patients\/([^/]+)\/360$/, (m) => {
    const care = ensureCare();
    const listP = care.patients || [];
    const p = listP.find((x) => String(x.patientId) === m[1]) || {
      patientId: m[1], patientCode: `BN-${String(m[1]).padStart(6, "0")}`, customerId: "1",
      phone: "0900000001", fullName: "Nguyễn Gia Bảo", birthYear: 1995, gender: "MALE",
      address: "Quận 1, TP.HCM", hasMedicalAlert: true, medicalHistory: "Dị ứng Penicillin nhẹ", blacklisted: false,
    };
    return {
      ...p,
      reputationTier: p.blacklisted ? "RESTRICTED" : "LOYAL",
      reputationLabel: p.blacklisted ? "Hạn chế tự đặt lịch (Blacklist)" : "Khách hàng uy tín cao",
      activeNoShowCount: p.blacklisted ? 3 : 0,
      appointmentCounts: { COMPLETED: 3, CONFIRMED: 1 },
      activeOptOuts: [],
      treatmentProgresses: [
        { progressId: 1, patientId: Number(p.patientId) || 101, serviceId: 7, serviceName: "Niềng răng chỉnh nha", startDate: "2026-06-01", expectedEnd: "2027-06-01", currentSession: 4, totalSessions: 12, progressDisplay: "Buổi 4/12", status: "IN_PROGRESS" },
      ],
      treatmentRecords: [
        { recordId: 1, appointmentId: 1001, appointmentCode: "LH-2026-001001", appointmentTime: isoAt(-7, 9), doctorId: 1, doctorName: "BS. Trần Minh", services: "Khám tổng quát & tư vấn", clinicalNote: "Ghi chú chuyên môn nội bộ", treatmentResult: "Răng sạch, sức khỏe nướu tốt", nextAppointmentDate: dateKey(new Date(Date.now() + 30 * DAY)), createdAt: isoAt(-7, 10), hasFeedback: false, feedbackToken: "DEMO-TOKEN-K9" },
      ],
      recentCareTasks: care.tasks.slice(0, 3),
      recentFeedbacks: care.feedback.slice(0, 3),
    };
  }],

  ["POST", /^\/api\/v1\/staff\/patients$/, (m, body) => {
    const care = ensureCare();
    care.patients = care.patients || [];
    const pid = String(200 + care.patients.length);
    const created = {
      patientId: pid, patientCode: `BN-${pid.padStart(6, "0")}`, customerId: "1",
      phone: body.phone, fullName: body.fullName, birthYear: body.birthYear, dob: body.dob || null,
      gender: body.gender || "OTHER", address: body.address || "",
      hasMedicalAlert: !!(body.medicalHistory && body.medicalHistory.trim()),
      medicalHistory: body.medicalHistory || "", blacklisted: false,
    };
    care.patients.unshift(created);
    save(db);
    return created;
  }],

  ["PUT", /^\/api\/v1\/staff\/patients\/([^/]+)$/, (m, body) => {
    const care = ensureCare();
    care.patients = care.patients || [];
    let p = care.patients.find((x) => String(x.patientId) === m[1]);
    if (!p) {
      p = { patientId: m[1], patientCode: `BN-${String(m[1]).padStart(6, "0")}`, customerId: "1", phone: "0900000001", blacklisted: false };
      care.patients.push(p);
    }
    Object.assign(p, {
      fullName: body.fullName ?? p.fullName,
      birthYear: body.birthYear ?? p.birthYear,
      dob: body.dob ?? p.dob,
      gender: body.gender ?? p.gender,
      address: body.address ?? p.address,
      ...(body.medicalHistory !== undefined ? { medicalHistory: body.medicalHistory, hasMedicalAlert: !!String(body.medicalHistory || "").trim() } : {}),
    });
    save(db);
    return p;
  }],

  ["GET", /^\/api\/v1\/customer\/patients$/, () => ([
    {
      patientId: 101, patientCode: "BN-000101", fullName: "Phạm Ngọc Diệp", birthYear: 1995, dob: "1995-05-12", gender: "FEMALE", address: "Quận 1, TP.HCM",
      treatmentProgresses: [
        { progressId: 1, patientId: 101, serviceId: 7, serviceName: "Niềng răng — chỉnh nha định kỳ", startDate: "2026-06-01", expectedEnd: "2027-06-01", currentSession: 4, totalSessions: 12, progressDisplay: "Buổi 4/12", status: "IN_PROGRESS" },
      ],
      visitHistory: [
        { recordId: 1, appointmentId: 1001, appointmentCode: "LH-2026-001001", appointmentTime: isoAt(-7, 9), doctorId: 1, doctorName: "BS. Trần Minh", services: "Khám tổng quát & tư vấn", clinicalNote: null, treatmentResult: "Đã kiểm tra răng định kỳ, kết quả tốt.", nextAppointmentDate: dateKey(new Date(Date.now() + 21 * DAY)), createdAt: isoAt(-7, 10), hasFeedback: false, feedbackToken: "DEMO-TOKEN-K9" },
      ],
    },
  ])],

  ["POST", /^\/api\/v1\/customer\/appointments\/([^/]+)\/feedback$/, (m, body) => {
    const alert = Number(body.rating) <= 3 || /đau|sưng|chảy máu/i.test(body.comment || "");
    return { needsAttention: alert, message: alert ? "Cảm ơn quý khách. Phòng khám sẽ liên hệ trong 48h." : "Cảm ơn quý khách đã đánh giá." };
  }],

  ["GET", /^\/api\/v1\/public\/feedback\/([^/]+)$/, (m) => {
    const token = decodeURIComponent(m[1]);
    if (token === "EXPIRED" || db.usedFeedbackTokens?.[token]) {
      throw new ApiError(410, "FEEDBACK_LINK_INVALID", "Liên kết đã được sử dụng hoặc không còn hiệu lực.");
    }
    return { clinicName: "Phòng khám nha khoa CHIA", hotline: "1900 1234", appointmentTime: isoAt(-1, 14), doctorName: "BS. Trần Minh", services: "Nhổ răng khôn (1 răng)" };
  }],

  ["POST", /^\/api\/v1\/public\/feedback\/([^/]+)$/, (m, body) => {
    const token = decodeURIComponent(m[1]);
    db.usedFeedbackTokens = db.usedFeedbackTokens || {};
    if (db.usedFeedbackTokens[token]) throw new ApiError(410, "FEEDBACK_LINK_INVALID", "Liên kết đã được sử dụng hoặc không còn hiệu lực.");
    db.usedFeedbackTokens[token] = true;
    save(db);
    const alert = Number(body.rating) <= 3 || /đau|sưng|chảy máu/i.test(body.comment || "");
    return { needsAttention: alert, message: alert ? "Cảm ơn quý khách. Phòng khám sẽ liên hệ trong 48h." : "Cảm ơn quý khách đã đánh giá." };
  }],

  ["GET", /^\/api\/v1\/doctor\/appointments\/([^/]+)\/exam-context$/, (m) => {
    const a = db.appointments.find((x) => x.id === m[1]) || db.appointments[0];
    return {
      appointmentId: a.id, appointmentCode: a.code, status: a.status, dateTime: a.start,
      patientId: 101, patientCode: "BN-000101", patientName: a.patientName, birthYear: 1995, gender: "FEMALE",
      hasMedicalAlert: true, medicalHistory: "Dị ứng thuốc kháng sinh nhóm Penicillin (mẫu demo)",
      services: (a.serviceIds || ["S01"]).map((sid, idx) => {
        const s = SERVICES.find((x) => x.id === sid) || SERVICES[0];
        return { apptServiceId: idx + 1, serviceId: s.id, serviceName: s.name, isTemporary: false, durationSnapshot: s.duration, priceSnapshot: s.price, isPerformed: true };
      }),
      activeProgresses: [
        { progressId: 1, patientId: 101, serviceId: "S07", serviceName: "Niềng răng — khám & chụp phim", startDate: "2026-06-01", expectedEnd: "2027-06-01", currentSession: 3, totalSessions: 12, progressDisplay: "Buổi 3/12", status: "IN_PROGRESS" },
      ],
    };
  }],

  ["POST", /^\/api\/v1\/doctor\/appointments\/([^/]+)\/complete-treatment$/, (m, body) => {
    const a = db.appointments.find((x) => x.id === m[1]);
    if (a) { a.status = "COMPLETED"; save(db); }
    return {
      recordId: 901, appointmentStatus: "COMPLETED", progressId: body.treatmentProgress ? 1 : null,
      generatedCareTasks: [
        { taskId: 991, taskCode: "CT-000991", taskType: "POST_VISIT_CHECK", category: "GENERAL", scheduledAt: isoAt(1, 9), slaDeadline: isoAt(3, 9) },
      ],
    };
  }],

  ["GET", /^\/api\/v1\/manager\/care\/reports\/export\.csv$/, () => "\uFEFFNhom chi tieu,Chi tieu,Gia tri\r\nNo-Show,Tong su kien khong den hieu luc,2\r\nDanh gia & Phan hoi,Tong luot danh gia,3\r\n"],

  ["GET", /^\/api\/v1\/manager\/audit-logs$/, () => ({
    items: [
      { logId: "1", actorType: "STAFF", actorStaffId: 3, actorStaffName: "Phạm Quốc Bảo", actionType: "FEEDBACK_HIDE", targetEntity: "feedback", targetId: "501", oldValue: '{"hidden":false}', newValue: '{"hidden":true,"reason":"Demo"}', ipAddress: "127.0.0.1", eventTime: isoAt(0, 10) },
      { logId: "2", actorType: "STAFF", actorStaffId: 1, actorStaffName: "Nguyễn Thu Hằng", actionType: "CARE_TASK_CLOSE", targetEntity: "care_task", targetId: "805", oldValue: '{"status":"IN_PROGRESS"}', newValue: '{"status":"CLOSED"}', ipAddress: "127.0.0.1", eventTime: isoAt(-1, 15) },
    ],
    total: 2, page: 0, size: 20,
  })],

  /* ---------- 9.1 / 9.2 Mock: FR-02, K8 IDOR, N2 Dashboard, Q3 Staff/Roles, Q4 Services/Configs/Holidays/Chairs ---------- */
  ["GET", /^\/api\/v1\/customer\/patients\/([^/]+)$/, (m) => {
    if (String(m[1]) !== "101") {
      throw new ApiError(403, "ACCESS_DENIED_SCOPE", "Bạn không có quyền xem hồ sơ này.");
    }
    return {
      patientId: 101, patientCode: "BN-000101", fullName: "Phạm Ngọc Diệp", birthYear: 1995, dob: "1995-05-12", gender: "FEMALE", address: "Quận 1, TP.HCM",
      treatmentProgresses: [
        { progressId: 1, patientId: 101, serviceId: 7, serviceName: "Niềng răng — chỉnh nha định kỳ", startDate: "2026-06-01", expectedEnd: "2027-06-01", currentSession: 4, totalSessions: 12, progressDisplay: "Buổi 4/12", status: "IN_PROGRESS" },
      ],
      visitHistory: [
        { recordId: 1, appointmentId: 1001, appointmentCode: "LH-2026-001001", appointmentTime: isoAt(-7, 9), doctorId: 1, doctorName: "BS. Trần Minh", services: "Khám tổng quát & tư vấn", clinicalNote: null, treatmentResult: "Đã kiểm tra răng định kỳ, kết quả tốt.", nextAppointmentDate: dateKey(new Date(Date.now() + 21 * DAY)), createdAt: isoAt(-7, 10), hasFeedback: false, feedbackToken: "DEMO-TOKEN-K9" },
      ],
    };
  }],

  ["PUT", /^\/api\/v1\/auth\/staff\/profile$/, (m, body) => ({
    fullName: body.fullName, email: body.email, phone: body.phone,
  })],

  ["POST", /^\/api\/v1\/auth\/staff\/change-password$/, (m, body) => {
    if (!body.newPassword || body.newPassword.length < 8) {
      throw new ApiError(400, "VALIDATION_ERROR", "Mật khẩu mới phải có tối thiểu 8 ký tự.");
    }
    return null;
  }],

  ["GET", /^\/api\/v1\/staff\/dashboard\/summary$/, () => {
    const care = ensureCare();
    const today = dateKey(new Date());
    const todayAppts = db.appointments.filter((a) => dateKey(a.start) === today);
    const pending = db.appointments.filter((a) => a.status === "PENDING").length;
    const overdue = care.tasks.filter((t) => t.status !== "CLOSED" && t.slaDeadline && new Date(t.slaDeadline).getTime() < Date.now()).length;
    const openComplaints = care.complaints.filter((c) => c.status !== "CLOSED").length;
    const pendingLeaves = (db.leaves || []).filter((l) => l.status === "PENDING").length;
    return {
      role: "MANAGER",
      today,
      bellAlertCount: overdue + openComplaints + pendingLeaves,
      pendingAppointments: pending,
      confirmedToday: todayAppts.filter((a) => a.status === "CONFIRMED").length,
      checkedInToday: todayAppts.filter((a) => a.status === "CHECKED_IN").length,
      completedToday: todayAppts.filter((a) => a.status === "COMPLETED").length,
      noShowToday: todayAppts.filter((a) => a.status === "NO_SHOW").length,
      leaveConflictCount: 1,
      overdueCareTasks: overdue,
      waitingCareTasks: care.tasks.filter((t) => t.status === "WAITING").length,
      openComplaints,
      redAlertFeedbacks: care.feedback.filter((f) => f.alert).length,
      pendingLeaveRequests: pendingLeaves,
      blacklistedCustomers: Object.values(db.blacklist || {}).filter(Boolean).length || 1,
      myAppointmentsToday: todayAppts.length,
      myCheckedInWaiting: todayAppts.filter((a) => a.status === "CHECKED_IN").length,
      myCompletedToday: todayAppts.filter((a) => a.status === "COMPLETED").length,
      myMedicalSupportTasks: care.tasks.filter((t) => t.status === "NEEDS_MEDICAL").length,
      myPendingLeaveRequests: pendingLeaves,
      myAlertFeedbacks: care.feedback.filter((f) => f.alert).length,
    };
  }],

  ["GET", /^\/api\/v1\/manager\/staff-accounts$/, (m, body, q) => {
    if (!Array.isArray(db.adminStaff)) {
      db.adminStaff = [
        { staffId: "1", username: "quanly01", fullName: "Nguyễn Minh Quân", email: "quanly01@chia-dental.test", phone: "0911000001", roleName: "MANAGER", status: true },
        { staffId: "2", username: "letan01", fullName: "Trần Thị Hà", email: "letan01@chia-dental.test", phone: "0911000002", roleName: "RECEPTIONIST", status: true },
        { staffId: "3", username: "letan02", fullName: "Lê Thu Trang", email: "letan02@chia-dental.test", phone: "0911000003", roleName: "RECEPTIONIST", status: true },
        { staffId: "4", username: "bacsi01", fullName: "BS. Phạm Văn An", email: "bacsi01@chia-dental.test", phone: "0911000004", roleName: "DOCTOR", status: true },
        { staffId: "5", username: "bacsi02", fullName: "BS. Võ Thị Bích", email: "bacsi02@chia-dental.test", phone: "0911000005", roleName: "DOCTOR", status: true },
      ];
      save(db);
    }
    const role = q.get("role");
    const status = q.get("status");
    const key = String(q.get("q") || "").trim().toLowerCase();
    return db.adminStaff
      .filter((s) => !role || s.roleName === role)
      .filter((s) => status === null || status === "" || String(s.status) === String(status))
      .filter((s) => !key || s.username.toLowerCase().includes(key) || s.fullName.toLowerCase().includes(key) || s.email.toLowerCase().includes(key) || s.phone.includes(key));
  }],

  ["POST", /^\/api\/v1\/manager\/staff-accounts$/, (m, body) => {
    db.adminStaff = db.adminStaff || [];
    if (db.adminStaff.some((s) => s.username.toLowerCase() === String(body.username || "").toLowerCase())) {
      throw new ApiError(409, "STAFF_DUPLICATE_FIELD", "Tên đăng nhập đã tồn tại.");
    }
    const item = {
      staffId: String(Date.now() % 100000),
      username: body.username,
      fullName: body.fullName,
      email: body.email,
      phone: body.phone,
      roleName: body.roleName,
      status: true,
    };
    db.adminStaff.push(item);
    save(db);
    return item;
  }],

  ["PUT", /^\/api\/v1\/manager\/staff-accounts\/([^/]+)$/, (m, body) => {
    const s = (db.adminStaff || []).find((x) => String(x.staffId) === m[1]);
    if (!s) throw new ApiError(404, "STAFF_NOT_FOUND", "Không tìm thấy tài khoản nhân sự.");
    Object.assign(s, { fullName: body.fullName, email: body.email, phone: body.phone, roleName: body.roleName });
    save(db);
    return s;
  }],

  ["PATCH", /^\/api\/v1\/manager\/staff-accounts\/([^/]+)\/status$/, (m, body) => {
    const s = (db.adminStaff || []).find((x) => String(x.staffId) === m[1]);
    if (!s) throw new ApiError(404, "STAFF_NOT_FOUND", "Không tìm thấy tài khoản nhân sự.");
    if (!body.status && s.roleName === "MANAGER" && db.adminStaff.filter((x) => x.roleName === "MANAGER" && x.status).length <= 1) {
      throw new ApiError(422, "LAST_MANAGER_PROTECTED", "Không thể khóa tài khoản Quản lý đang hoạt động cuối cùng.");
    }
    s.status = !!body.status;
    save(db);
    return s;
  }],

  ["GET", /^\/api\/v1\/manager\/roles$/, () => {
    if (!db.adminRoles) {
      db.adminRoles = [
        { roleId: 1, roleName: "MANAGER", permissions: { "staff.manage": true, "role.manage": true, "service.manage": true, "config.manage": true, "leave.approve": true, "blacklist.manage": true, "feedback.hide": true, "report.view": true, "audit.view": true } },
        { roleId: 2, roleName: "RECEPTIONIST", permissions: { "appointment.manage": true, "appointment.confirm": true, "appointment.checkin": true, "appointment.noshow": true, "patient.manage": true, "care.manage": true, "complaint.manage": true, "optout.manage": true, "leave.approve": false } },
        { roleId: 3, roleName: "DOCTOR", permissions: { "schedule.view_own": true, "leave.request": true, "appointment.view_own": true, "patient.view_assigned": true, "treatment.complete": true, "care.medical_support": true, "feedback.view_own": true } },
      ];
      save(db);
    }
    return {
      roles: db.adminRoles,
      permissionCatalog: {
        "appointment.manage": "Tạo/đổi/hủy lịch hẹn cho khách hàng (L2, L3)",
        "appointment.confirm": "Duyệt lịch hẹn chờ xác nhận (L1)",
        "appointment.checkin": "Ghi nhận khách đã đến (L3)",
        "appointment.noshow": "Đánh dấu không đến & hoàn tác trong ngày (L3)",
        "patient.manage": "Tạo/cập nhật hồ sơ bệnh nhân & tiền sử ban đầu (L4)",
        "patient.view_assigned": "Xem hồ sơ bệnh nhân thuộc ca mình phụ trách (B2)",
        "treatment.complete": "Cập nhật kết quả khám, tiến trình X/Y & hoàn tất ca (B2)",
        "care.manage": "Xử lý công việc CSKH, nhắc tái khám, gọi xác nhận (L5)",
        "care.medical_support": "Phản hồi yêu cầu hỗ trợ chuyên môn CSKH (B2)",
        "optout.manage": "Cập nhật từ chối nhận tin CSKH (L4)",
        "complaint.manage": "Tiếp nhận và xử lý khiếu nại (L6)",
        "feedback.view_own": "Xem phản hồi các ca khám của mình",
        "feedback.hide": "Ẩn/hiện phản hồi khách hàng kèm lý do (L6)",
        "schedule.view_own": "Xem lịch làm việc cá nhân (B1)",
        "leave.request": "Gửi yêu cầu xin nghỉ phép/nghỉ đột xuất (B1)",
        "leave.approve": "Duyệt hoặc từ chối đơn xin nghỉ bác sĩ (Q1)",
        "blacklist.manage": "Quản lý Blacklist & gỡ khóa thủ công (Q2)",
        "staff.manage": "Quản lý tài khoản nhân sự (Q3)",
        "role.manage": "Cập nhật ma trận phân quyền RBAC (Q3)",
        "service.manage": "Quản lý danh mục dịch vụ nha khoa (Q4)",
        "config.manage": "Quản lý cấu hình hệ thống phòng khám (Q4)",
        "report.view": "Xem báo cáo thống kê & xuất CSV (Q5)",
        "audit.view": "Tra cứu nhật ký thao tác hệ thống (Q5)",
      },
    };
  }],

  ["PUT", /^\/api\/v1\/manager\/roles\/([^/]+)\/permissions$/, (m, body) => {
    const rn = decodeURIComponent(m[1]).toUpperCase();
    const r = (db.adminRoles || []).find((x) => x.roleName === rn);
    if (!r) throw new ApiError(404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
    r.permissions = body.permissions || {};
    save(db);
    return r;
  }],

  ["GET", /^\/api\/v1\/manager\/services$/, () => {
    if (!Array.isArray(db.adminServices)) {
      db.adminServices = SERVICES.map((s, i) => ({
        serviceId: String(i + 1), name: s.name, duration: s.duration, price: s.price, careScenarioId: 1, followupCycleDays: 180, isActive: true,
      }));
      save(db);
    }
    return db.adminServices;
  }],

  ["POST", /^\/api\/v1\/manager\/services$/, (m, body) => {
    if (Number(body.duration) <= 0) throw new ApiError(400, "VALIDATION_ERROR", "Thời lượng dịch vụ phải lớn hơn 0.");
    const item = { serviceId: String(Date.now() % 100000), ...body, isActive: body.isActive !== false };
    db.adminServices = db.adminServices || [];
    db.adminServices.push(item);
    save(db);
    return item;
  }],

  ["PUT", /^\/api\/v1\/manager\/services\/([^/]+)$/, (m, body) => {
    if (Number(body.duration) <= 0) throw new ApiError(400, "VALIDATION_ERROR", "Thời lượng dịch vụ phải lớn hơn 0.");
    const s = (db.adminServices || []).find((x) => String(x.serviceId) === m[1]);
    if (!s) throw new ApiError(404, "SERVICE_NOT_FOUND", "Không tìm thấy dịch vụ.");
    Object.assign(s, body);
    save(db);
    return s;
  }],

  ["PATCH", /^\/api\/v1\/manager\/services\/([^/]+)\/status$/, (m, body) => {
    const s = (db.adminServices || []).find((x) => String(x.serviceId) === m[1]);
    if (!s) throw new ApiError(404, "SERVICE_NOT_FOUND", "Không tìm thấy dịch vụ.");
    s.isActive = !!body.isActive;
    save(db);
    return s;
  }],

  ["GET", /^\/api\/v1\/manager\/configs$/, () => {
    if (!Array.isArray(db.adminConfigs)) {
      db.adminConfigs = [
        { configKey: "clinic_open_time", configValue: "08:00", configGroup: "booking" },
        { configKey: "clinic_close_time", configValue: "18:00", configGroup: "booking" },
        { configKey: "chair_buffer_minutes", configValue: 5, configGroup: "booking" },
        { configKey: "new_patient_buffer_minutes", configValue: 15, configGroup: "booking" },
        { configKey: "booking_min_lead_hours", configValue: 2, configGroup: "booking" },
        { configKey: "booking_max_lead_days", configValue: 30, configGroup: "booking" },
        { configKey: "customer_change_min_hours", configValue: 4, configGroup: "booking" },
        { configKey: "late_noshow_minutes", configValue: 15, configGroup: "booking" },
        { configKey: "blacklist_threshold", configValue: 3, configGroup: "blacklist" },
        { configKey: "care_sla_hours", configValue: 48, configGroup: "care" },
      ];
      save(db);
    }
    return db.adminConfigs;
  }],

  ["PUT", /^\/api\/v1\/manager\/configs$/, (m, body) => {
    const items = body.items || [];
    const map = Object.fromEntries(items.map((i) => [i.configKey, i.configValue]));
    if (map.clinic_open_time && map.clinic_close_time && String(map.clinic_close_time) <= String(map.clinic_open_time)) {
      throw new ApiError(400, "INVALID_CONFIG_VALUE", "Giờ đóng cửa phải muộn hơn giờ mở cửa.");
    }
    db.adminConfigs = db.adminConfigs || [];
    items.forEach((it) => {
      if (/secret|token|password|api_key/i.test(it.configKey)) {
        throw new ApiError(400, "SECRET_CONFIG_FORBIDDEN", "Không được lưu khóa bí mật vào cấu hình ứng dụng.");
      }
      const ex = db.adminConfigs.find((c) => c.configKey === it.configKey);
      if (ex) ex.configValue = it.configValue;
      else db.adminConfigs.push({ configKey: it.configKey, configValue: it.configValue, configGroup: it.configGroup || "general" });
    });
    save(db);
    return db.adminConfigs;
  }],

  ["GET", /^\/api\/v1\/manager\/holidays$/, () => {
    if (!Array.isArray(db.adminHolidays)) {
      db.adminHolidays = [
        { holidayId: "1", holidayDate: "2027-01-01", name: "Tết Dương lịch" },
        { holidayId: "2", holidayDate: "2027-04-30", name: "Ngày Giải phóng miền Nam" },
        { holidayId: "3", holidayDate: "2027-05-01", name: "Ngày Quốc tế Lao động" },
      ];
      save(db);
    }
    return db.adminHolidays;
  }],

  ["POST", /^\/api\/v1\/manager\/holidays$/, (m, body) => {
    const item = { holidayId: String(Date.now() % 100000), holidayDate: body.holidayDate, name: body.name };
    db.adminHolidays = db.adminHolidays || [];
    db.adminHolidays.push(item);
    save(db);
    return item;
  }],

  ["PUT", /^\/api\/v1\/manager\/holidays\/([^/]+)$/, (m, body) => {
    const h = (db.adminHolidays || []).find((x) => String(x.holidayId) === m[1]);
    if (!h) throw new ApiError(404, "HOLIDAY_NOT_FOUND", "Không tìm thấy ngày nghỉ lễ.");
    Object.assign(h, body);
    save(db);
    return h;
  }],

  ["DELETE", /^\/api\/v1\/manager\/holidays\/([^/]+)$/, (m) => {
    db.adminHolidays = (db.adminHolidays || []).filter((x) => String(x.holidayId) !== m[1]);
    save(db);
    return null;
  }],

  ["GET", /^\/api\/v1\/manager\/chairs$/, () => {
    if (!Array.isArray(db.adminChairs)) {
      db.adminChairs = [
        { chairId: "1", chairName: "Ghế 01", status: "ACTIVE" },
        { chairId: "2", chairName: "Ghế 02", status: "ACTIVE" },
        { chairId: "3", chairName: "Ghế 03", status: "MAINTENANCE" },
      ];
      save(db);
    }
    return db.adminChairs;
  }],

  ["POST", /^\/api\/v1\/manager\/chairs$/, (m, body) => {
    const item = { chairId: String(Date.now() % 100000), chairName: body.chairName, status: body.status || "ACTIVE" };
    db.adminChairs = db.adminChairs || [];
    db.adminChairs.push(item);
    save(db);
    return item;
  }],

  ["PUT", /^\/api\/v1\/manager\/chairs\/([^/]+)$/, (m, body) => {
    const c = (db.adminChairs || []).find((x) => String(x.chairId) === m[1]);
    if (!c) throw new ApiError(404, "CHAIR_NOT_FOUND", "Không tìm thấy ghế nha.");
    Object.assign(c, body);
    save(db);
    return c;
  }],
];

export async function mockRequest(method, path, { body, query } = {}) {
  await new Promise((r) => setTimeout(r, 120));
  const q = query instanceof URLSearchParams ? query : new URLSearchParams(query || {});
  for (const [m, re, fn] of routes) {
    if (m !== method) continue;
    const match = path.match(re);
    if (!match) continue;
    return fn(match, body || {}, q);
  }
  throw new ApiError(404, "ROUTE_NOT_FOUND", `Mock chưa hỗ trợ ${method} ${path}`);
}

export { SERVICES, DOCTORS, CHAIRS, STAFF, publicAppt };
