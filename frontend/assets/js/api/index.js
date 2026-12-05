/**
 * API service layer — ánh xạ 1-1 endpoint 5.3 dùng cho phân hệ Đặt lịch (7.2).
 * - mode "mock": gọi MockAdapter (localStorage), không cần backend.
 * - mode "live": gọi backend 7.1 qua LiveAdapter (api/live.js) — nơi duy nhất
 *   chuyển đổi shape giữa hợp đồng 5.3 và shape nội bộ của màn hình.
 */
import { get, post, put, patch, del } from "../core/http.js";
import { isMock } from "../config.js";
import { live } from "./live.js";

/** Chọn nhánh Mock hay Live tại thời điểm gọi (đổi mode không cần tải lại module). */
const route = (mockFn, liveFn) => (...args) => (isMock() ? mockFn(...args) : liveFn(...args));

export const api = {
  /* ---------- Auth / OTP ---------- */
  staffLogin: route(
    (username, password) => post("/api/v1/auth/staff/login", { username, password }),
    live.staffLogin,
  ),
  staffLogout: route(
    () => post("/api/v1/auth/staff/logout", {}),
    live.staffLogout,
  ),
  checkPhone: route(
    (phone) => post("/api/v1/auth/customer/check-phone", { phone }),
    live.checkPhone,
  ),
  requestOtp: route(
    (phone, purpose = "BOOKING") => post("/api/v1/auth/otp/request", { phone, purpose }),
    live.requestOtp,
  ),
  verifyOtp: route(
    (payload) => post("/api/v1/auth/otp/verify", payload),
    live.verifyOtp,
  ),

  /* ---------- Danh mục công khai ---------- */
  services: route(() => get("/api/v1/public/services"), live.services),
  doctors: route(() => get("/api/v1/public/doctors"), live.doctors),
  slots: route(
    ({ date, serviceIds, doctorId }) => {
      const q = new URLSearchParams([
        ["date", date],
        ...((serviceIds || []).map((id) => ["serviceIds", id])),
        ...(doctorId ? [["doctorId", doctorId]] : []),
      ]);
      return get("/api/v1/public/appointments/available-slots", q);
    },
    live.slots,
  ),

  /* ---------- Khách hàng ---------- */
  createAppointment: route(
    (payload) => post("/api/v1/customer/appointments", payload),
    live.createAppointment,
  ),
  myAppointments: route(
    ({ phone, scope }) => get("/api/v1/customer/appointments", { phone, scope }),
    live.myAppointments,
  ),
  appointmentIcs: route(
    (id) => get(`/api/v1/customer/appointments/${id}/ics`),
    live.appointmentIcs,
  ),
  reschedule: route(
    (id, payload) => put(`/api/v1/customer/appointments/${id}/reschedule`, payload),
    live.reschedule,
  ),
  cancel: route(
    (id, reason) => patch(`/api/v1/customer/appointments/${id}/cancel`, reason ? { reason } : {}),
    live.cancel,
  ),

  /* ---------- Lễ tân ---------- */
  staffAppointments: route(
    (params) => get("/api/v1/staff/appointments", params),
    live.staffAppointments,
  ),
  staffCreate: route(
    (payload) => post("/api/v1/staff/appointments", payload),
    live.staffCreate,
  ),
  staffConfirm: route(
    (id, payload) => patch(`/api/v1/staff/appointments/${id}/confirm`, payload),
    live.staffConfirm,
  ),
  staffReschedule: route(
    (id, payload) => put(`/api/v1/staff/appointments/${id}/reschedule`, payload),
    live.staffReschedule,
  ),
  staffCancel: route(
    (id, cancelReason) => patch(`/api/v1/staff/appointments/${id}/cancel`, { cancelReason }),
    live.staffCancel,
  ),
  checkIn: route(
    (id) => patch(`/api/v1/staff/appointments/${id}/check-in`, {}),
    live.checkIn,
  ),
  noShow: route(
    (id) => patch(`/api/v1/staff/appointments/${id}/no-show`, {}),
    live.noShow,
  ),
  reverseNoShow: route(
    (id, reversedReason) => post(`/api/v1/staff/appointments/${id}/reverse-no-show`, { reversedReason }),
    live.reverseNoShow,
  ),
  schedules: route(
    (date) => get("/api/v1/staff/schedules", { date }),
    live.schedules,
  ),
  staffChairs: route(
    () => get("/api/v1/staff/chairs"),
    live.staffChairs,
  ),
  doctorSchedules: route(
    (params) => get("/api/v1/staff/doctor-schedules", params),
    live.doctorSchedules,
  ),
  createSchedule: route(
    (payload) => post("/api/v1/staff/schedules", payload),
    live.createSchedule,
  ),
  doctorRequestLeave: route(
    (payload) => post("/api/v1/doctor/leaves", payload),
    live.doctorRequestLeave,
  ),
  staffLeaves: route(
    (params) => get("/api/v1/staff/leaves", params),
    live.staffLeaves,
  ),
  approveLeave: route(
    (id, decision) => patch(`/api/v1/manager/leaves/${id}/approval`, { decision }),
    live.approveLeave,
  ),
  leaveConflicts: route(
    (params) => get("/api/v1/staff/appointments/leave-conflicts", params),
    live.leaveConflicts,
  ),
  managerBlacklist: route(
    () => get("/api/v1/manager/blacklist"),
    live.managerBlacklist,
  ),
  unlockBlacklist: route(
    (customerId, reason) => post(`/api/v1/manager/blacklist/${customerId}/unlock`, { reason }),
    live.unlockBlacklist,
  ),

  /* ---------- CSKH 8.1 — công việc chăm sóc, lịch sắp đến (L5) ---------- */
  staffCareTasks: route(
    (params) => get("/api/v1/staff/care/tasks", params),
    live.staffCareTasks,
  ),
  staffCareTask: route(
    (taskId) => get(`/api/v1/staff/care/tasks/${taskId}`),
    live.staffCareTask,
  ),
  startTask: route(
    (taskId) => patch(`/api/v1/staff/care/tasks/${taskId}/start`, {}),
    live.startTask,
  ),
  requestMedical: route(
    (taskId, note) => patch(`/api/v1/staff/care/tasks/${taskId}/request-medical-support`, { note }),
    live.requestMedical,
  ),
  closeTask: route(
    (taskId, resultNote) => patch(`/api/v1/staff/care/tasks/${taskId}/close`, { resultNote }),
    live.closeTask,
  ),
  sendRecall: route(
    (taskId) => post(`/api/v1/staff/care/tasks/${taskId}/send-recall`, {}),
    live.sendRecall,
  ),
  careUpcoming: route(
    (hours = 48) => get("/api/v1/staff/care/upcoming-appointments", { hours }),
    live.careUpcoming,
  ),
  confirmCall: route(
    (appointmentId, resultNote) => post(`/api/v1/staff/care/upcoming-appointments/${appointmentId}/confirm-call`, { resultNote }),
    live.confirmCall,
  ),

  /* ---------- CSKH 8.1 — dashboard, phản hồi, khiếu nại (L6) ---------- */
  careDashboard: route(
    () => get("/api/v1/staff/care/dashboard"),
    live.careDashboard,
  ),
  careFeedback: route(
    (params) => get("/api/v1/staff/care/feedback", params),
    live.careFeedback,
  ),
  careComplaints: route(
    (params) => get("/api/v1/staff/care/complaints", params),
    live.careComplaints,
  ),
  careComplaint: route(
    (complaintId) => get(`/api/v1/staff/care/complaints/${complaintId}`),
    live.careComplaint,
  ),
  createComplaint: route(
    (payload) => post("/api/v1/staff/care/complaints", payload),
    live.createComplaint,
  ),
  complaintStatus: route(
    (complaintId, payload) => patch(`/api/v1/staff/care/complaints/${complaintId}/status`, payload),
    live.complaintStatus,
  ),

  /* ---------- CSKH 8.1 — khách hàng, opt-out, nhật ký tin ---------- */
  careCustomers: route(
    (q) => get("/api/v1/staff/care/customers", q ? { q } : {}),
    live.careCustomers,
  ),
  careCustomer: route(
    (customerId) => get(`/api/v1/staff/care/customers/${customerId}`),
    live.careCustomer,
  ),
  careOptOut: route(
    (customerId, payload) => put(`/api/v1/staff/care/customers/${customerId}/opt-out`, payload),
    live.careOptOut,
  ),
  careNotificationLogs: route(
    (params) => get("/api/v1/staff/care/notification-logs", params),
    live.careNotificationLogs,
  ),

  /* ---------- CSKH 8.1 — bác sĩ hỗ trợ chuyên môn & quản lý ---------- */
  doctorCareTasks: route(
    () => get("/api/v1/doctor/care/medical-support-tasks"),
    live.doctorCareTasks,
  ),
  medicalResponse: route(
    (taskId, note) => patch(`/api/v1/doctor/care/tasks/${taskId}/medical-response`, { note }),
    live.medicalResponse,
  ),
  managerCareSummary: route(
    (params) => get("/api/v1/manager/care/reports/summary", params),
    live.managerCareSummary,
  ),
  hideFeedback: route(
    (feedbackId, reason) => patch(`/api/v1/manager/care/feedback/${feedbackId}/hide`, { reason }),
    live.hideFeedback,
  ),
  unhideFeedback: route(
    (feedbackId, reason) => patch(`/api/v1/manager/care/feedback/${feedbackId}/unhide`, { reason }),
    live.unhideFeedback,
  ),
  hideComplaint: route(
    (complaintId, reason) => patch(`/api/v1/manager/care/complaints/${complaintId}/hide`, { reason }),
    live.hideComplaint,
  ),
  unhideComplaint: route(
    (complaintId, reason) => patch(`/api/v1/manager/care/complaints/${complaintId}/unhide`, { reason }),
    live.unhideComplaint,
  ),

  /* ---------- 8.1 bổ sung: Hồ sơ Bệnh nhân 360, K8, K9, UC-14 B2, CSV & Audit Log ---------- */
  staffPatients: route(
    (params) => get("/api/v1/staff/patients", params),
    live.staffPatients,
  ),
  patient360: route(
    (patientId) => get(`/api/v1/staff/patients/${patientId}/360`),
    live.patient360,
  ),
  createPatient: route(
    (payload) => post("/api/v1/staff/patients", payload),
    live.createPatient,
  ),
  updatePatient: route(
    (patientId, payload) => put(`/api/v1/staff/patients/${patientId}`, payload),
    live.updatePatient,
  ),
  customerPatients: route(
    () => get("/api/v1/customer/patients"),
    live.customerPatients,
  ),
  submitCustomerFeedback: route(
    (appointmentId, payload) => post(`/api/v1/customer/appointments/${appointmentId}/feedback`, payload),
    live.submitCustomerFeedback,
  ),
  publicFeedbackInfo: route(
    (token) => get(`/api/v1/public/feedback/${encodeURIComponent(token)}`),
    live.publicFeedbackInfo,
  ),
  submitPublicFeedback: route(
    (token, payload) => post(`/api/v1/public/feedback/${encodeURIComponent(token)}`, payload),
    live.submitPublicFeedback,
  ),
  doctorExamContext: route(
    (appointmentId) => get(`/api/v1/doctor/appointments/${appointmentId}/exam-context`),
    live.doctorExamContext,
  ),
  doctorCompleteTreatment: route(
    (appointmentId, payload) => post(`/api/v1/doctor/appointments/${appointmentId}/complete-treatment`, payload),
    live.doctorCompleteTreatment,
  ),
  managerReportCsv: route(
    (params) => get("/api/v1/manager/care/reports/export.csv", params),
    live.managerReportCsv,
  ),
  managerAuditLogs: route(
    (params) => get("/api/v1/manager/audit-logs", params),
    live.managerAuditLogs,
  ),

  /* ---------- 9.1 / 9.2: Tài khoản cá nhân (FR-02), Dashboard (N2), Q3, Q4 & K8 IDOR ---------- */
  authMe: route(
    () => get("/api/v1/auth/me"),
    live.authMe,
  ),
  updateStaffProfile: route(
    (payload) => put("/api/v1/auth/staff/profile", payload),
    live.updateStaffProfile,
  ),
  changeStaffPassword: route(
    (payload) => post("/api/v1/auth/staff/change-password", payload),
    live.changeStaffPassword,
  ),
  customerPatientById: route(
    (patientId) => get(`/api/v1/customer/patients/${patientId}`),
    live.customerPatientById,
  ),
  dashboardSummary: route(
    () => get("/api/v1/staff/dashboard/summary"),
    live.dashboardSummary,
  ),
  managerStaffAccounts: route(
    (params) => get("/api/v1/manager/staff-accounts", params),
    live.managerStaffAccounts,
  ),
  createStaffAccount: route(
    (payload) => post("/api/v1/manager/staff-accounts", payload),
    live.createStaffAccount,
  ),
  updateStaffAccount: route(
    (id, payload) => put(`/api/v1/manager/staff-accounts/${id}`, payload),
    live.updateStaffAccount,
  ),
  updateStaffStatus: route(
    (id, payload) => patch(`/api/v1/manager/staff-accounts/${id}/status`, payload),
    live.updateStaffStatus,
  ),
  managerRoles: route(
    () => get("/api/v1/manager/roles"),
    live.managerRoles,
  ),
  updateRolePermissions: route(
    (roleName, permissions) => put(`/api/v1/manager/roles/${encodeURIComponent(roleName)}/permissions`, { permissions }),
    live.updateRolePermissions,
  ),
  managerServices: route(
    () => get("/api/v1/manager/services"),
    live.managerServices,
  ),
  createService: route(
    (payload) => post("/api/v1/manager/services", payload),
    live.createService,
  ),
  updateService: route(
    (id, payload) => put(`/api/v1/manager/services/${id}`, payload),
    live.updateService,
  ),
  toggleService: route(
    (id, isActive) => patch(`/api/v1/manager/services/${id}/status`, { isActive }),
    live.toggleService,
  ),
  managerConfigs: route(
    () => get("/api/v1/manager/configs"),
    live.managerConfigs,
  ),
  updateConfigs: route(
    (items) => put("/api/v1/manager/configs", { items }),
    live.updateConfigs,
  ),
  managerHolidays: route(
    () => get("/api/v1/manager/holidays"),
    live.managerHolidays,
  ),
  createHoliday: route(
    (payload) => post("/api/v1/manager/holidays", payload),
    live.createHoliday,
  ),
  updateHoliday: route(
    (id, payload) => put(`/api/v1/manager/holidays/${id}`, payload),
    live.updateHoliday,
  ),
  deleteHoliday: route(
    (id) => del(`/api/v1/manager/holidays/${id}`),
    live.deleteHoliday,
  ),
  managerChairs: route(
    () => get("/api/v1/manager/chairs"),
    live.managerChairs,
  ),
  createChair: route(
    (payload) => post("/api/v1/manager/chairs", payload),
    live.createChair,
  ),
  updateChair: route(
    (id, payload) => put(`/api/v1/manager/chairs/${id}`, payload),
    live.updateChair,
  ),
};
