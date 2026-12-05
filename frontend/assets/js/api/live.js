/**
 * LiveAdapter — nối frontend 7.2 với backend 7.1 (Spring Boot, API Contract 5.3).
 *
 * Nhiệm vụ duy nhất: chuyển đổi shape nội bộ mà các màn hình đang dùng
 * (id dạng chuỗi, `start`, `duration`, `items`, `leaves`...) sang/khỏi
 * shape thật của backend (appointmentId, dateTime, totalCalculatedDuration...).
 *
 * Nhờ vậy màn hình không phải sửa khi đổi Mock ↔ Live; mọi khác biệt hợp đồng
 * được xử lý tại đây. Backend trả Response Envelope đã được http.js bóc sẵn.
 */
import { get, post, put, patch, del } from "../core/http.js";
import { session } from "../core/session.js";


const CLINIC_OFFSET = "+07:00"; // Asia/Ho_Chi_Minh, Việt Nam không có DST

const num = (v) => {
  if (v === null || v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const str = (v) => (v === null || v === undefined ? null : String(v));
const list = (v) => (Array.isArray(v) ? v : []);

/** Backend source (ONLINE|PHONE|SOCIAL|WALK_IN) → nhãn nguồn của frontend. */
function mapSource(source) {
  if (source === "ONLINE") return "CUSTOMER";
  if (source === "PHONE") return "RECEPTION";
  return source || "CUSTOMER";
}

function mapService(s) {
  return {
    id: String(s.serviceId),
    name: s.name,
    group: "Dịch vụ",
    duration: Number(s.duration) || 0,
    price: Number(s.price) || 0,
    followupCycleDays: s.followupCycleDays ?? null,
    isActive: true,
  };
}

function mapDoctor(d) {
  return {
    id: String(d.staffId),
    name: d.fullName || d.username,
    title: "Bác sĩ",
    username: d.username,
    isActive: true,
  };
}

function mapServiceItem(s, index) {
  return {
    id: s.serviceId != null ? String(s.serviceId) : `TEMP-${index}`,
    name: s.serviceName || "Dịch vụ tạm",
    duration: Number(s.durationSnapshot) || 0,
    price: Number(s.priceSnapshot) || 0,
    isTemporary: !!s.isTemporary,
  };
}

function mapAppointment(a) {
  const services = list(a.services).map(mapServiceItem);
  return {
    id: String(a.appointmentId),
    code: a.appointmentCode,
    patientName: a.patientName,
    phone: a.bookedByPhone,
    serviceIds: services.filter((s) => !s.isTemporary).map((s) => s.id),
    services,
    doctorId: str(a.doctorId),
    doctorName: a.doctorName || null,
    doctorAutoAssigned: !!a.doctorAutoAssigned,
    chairId: a.chairName || str(a.chairId),
    chairIdNum: str(a.chairId),
    start: a.dateTime,
    duration: Number(a.duration) || 0,
    endTime: a.endTime,
    status: a.status,
    source: mapSource(a.source),
    isPriority: !!a.isPriority,
    holdUntil: a.holdUntil || null,
    cancelReason: a.cancelReason || null,
    note: a.note || "",
    createdAt: a.createdAt,
    actualArrivalAt: a.actualArrivalAt || null,
    canModify: !!a.canModify,
    hasLeaveConflict: !!a.hasLeaveConflict,
  };
}

/** "08:30" + "2026-11-20" → ISO có offset cố định +07:00. */
function atClinicTime(dateKey, hhmm) {
  const time = String(hhmm || "00:00").slice(0, 5);
  return `${dateKey}T${time}:00${CLINIC_OFFSET}`;
}

function mapSlots(data) {
  const dateKey = data?.date || data?.days?.[0]?.date;
  const raw = list(data?.days?.[0]?.slots).length ? data.days[0].slots : list(data?.slots);
  const slots = raw.map((s) => ({
    start: atClinicTime(dateKey, s.startTime),
    end: s.endTime ? atClinicTime(dateKey, s.endTime) : null,
    available: !!s.available,
    doctorId: str(s.doctorId),
    doctorName: s.doctorName || null,
    availableChairId: s.availableChairId ?? null,
  }));
  return {
    date: dateKey,
    duration: Number(data?.totalCalculatedDuration ?? data?.totalDurationMinutes ?? data?.duration) || 0,
    isNewPatient: !!data?.isNewPatient,
    holiday: !!data?.holiday,
    holidayName: data?.holidayName || null,
    slots,
  };
}

function patientInfoOf(patient) {
  if (!patient?.fullName) return undefined;
  return {
    fullName: patient.fullName,
    birthYear: Number(patient.birthYear),
    ...(patient.relation ? { relation: patient.relation } : {}),
    ...(patient.isGuardian ? { isGuardian: true } : {}),
  };
}

function serviceIdsOf(ids) {
  return list(ids).map(num).filter((x) => x !== undefined);
}

/** Lễ tân L2: nguồn của UI → source hợp lệ của backend. */
function staffSourceOf(source) {
  if (source === "WALK_IN") return "WALK_IN";
  if (source === "SOCIAL") return "SOCIAL";
  if (source === "FOLLOW_UP") return "FOLLOW_UP";
  return "PHONE"; // RECEPTION / EMERGENCY đặt qua quầy/điện thoại
}

/* ---------- CSKH (8.1): chuẩn hóa DTO care/* ---------- */
const id = (v) => (v === null || v === undefined ? null : String(v));

function mapCareTask(t) {
  return {
    taskId: id(t.taskId),
    taskType: t.taskType,
    source: t.source,
    status: t.status,
    overdue: !!t.overdue,
    overdueMinutes: Number(t.overdueMinutes) || 0,
    scheduledAt: t.scheduledAt || null,
    visibleFrom: t.visibleFrom || null,
    slaDeadline: t.slaDeadline || null,
    createdAt: t.createdAt || null,
    completedAt: t.completedAt || null,
    resultNote: t.resultNote || null,
    medicalRequestNote: t.medicalRequestNote || null,
    medicalResponseNote: t.medicalResponseNote || null,
    scenarioCategory: t.scenarioCategory || null,
    appointmentId: id(t.appointmentId),
    appointmentTime: t.appointmentTime || null,
    doctorId: id(t.doctorId),
    doctorName: t.doctorName || null,
    patientId: id(t.patientId),
    patientName: t.patientName || null,
    customerId: id(t.customerId),
    phone: t.phone || null,
    optedOut: !!t.optedOut,
    assigneeId: id(t.assigneeId),
    assigneeName: t.assigneeName || null,
  };
}

function mapPage(page, mapper) {
  const p = page || {};
  return {
    items: list(p.items).map(mapper),
    total: Number(p.total) || 0,
    page: Number(p.page) || 0,
    size: Number(p.size) || 0,
  };
}

function mapUpcoming(a) {
  return {
    appointmentId: id(a.appointmentId),
    dateTime: a.dateTime || null,
    status: a.status,
    note: a.note || null,
    patientId: id(a.patientId),
    patientName: a.patientName || null,
    patientAge: a.patientAge ?? null,
    customerId: id(a.customerId),
    phone: a.phone || null,
    doctorName: a.doctorName || null,
    services: a.services || null,
    hasMinorSurgery: !!a.hasMinorSurgery,
    confirmedByCall: !!a.confirmedByCall,
    optedOut: !!a.optedOut,
  };
}

function mapCustomerSummary(c) {
  return {
    customerId: id(c.customerId),
    phone: c.phone || null,
    blacklisted: !!c.blacklisted,
    patientNames: c.patientNames || "",
  };
}

function mapOptOut(o) {
  return {
    optOutId: id(o.optOutId),
    channel: o.channel,
    excludedNotifTypes: list(o.excludedNotifTypes),
    reason: o.reason || null,
    createdAt: o.createdAt || null,
    createdBy: id(o.createdBy),
  };
}

function mapNotificationLog(n) {
  return {
    notifId: id(n.notifId),
    customerId: id(n.customerId),
    appointmentId: id(n.appointmentId),
    careTaskId: id(n.careTaskId),
    notifType: n.notifType,
    channel: n.channel,
    recipientPhone: n.recipientPhone || null,
    content: n.content || null,
    status: n.status,
    errorCode: n.errorCode || null,
    providerMsgId: n.providerMsgId || null,
    createdAt: n.createdAt || null,
    sentAt: n.sentAt || null,
  };
}

function mapFeedback(f) {
  return {
    feedbackId: id(f.feedbackId),
    appointmentId: id(f.appointmentId),
    patientId: id(f.patientId),
    patientName: f.patientName || null,
    customerId: id(f.customerId),
    doctorId: id(f.doctorId),
    doctorName: f.doctorName || null,
    ratingScore: f.ratingScore ?? null,
    comment: f.comment || null,
    alert: !!f.alert,
    hidden: !!f.hidden,
    createdAt: f.createdAt || null,
    complaintId: id(f.complaintId),
    complaintStatus: f.complaintStatus || null,
  };
}

function mapComplaint(c) {
  return {
    complaintId: id(c.complaintId),
    patientId: id(c.patientId),
    patientName: c.patientName || null,
    phone: c.phone || null,
    feedbackId: id(c.feedbackId),
    ratingScore: c.ratingScore ?? null,
    content: c.content || null,
    severity: c.severity || null,
    handlerId: id(c.handlerId),
    handlerName: c.handlerName || null,
    actionTaken: c.actionTaken || null,
    result: c.result || null,
    status: c.status || null,
    slaDeadline: c.slaDeadline || null,
    overdue: !!c.overdue,
    hidden: !!c.hidden,
    createdAt: c.createdAt || null,
    closedAt: c.closedAt || null,
  };
}

function mapDashboard(d) {
  const v = d || {};
  return {
    waitingTasks: Number(v.waitingTasks) || 0,
    inProgressTasks: Number(v.inProgressTasks) || 0,
    needsMedicalTasks: Number(v.needsMedicalTasks) || 0,
    overdueTasks: Number(v.overdueTasks) || 0,
    openComplaints: Number(v.openComplaints) || 0,
    overdueComplaints: Number(v.overdueComplaints) || 0,
    alertFeedbacks: Number(v.alertFeedbacks) || 0,
    failedNotifications24h: Number(v.failedNotifications24h) || 0,
    redAlerts: list(v.redAlerts).map(mapFeedback),
    latestFeedback: list(v.latestFeedback).map(mapFeedback),
  };
}

function mapCareReport(r) {
  const v = r || {};
  return {
    from: v.from || null,
    to: v.to || null,
    tasksByStatus: v.tasksByStatus || {},
    tasksByType: v.tasksByType || {},
    overdueOpenTasks: Number(v.overdueOpenTasks) || 0,
    notificationsByChannelAndStatus: v.notificationsByChannelAndStatus || {},
    notificationSuccessRate: v.notificationSuccessRate ?? null,
    feedbackCount: Number(v.feedbackCount) || 0,
    averageRating: v.averageRating ?? null,
    alertFeedbackCount: Number(v.alertFeedbackCount) || 0,
    complaintsByStatus: v.complaintsByStatus || {},
    overdueTasks: list(v.overdueTasks).map(mapCareTask),
    appointmentsByStatus: v.appointmentsByStatus || {},
    noShowCount: Number(v.noShowCount) || 0,
  };
}

function mapCustomerOverview(o) {
  const v = o || {};
  return {
    customerId: id(v.customerId),
    phone: v.phone || null,
    blacklisted: !!v.blacklisted,
    createdAt: v.createdAt || null,
    patients: list(v.patients).map((p) => ({
      patientId: id(p.patientId),
      fullName: p.fullName,
      birthYear: p.birthYear ?? null,
      gender: p.gender || null,
    })),
    appointmentCounts: v.appointmentCounts || {},
    activeNoShowCount: Number(v.activeNoShowCount) || 0,
    activeOptOuts: list(v.activeOptOuts).map(mapOptOut),
    recentVisits: list(v.recentVisits).map((x) => ({
      appointmentId: id(x.appointmentId),
      dateTime: x.dateTime || null,
      doctorName: x.doctorName || null,
      patientName: x.patientName || null,
      services: x.services || null,
      status: x.status || null,
    })),
    recentTasks: list(v.recentTasks).map(mapCareTask),
    recentNotifications: list(v.recentNotifications).map(mapNotificationLog),
    recentFeedback: list(v.recentFeedback).map(mapFeedback),
    reputationTier: v.reputationTier || "NORMAL",
    reputationLabel: v.reputationLabel || "Bình thường",
  };
}

export const live = {
  /* ---------- Auth / OTP ---------- */
  async staffLogin(username, password) {
    const r = await post("/api/v1/auth/staff/login", { username, password });
    return {
      token: r.accessToken,
      staff: {
        id: str(r.userId),
        name: r.fullName || r.username,
        role: r.role,
        username: r.username,
        email: r.email || "",
        phone: r.phone || "",
        permissions: list(r.permissions),
      },
    };
  },

  async staffLogout() {
    return post("/api/v1/auth/staff/logout", {});
  },

  async checkPhone(phone) {
    try {
      const r = await post("/api/v1/auth/customer/check-phone", { phone });
      return {
        phone: r.phone || phone,
        isBlacklisted: !!r.blacklisted,
        hasProfile: !!r.existingCustomer,
        suggestedDoctorId: str(r.suggestedDoctorId),
        suggestedDoctorName: r.suggestedDoctorName || null,
        lastVisit: null,
        patients: list(r.patients),
      };
    } catch (ex) {
      if (ex?.status === 403 && ex?.code === "CUSTOMER_BLACKLISTED") {
        return {
          phone,
          isBlacklisted: true,
          hasProfile: true,
          message: ex.message,
          suggestedDoctorId: null,
          suggestedDoctorName: null,
          lastVisit: null,
          patients: [],
        };
      }
      throw ex;
    }
  },

  async requestOtp(phone, purpose = "BOOKING") {
    const r = await post("/api/v1/auth/otp/request", { phone, purpose: purpose || "BOOKING" });
    return {
      sent: true,
      expiresIn: (Number(r.expireMinutes) || 5) * 60,
      resendAfter: 60,
      channel: "ZALO_ZNS",
      prototypeOtp: r.prototypeOtp || null,
    };
  },

  async verifyOtp(payload) {
    const purpose = payload.purpose || "BOOKING";
    const r = await post("/api/v1/auth/otp/verify", {
      phone: payload.phone,
      otp: payload.code,
      purpose,
      ...(purpose === "BOOKING" || payload.consent
        ? {
            consent: {
              accepted: !!payload.consent,
              policyVersion: "v1.0-2026",
              channel: "WEB_PORTAL",
              consentedBy: payload.phone,
              relation: payload.patient?.relation || "SELF",
              isGuardian: !!payload.patient?.isGuardian,
            },
          }
        : {}),
    });
    return {
      token: r.accessToken,
      customer: {
        id: str(r.customerId),
        phone: r.phone || payload.phone,
        name: payload.patient?.fullName || r.fullName || null,
        isBlacklisted: !!r.isBlacklisted,
      },
    };
  },

  /* ---------- Danh mục công khai ---------- */
  async services() {
    return list(await get("/api/v1/public/services")).map(mapService);
  },

  async doctors() {
    return list(await get("/api/v1/public/doctors")).map(mapDoctor);
  },

  async slots({ date, serviceIds, doctorId, phone, patientFullName, birthYear, isNewPatient, asStaff }) {
    const q = new URLSearchParams([
      ["date", date],
      ...serviceIdsOf(serviceIds).map((id) => ["serviceIds", String(id)]),
      ...(num(doctorId) !== undefined ? [[ "doctorId", String(num(doctorId)) ]] : []),
      ...(phone ? [["phone", phone]] : []),
      ...(patientFullName ? [["patientFullName", patientFullName]] : []),
      ...(birthYear ? [[ "birthYear", String(birthYear) ]] : []),
      ...(isNewPatient ? [[ "isNewPatient", "true" ]] : []),
    ]);
    const data = await get("/api/v1/public/appointments/available-slots", q, asStaff ? { auth: "staff" } : {});
    return mapSlots(data);
  },

  /* ---------- Khách hàng ---------- */
  async createAppointment(payload) {
    const r = await post("/api/v1/customer/appointments", {
      bookingFor: payload.patient?.relation ? "RELATIVE" : "SELF",
      patientInfo: patientInfoOf(payload.patient),
      staffId: num(payload.doctorId),
      dateTime: payload.start,
      serviceIds: serviceIdsOf(payload.serviceIds),
      note: payload.patient?.note || undefined,
    });
    return { ...mapAppointment(r), notifyStatus: "SENT" };
  },

  async myAppointments({ scope }) {
    const tab = scope === "past" ? "PAST" : "UPCOMING";
    const data = await get("/api/v1/customer/appointments", { tab });
    return { scope, items: list(data).map(mapAppointment) };
  },

  appointmentIcs(id) {
    return get(`/api/v1/customer/appointments/${id}/ics`);
  },

  async reschedule(id, payload) {
    const r = await put(`/api/v1/customer/appointments/${id}/reschedule`, {
      dateTime: payload.start,
      staffId: num(payload.doctorId),
      note: payload.note || undefined,
    });
    return mapAppointment(r);
  },

  async cancel(id, reason) {
    const body = reason && String(reason).trim() ? { cancelReason: String(reason).trim() } : {};
    const r = await patch(`/api/v1/customer/appointments/${id}/cancel`, body);
    return mapAppointment(r);
  },

  /* ---------- Lễ tân ---------- */
  async staffAppointments(params = {}) {
    const data = await get("/api/v1/staff/appointments", {
      ...(params.date ? { date: params.date } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(num(params.doctorId) !== undefined ? { doctorId: num(params.doctorId) } : {}),
      ...(num(params.chairId) !== undefined ? { chairId: num(params.chairId) } : {}),
      ...(params.onlyLeaveConflict ? { onlyLeaveConflict: true } : {}),
    });
    return { items: list(data).map(mapAppointment) };
  },

  async staffCreate(payload) {
    const svcIds = serviceIdsOf(payload.serviceIds);
    const body = {
      source: staffSourceOf(payload.source),
      phone: payload.phone,
      patientInfo: patientInfoOf(payload.patient),
      staffId: num(payload.doctorId),
      ...(payload.start ? { dateTime: payload.start } : {}),
      ...(svcIds.length ? { serviceIds: svcIds } : {}),
      ...(payload.temporaryService
        ? {
            temporaryService: {
              durationMinutes: Number(payload.temporaryService.durationMinutes) || 30,
              description: payload.temporaryService.description || "Khám vãng lai",
            },
          }
        : {}),
      isPriority: !!payload.isPriority,
      note: payload.note || undefined,
    };
    const r = await post("/api/v1/staff/appointments", body);
    return mapAppointment(r);
  },

  async staffConfirm(id, payload = {}) {
    const r = await patch(`/api/v1/staff/appointments/${id}/confirm`, {
      ...(num(payload.doctorId) !== undefined ? { staffId: num(payload.doctorId) } : {}),
      // Ghế GH1..GH4 là dữ liệu mock; backend tự gán/giữ ghế khi không truyền chairId.
      ...(num(payload.chairId) !== undefined ? { chairId: num(payload.chairId) } : {}),
    });
    return mapAppointment(r);
  },

  async staffReschedule(id, payload) {
    const r = await put(`/api/v1/staff/appointments/${id}/reschedule`, {
      dateTime: payload.start,
      staffId: num(payload.doctorId),
      ...(num(payload.chairId) !== undefined ? { chairId: num(payload.chairId) } : {}),
      note: payload.note || undefined,
    });
    return mapAppointment(r);
  },

  async staffCancel(id, cancelReason) {
    const r = await patch(`/api/v1/staff/appointments/${id}/cancel`, { cancelReason });
    return mapAppointment(r);
  },

  async checkIn(id) {
    return mapAppointment(await patch(`/api/v1/staff/appointments/${id}/check-in`));
  },

  async noShow(id) {
    return mapAppointment(await patch(`/api/v1/staff/appointments/${id}/no-show`));
  },

  async reverseNoShow(id, reversedReason) {
    const r = await post(`/api/v1/staff/appointments/${id}/reverse-no-show`, { reversedReason });
    return mapAppointment(r);
  },

  /** L3 cần danh sách bác sĩ nghỉ trong ngày → backend có /staff/leaves (trạng thái APPROVED). */
  async schedules(date) {
    const data = await get("/api/v1/staff/leaves", {
      status: "APPROVED",
      ...(date ? { fromDate: date, toDate: date } : {}),
    });
    const leaves = list(data).map((l) => ({
      doctorId: str(l.staffId),
      doctorName: l.doctorName,
      date: l.leaveDate,
      start: l.startTime,
      end: l.endTime,
      reason: l.reason,
    }));
    return { date, leaves };
  },

  /* ---------- Ghế nha, Ca làm việc, Nghỉ phép (B1, Q1) & Blacklist (Q2) ---------- */
  async staffChairs() {
    const data = await get("/api/v1/staff/chairs");
    return list(data).map((c) => ({
      id: str(c.chairId),
      name: c.name || `Ghế ${c.chairId}`,
      status: c.status || "ACTIVE",
    }));
  },

  async doctorSchedules(params = {}) {
    const staffId = num(params.staffId);
    const data = await get("/api/v1/staff/schedules", {
      ...(staffId !== undefined ? { staffId } : {}),
      ...(params.fromDate ? { fromDate: params.fromDate } : {}),
      ...(params.toDate ? { toDate: params.toDate } : {}),
      ...(params.status ? { status: params.status } : {}),
    });
    return list(data).map((s) => ({
      id: str(s.scheduleId),
      staffId: str(s.staffId),
      doctorName: s.doctorName,
      shiftDate: s.shiftDate,
      startTime: String(s.startTime || "").slice(0, 5),
      endTime: String(s.endTime || "").slice(0, 5),
      status: s.status,
    }));
  },

  async createSchedule(payload) {
    return post("/api/v1/staff/schedules", {
      staffId: num(payload.staffId),
      shiftDate: payload.shiftDate,
      startTime: payload.startTime,
      endTime: payload.endTime,
    });
  },

  async doctorRequestLeave(payload) {
    return post("/api/v1/doctor/leaves", {
      ...(num(payload.staffId) !== undefined ? { staffId: num(payload.staffId) } : {}),
      leaveDate: payload.leaveDate,
      startTime: payload.startTime,
      endTime: payload.endTime,
      reason: payload.reason,
    });
  },

  async staffLeaves(params = {}) {
    const data = await get("/api/v1/staff/leaves", {
      ...(num(params.staffId) !== undefined ? { staffId: num(params.staffId) } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.fromDate ? { fromDate: params.fromDate } : {}),
      ...(params.toDate ? { toDate: params.toDate } : {}),
    });
    return list(data).map((l) => ({
      id: str(l.leaveId),
      staffId: str(l.staffId),
      doctorName: l.doctorName,
      leaveDate: l.leaveDate,
      startTime: String(l.startTime || "").slice(0, 5),
      endTime: String(l.endTime || "").slice(0, 5),
      reason: l.reason,
      status: l.status,
      approvedByName: l.approvedByName || null,
      approvedAt: l.approvedAt || null,
    }));
  },

  async approveLeave(id, decision) {
    return patch(`/api/v1/manager/leaves/${id}/approval`, { decision });
  },

  async leaveConflicts(params = {}) {
    const data = await get("/api/v1/staff/appointments/leave-conflicts", {
      ...(num(params.staffId) !== undefined ? { staffId: num(params.staffId) } : {}),
      ...(num(params.leaveId) !== undefined ? { leaveId: num(params.leaveId) } : {}),
    });
    return list(data).map((c) => ({
      appointmentId: str(c.appointmentId),
      appointmentCode: c.appointmentCode,
      patientName: c.patientName,
      phone: c.bookedByPhone,
      doctorName: c.doctorName,
      dateTime: c.dateTime,
      endTime: c.endTime,
      leaveId: str(c.leaveId),
      leaveDate: c.leaveDate,
      leaveStartTime: String(c.leaveStartTime || "").slice(0, 5),
      leaveEndTime: String(c.leaveEndTime || "").slice(0, 5),
      leaveReason: c.leaveReason,
    }));
  },

  async managerBlacklist() {
    const data = await get("/api/v1/manager/blacklist");
    return list(data).map((b) => ({
      customerId: str(b.customerId),
      phone: b.phone,
      patientNames: list(b.patientNames),
      activeNoShowCount: Number(b.activeNoShowCountInWindow ?? b.activeNoShowCount ?? 0),
      threshold: Number(b.threshold ?? 3),
      windowMonths: Number(b.windowMonths ?? 12),
      stillExceedsThreshold: !!b.stillExceedsThreshold,
      isBlacklisted: b.isBlacklisted !== false,
    }));
  },

  async unlockBlacklist(customerId, reason) {
    return post(`/api/v1/manager/blacklist/${customerId}/unlock`, { reason });
  },

  /* ---------- CSKH 8.1 — công việc chăm sóc (L5) ---------- */
  async staffCareTasks(params = {}) {
    const data = await get("/api/v1/staff/care/tasks", {
      ...(params.status ? { status: params.status } : {}),
      ...(params.type ? { type: params.type } : {}),
      ...(params.overdue !== undefined ? { overdue: !!params.overdue } : {}),
      ...(num(params.assigneeId) !== undefined ? { assigneeId: num(params.assigneeId) } : {}),
      ...(params.includeNotYetDue ? { includeNotYetDue: true } : {}),
      page: Number(params.page) || 0,
      size: Number(params.size) || 20,
    });
    return mapPage(data, mapCareTask);
  },

  async staffCareTask(taskId) {
    return mapCareTask(await get(`/api/v1/staff/care/tasks/${taskId}`));
  },

  async startTask(taskId) {
    return mapCareTask(await patch(`/api/v1/staff/care/tasks/${taskId}/start`));
  },

  async requestMedical(taskId, note) {
    return mapCareTask(await patch(`/api/v1/staff/care/tasks/${taskId}/request-medical-support`, { note }));
  },

  async closeTask(taskId, resultNote) {
    return mapCareTask(await patch(`/api/v1/staff/care/tasks/${taskId}/close`, { resultNote }));
  },

  async sendRecall(taskId) {
    return mapCareTask(await post(`/api/v1/staff/care/tasks/${taskId}/send-recall`, {}));
  },

  async careUpcoming(hours = 48) {
    return list(await get("/api/v1/staff/care/upcoming-appointments", { hours })).map(mapUpcoming);
  },

  async confirmCall(appointmentId, resultNote) {
    return mapCareTask(await post(`/api/v1/staff/care/upcoming-appointments/${appointmentId}/confirm-call`, { resultNote }));
  },

  /* ---------- CSKH 8.1 — dashboard, phản hồi, khiếu nại (L6) ---------- */
  async careDashboard() {
    return mapDashboard(await get("/api/v1/staff/care/dashboard"));
  },

  async careFeedback(params = {}) {
    const data = await get("/api/v1/staff/care/feedback", {
      ...(params.alertOnly ? { alertOnly: true } : {}),
      ...(params.includeHidden ? { includeHidden: true } : {}),
      page: Number(params.page) || 0,
      size: Number(params.size) || 20,
    });
    return mapPage(data, mapFeedback);
  },

  async careComplaints(params = {}) {
    const data = await get("/api/v1/staff/care/complaints", {
      ...(params.status ? { status: params.status } : {}),
      ...(params.includeHidden ? { includeHidden: true } : {}),
      page: Number(params.page) || 0,
      size: Number(params.size) || 20,
    });
    return mapPage(data, mapComplaint);
  },

  async careComplaint(complaintId) {
    return mapComplaint(await get(`/api/v1/staff/care/complaints/${complaintId}`));
  },

  async createComplaint(payload) {
    return mapComplaint(await post("/api/v1/staff/care/complaints", {
      patientId: num(payload.patientId),
      ...(num(payload.feedbackId) !== undefined ? { feedbackId: num(payload.feedbackId) } : {}),
      content: payload.content,
      ...(payload.severity ? { severity: payload.severity } : {}),
    }));
  },

  async complaintStatus(complaintId, payload = {}) {
    return mapComplaint(await patch(`/api/v1/staff/care/complaints/${complaintId}/status`, {
      status: payload.status,
      ...(payload.actionTaken ? { actionTaken: payload.actionTaken } : {}),
      ...(payload.result ? { result: payload.result } : {}),
    }));
  },

  /* ---------- CSKH 8.1 — khách hàng, opt-out, nhật ký tin ---------- */
  async careCustomers(q) {
    const data = await get("/api/v1/staff/care/customers", q ? { q } : {});
    return list(data).map(mapCustomerSummary);
  },

  async careCustomer(customerId) {
    return mapCustomerOverview(await get(`/api/v1/staff/care/customers/${customerId}`));
  },

  async careOptOut(customerId, payload = {}) {
    return put(`/api/v1/staff/care/customers/${customerId}/opt-out`, {
      optedOut: !!payload.optedOut,
      ...(payload.reason ? { reason: payload.reason } : {}),
      ...(payload.channel ? { channel: payload.channel } : {}),
    });
  },

  async careNotificationLogs(params = {}) {
    const data = await get("/api/v1/staff/care/notification-logs", {
      ...(num(params.customerId) !== undefined ? { customerId: num(params.customerId) } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.type ? { type: params.type } : {}),
      ...(params.from ? { from: params.from } : {}),
      ...(params.to ? { to: params.to } : {}),
      page: Number(params.page) || 0,
      size: Number(params.size) || 20,
    });
    return mapPage(data, mapNotificationLog);
  },

  /* ---------- CSKH 8.1 — bác sĩ hỗ trợ chuyên môn & quản lý ---------- */
  async doctorCareTasks() {
    return list(await get("/api/v1/doctor/care/medical-support-tasks")).map(mapCareTask);
  },

  async medicalResponse(taskId, note) {
    return mapCareTask(await patch(`/api/v1/doctor/care/tasks/${taskId}/medical-response`, { note }));
  },

  async managerCareSummary(params = {}) {
    const data = await get("/api/v1/manager/care/reports/summary", {
      ...(params.from ? { from: params.from } : {}),
      ...(params.to ? { to: params.to } : {}),
    });
    return mapCareReport(data);
  },

  async hideFeedback(feedbackId, reason) {
    return patch(`/api/v1/manager/care/feedback/${feedbackId}/hide`, { reason });
  },

  async unhideFeedback(feedbackId, reason) {
    return patch(`/api/v1/manager/care/feedback/${feedbackId}/unhide`, { reason });
  },

  async hideComplaint(complaintId, reason) {
    return patch(`/api/v1/manager/care/complaints/${complaintId}/hide`, { reason });
  },

  async unhideComplaint(complaintId, reason) {
    return patch(`/api/v1/manager/care/complaints/${complaintId}/unhide`, { reason });
  },

  /* ---------- 8.1 bổ sung: Hồ sơ Bệnh nhân 360, K8, K9, UC-14 B2, CSV & Audit Log ---------- */
  async staffPatients(params = {}) {
    const data = await get("/api/v1/staff/patients", {
      ...(params.q ? { q: params.q } : {}),
      page: Number(params.page) || 0,
      size: Number(params.size) || 20,
    });
    return mapPage(data, (p) => ({ ...p, patientId: id(p.patientId), customerId: id(p.customerId) }));
  },

  async patient360(patientId) {
    const p = await get(`/api/v1/staff/patients/${patientId}/360`);
    return { ...p, patientId: id(p.patientId), customerId: id(p.customerId) };
  },

  async createPatient(payload) {
    return post("/api/v1/staff/patients", payload);
  },

  async updatePatient(patientId, payload) {
    return put(`/api/v1/staff/patients/${patientId}`, payload);
  },

  async customerPatients() {
    return list(await get("/api/v1/customer/patients"));
  },

  async submitCustomerFeedback(appointmentId, payload) {
    return post(`/api/v1/customer/appointments/${appointmentId}/feedback`, payload);
  },

  async publicFeedbackInfo(token) {
    return get(`/api/v1/public/feedback/${encodeURIComponent(token)}`);
  },

  async submitPublicFeedback(token, payload) {
    return post(`/api/v1/public/feedback/${encodeURIComponent(token)}`, payload);
  },

  async doctorExamContext(appointmentId) {
    return get(`/api/v1/doctor/appointments/${appointmentId}/exam-context`);
  },

  async doctorCompleteTreatment(appointmentId, payload) {
    return post(`/api/v1/doctor/appointments/${appointmentId}/complete-treatment`, payload);
  },

  async managerReportCsv(params = {}) {
    return get("/api/v1/manager/care/reports/export.csv", {
      ...(params.from ? { from: params.from } : {}),
      ...(params.to ? { to: params.to } : {}),
    });
  },

  async managerAuditLogs(params = {}) {
    const data = await get("/api/v1/manager/audit-logs", {
      ...(params.actorType ? { actorType: params.actorType } : {}),
      ...(params.actionType ? { actionType: params.actionType } : {}),
      ...(params.targetEntity ? { targetEntity: params.targetEntity } : {}),
      ...(params.targetId ? { targetId: params.targetId } : {}),
      ...(params.from ? { from: params.from } : {}),
      ...(params.to ? { to: params.to } : {}),
      page: Number(params.page) || 0,
      size: Number(params.size) || 20,
    });
    return mapPage(data, (a) => ({ ...a, logId: id(a.logId) }));
  },

  /* ---------- 9.1 / 9.2: Tài khoản cá nhân (FR-02), Dashboard (N2), Q3, Q4 & K8 IDOR ---------- */
  async authMe() {
    return get("/api/v1/auth/me");
  },

  async updateStaffProfile(payload) {
    return put("/api/v1/auth/staff/profile", payload);
  },

  async changeStaffPassword(payload) {
    return post("/api/v1/auth/staff/change-password", payload);
  },

  async customerPatientById(patientId) {
    return get(`/api/v1/customer/patients/${patientId}`);
  },

  async dashboardSummary() {
    return get("/api/v1/staff/dashboard/summary");
  },

  async managerStaffAccounts(params = {}) {
    return list(await get("/api/v1/manager/staff-accounts", {
      ...(params.role ? { role: params.role } : {}),
      ...(params.status !== undefined && params.status !== "" ? { status: params.status } : {}),
      ...(params.q ? { q: params.q } : {}),
    })).map((s) => ({ ...s, staffId: id(s.staffId) }));
  },

  async createStaffAccount(payload) {
    const s = await post("/api/v1/manager/staff-accounts", payload);
    return { ...s, staffId: id(s.staffId) };
  },

  async updateStaffAccount(staffId, payload) {
    const s = await put(`/api/v1/manager/staff-accounts/${staffId}`, payload);
    return { ...s, staffId: id(s.staffId) };
  },

  async updateStaffStatus(staffId, payload) {
    const s = await patch(`/api/v1/manager/staff-accounts/${staffId}/status`, payload);
    return { ...s, staffId: id(s.staffId) };
  },

  async managerRoles() {
    return get("/api/v1/manager/roles");
  },

  async updateRolePermissions(roleName, permissions) {
    return put(`/api/v1/manager/roles/${encodeURIComponent(roleName)}/permissions`, { permissions });
  },

  async managerServices() {
    return list(await get("/api/v1/manager/services")).map((s) => ({ ...s, serviceId: id(s.serviceId) }));
  },

  async createService(payload) {
    return post("/api/v1/manager/services", payload);
  },

  async updateService(serviceId, payload) {
    return put(`/api/v1/manager/services/${serviceId}`, payload);
  },

  async toggleService(serviceId, isActive) {
    return patch(`/api/v1/manager/services/${serviceId}/status`, { isActive });
  },

  async managerConfigs() {
    return list(await get("/api/v1/manager/configs"));
  },

  async updateConfigs(items) {
    return list(await put("/api/v1/manager/configs", { items }));
  },

  async managerHolidays() {
    return list(await get("/api/v1/manager/holidays")).map((h) => ({ ...h, holidayId: id(h.holidayId) }));
  },

  async createHoliday(payload) {
    return post("/api/v1/manager/holidays", payload);
  },

  async updateHoliday(holidayId, payload) {
    return put(`/api/v1/manager/holidays/${holidayId}`, payload);
  },

  async deleteHoliday(holidayId) {
    return del(`/api/v1/manager/holidays/${holidayId}`);
  },

  async managerChairs() {
    return list(await get("/api/v1/manager/chairs")).map((c) => ({ ...c, chairId: id(c.chairId) }));
  },

  async createChair(payload) {
    return post("/api/v1/manager/chairs", payload);
  },

  async updateChair(chairId, payload) {
    return put(`/api/v1/manager/chairs/${chairId}`, payload);
  },
};
