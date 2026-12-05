-- =====================================================================
-- 06_security_91_patch.sql — Bổ sung dữ liệu bảo mật & ma trận RBAC (9.1)
-- Idempotent: an toàn khi chạy nhiều lần trên database dental_clinic.
-- =====================================================================
BEGIN;

-- 1. Khởi tạo ma trận phân quyền RBAC mặc định (JSONB) nếu đang rỗng '{}'
UPDATE role_permission
SET permissions = '{
  "appointment.view_all": true,
  "patient.view_all": true,
  "care.view_all": true,
  "feedback.hide": true,
  "complaint.hide": true,
  "schedule.manage": true,
  "leave.approve": true,
  "blacklist.manage": true,
  "staff.manage": true,
  "role.manage": true,
  "service.manage": true,
  "config.manage": true,
  "holiday.manage": true,
  "chair.manage": true,
  "report.view": true,
  "audit.view": true
}'::jsonb
WHERE role_name = 'MANAGER' AND permissions = '{}'::jsonb;

UPDATE role_permission
SET permissions = '{
  "appointment.manage": true,
  "appointment.confirm": true,
  "appointment.checkin": true,
  "appointment.noshow": true,
  "appointment.view_all": true,
  "patient.manage": true,
  "patient.view_all": true,
  "care.manage": true,
  "care.view_all": true,
  "optout.manage": true,
  "complaint.manage": true,
  "schedule.manage": true,
  "leave.approve": false
}'::jsonb
WHERE role_name = 'RECEPTIONIST' AND permissions = '{}'::jsonb;

UPDATE role_permission
SET permissions = '{
  "schedule.view_own": true,
  "leave.request": true,
  "appointment.view_own": true,
  "patient.view_assigned": true,
  "treatment.complete": true,
  "care.medical_support": true,
  "feedback.view_own": true
}'::jsonb
WHERE role_name = 'DOCTOR' AND permissions = '{}'::jsonb;

COMMIT;

