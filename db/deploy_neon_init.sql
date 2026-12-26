-- =====================================================================
-- CHIA Dental Clinic — File SQL khởi tạo hoàn chỉnh cho Neon PostgreSQL
-- Gộp tự động theo đúng thứ tự:
--   1. 01_schema.sql          (Schema 24 bảng + extension btree_gist + trigger/view)
--   2. 02_sample_data.sql     (Dữ liệu mẫu & tài khoản test quanly01/letan01/bacsi01)
--   3. 05_cskh_patch.sql      (Bổ sung CSKH tự động, notification_job, feedback_token)
--   4. 06_security_91_patch.sql (Ma trận quyền RBAC JSONB)
--   5. Bổ sung ca làm việc bác sĩ (T2-T7, 08:00-17:00) cho 30 ngày tới kể từ hôm nay
--
-- Cách chạy trên Neon:
--   Mở Neon Console -> SQL Editor -> dán toàn bộ file này (hoặc chạy từng phần) -> nhấn Run.
--   Chỉ chạy 1 lần trên database trống (neondb).
-- =====================================================================

-- >>> PART 1: 01_schema.sql
-- =====================================================================
-- Hệ thống đặt lịch hẹn & chăm sóc khách hàng — Phòng khám nha khoa CHIA
-- 01_schema.sql — Database Schema (PostgreSQL 14+) — Task 5.1/6.1
-- Nguồn: SRS mục 4.1 (danh sách thực thể ERD dạng văn bản), 2.1, 2.2, 2.3, 3.x, 4.2
--
-- LƯU Ý
--  * SRS không nêu DBMS. File này viết cho PostgreSQL 14+ (cần extension btree_gist
--    cho exclusion constraint chống trùng lịch). Matrix 4.1 có GETDATE() (gợi ý SQL Server)
--    nên nếu chọn SQL Server cần viết lại EXCLUDE/trigger/JSONB.
--  * Chưa được chạy thử trên PostgreSQL thật khi tạo file này; phải chạy kiểm tra trước khi nghiệm thu.
--  * Thời gian lưu TIMESTAMPTZ (UTC); hiển thị theo Asia/Ho_Chi_Minh ở ứng dụng.
--  * Mã trạng thái/enum lưu dạng chuỗi tiếng Anh viết hoa + CHECK; nhãn tiếng Việt ở Data Dictionary.
--  * Các điểm khác ERD được đánh số D01–D18 (xem Data Dictionary, sheet 'Điểm lệch so với ERD').
-- =====================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Cộng số phút vào timestamptz: IMMUTABLE hợp lệ vì chỉ cộng khoảng phút (không phụ thuộc múi giờ/DST),
-- cần để dùng trong generated column appointment.end_time và exclusion constraint.
CREATE OR REPLACE FUNCTION add_minutes(ts TIMESTAMPTZ, m INTEGER)
RETURNS TIMESTAMPTZ LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT ts + (m * INTERVAL '1 minute') $$;

-- ---------------------------------------------------------------------
-- Bảng
-- ---------------------------------------------------------------------

-- [Quản trị người dùng & Cấu hình] role_permission  (ERD: Role_Permission)
-- Danh mục vai trò nhân sự và quyền (RBAC). Khách hàng không có bản ghi ở đây.

CREATE TABLE role_permission (
  role_id                SMALLINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  role_name              VARCHAR(20) NOT NULL,
  permissions            JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT pk_role_permission PRIMARY KEY (role_id),
  CONSTRAINT uq_role_permission_role_name UNIQUE (role_name),
  CONSTRAINT ck_role_name CHECK (role_name IN ('MANAGER','RECEPTIONIST','DOCTOR'))
);

-- [Quản trị người dùng & Cấu hình] staff_account  (ERD: Staff_Account)
-- Tài khoản nhân sự phòng khám (Lễ tân, Bác sĩ, Quản lý). Bác sĩ cũng là Staff_Account.

CREATE TABLE staff_account (
  staff_id               BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  username               VARCHAR(50) NOT NULL,
  email                  VARCHAR(254) NOT NULL,
  phone                  VARCHAR(15) NOT NULL,
  full_name              VARCHAR(100) NOT NULL,
  password_hash          VARCHAR(255) NOT NULL,
  status                 BOOLEAN NOT NULL DEFAULT TRUE,
  role_id                SMALLINT NOT NULL,
  CONSTRAINT pk_staff_account PRIMARY KEY (staff_id),
  CONSTRAINT uq_staff_account_username UNIQUE (username),
  CONSTRAINT uq_staff_account_email UNIQUE (email),
  CONSTRAINT uq_staff_account_phone UNIQUE (phone),
  CONSTRAINT fk_staff_account_role_id FOREIGN KEY (role_id) REFERENCES role_permission (role_id)
);

-- [Quản trị người dùng & Cấu hình] clinic_config  (ERD: Clinic_Config)
-- Tham số cấu hình hệ thống dạng key–value (giờ mở cửa, đệm, ngưỡng Blacklist, SLA, cấu hình tích hợp).

CREATE TABLE clinic_config (
  config_key             VARCHAR(100) NOT NULL,
  config_value           JSONB NOT NULL,
  config_group           VARCHAR(50) NOT NULL,
  updated_by             BIGINT,
  CONSTRAINT pk_clinic_config PRIMARY KEY (config_key),
  CONSTRAINT fk_clinic_config_updated_by FOREIGN KEY (updated_by) REFERENCES staff_account (staff_id)
);

-- [Quản trị người dùng & Cấu hình] clinic_holiday  (ERD: Clinic_Holiday)
-- Ngày nghỉ lễ của phòng khám; không hiển thị khung giờ trống vào các ngày này (FR-07).

CREATE TABLE clinic_holiday (
  holiday_id             BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  holiday_date           DATE NOT NULL,
  name                   VARCHAR(150) NOT NULL,
  CONSTRAINT pk_clinic_holiday PRIMARY KEY (holiday_id),
  CONSTRAINT uq_clinic_holiday_holiday_date UNIQUE (holiday_date)
);

-- [Quản trị người dùng & Cấu hình] otp_request  (ERD: OTP_Request)
-- Yêu cầu OTP xác thực số điện thoại khách hàng; phục vụ giới hạn thử/chống lạm dụng (NFR-03).

CREATE TABLE otp_request (
  otp_id                 BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  phone                  VARCHAR(15) NOT NULL,
  otp_hash               VARCHAR(255) NOT NULL,
  purpose                VARCHAR(30) NOT NULL,
  expired_at             TIMESTAMPTZ NOT NULL,
  retry_count            SMALLINT NOT NULL DEFAULT 0,
  locked_until           TIMESTAMPTZ,
  is_used                BOOLEAN NOT NULL DEFAULT FALSE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pk_otp_request PRIMARY KEY (otp_id),
  CONSTRAINT ck_otp_purpose CHECK (purpose IN ('LOGIN','BOOKING')),
  CONSTRAINT ck_otp_expiry CHECK (expired_at > created_at),
  CONSTRAINT ck_otp_retry CHECK (retry_count >= 0)
);

-- [Khách hàng & Hồ sơ y tế] customer  (ERD: Customer)
-- Tài khoản khách hàng định danh theo số điện thoại (người đặt lịch / nhận thông báo).

CREATE TABLE customer (
  customer_id            BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  phone                  VARCHAR(15) NOT NULL,
  is_blacklisted         BOOLEAN NOT NULL DEFAULT FALSE,
  first_consent_at       TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pk_customer PRIMARY KEY (customer_id),
  CONSTRAINT uq_customer_phone UNIQUE (phone),
  CONSTRAINT ck_customer_phone CHECK (phone ~ '^\+?[0-9]{9,15}$')
);

-- [Khách hàng & Hồ sơ y tế] patient_profile  (ERD: Patient_Profile)
-- Hồ sơ bệnh nhân thực tế. Một Customer có nhiều bệnh nhân (bản thân + người thân). Lịch sử khám/điều trị gắn theo hồ sơ này, không theo số điện thoại.

CREATE TABLE patient_profile (
  patient_id             BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  customer_id            BIGINT NOT NULL,
  full_name              VARCHAR(100) NOT NULL,
  birth_year             SMALLINT NOT NULL,
  dob                    DATE,
  gender                 VARCHAR(10),
  address                VARCHAR(255),
  medical_history        BYTEA,
  CONSTRAINT pk_patient_profile PRIMARY KEY (patient_id),
  CONSTRAINT fk_patient_profile_customer_id FOREIGN KEY (customer_id) REFERENCES customer (customer_id),
  CONSTRAINT ck_patient_birth_year CHECK (birth_year BETWEEN 1900 AND 2100),
  CONSTRAINT ck_patient_dob_year CHECK (dob IS NULL OR EXTRACT(YEAR FROM dob) = birth_year),
  CONSTRAINT ck_patient_gender CHECK (gender IS NULL OR gender IN ('MALE','FEMALE','OTHER')),
  CONSTRAINT uq_patient_id_customer UNIQUE (patient_id, customer_id)
);

-- [Khách hàng & Hồ sơ y tế] consent  (ERD: Consent)
-- Nhật ký đồng ý/rút lại đồng ý xử lý dữ liệu cá nhân (có thể thay mặt người thân).

CREATE TABLE consent (
  consent_id             BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  phone                  VARCHAR(15) NOT NULL,
  customer_id            BIGINT,
  consent_time           TIMESTAMPTZ NOT NULL DEFAULT now(),
  channel                VARCHAR(30) NOT NULL,
  action                 VARCHAR(10) NOT NULL,
  policy_version         VARCHAR(20) NOT NULL,
  consented_by           VARCHAR(100),
  for_patient_id         BIGINT,
  relation               VARCHAR(30),
  is_guardian            BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT pk_consent PRIMARY KEY (consent_id),
  CONSTRAINT fk_consent_customer_id FOREIGN KEY (customer_id) REFERENCES customer (customer_id),
  CONSTRAINT fk_consent_for_patient_id FOREIGN KEY (for_patient_id) REFERENCES patient_profile (patient_id),
  CONSTRAINT ck_consent_action CHECK (action IN ('GIVEN','WITHDRAWN')),
  CONSTRAINT ck_consent_phone CHECK (phone ~ '^\+?[0-9]{9,15}$')
);

-- [Khách hàng & Hồ sơ y tế] opt_out  (ERD: Opt_Out)
-- Lựa chọn từ chối nhận tin CSKH/quảng cáo của khách hàng (FR-29).

CREATE TABLE opt_out (
  opt_out_id             BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  customer_id            BIGINT NOT NULL,
  channel                VARCHAR(10) NOT NULL,
  excluded_notif_types   JSONB NOT NULL DEFAULT '[]'::jsonb,
  reason                 VARCHAR(255),
  is_active              BOOLEAN NOT NULL DEFAULT TRUE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by             BIGINT NOT NULL,
  CONSTRAINT pk_opt_out PRIMARY KEY (opt_out_id),
  CONSTRAINT fk_opt_out_customer_id FOREIGN KEY (customer_id) REFERENCES customer (customer_id),
  CONSTRAINT fk_opt_out_created_by FOREIGN KEY (created_by) REFERENCES staff_account (staff_id),
  CONSTRAINT ck_optout_channel CHECK (channel IN ('ZALO_ZNS','SMS','ALL')),
  CONSTRAINT ck_optout_array CHECK (jsonb_typeof(excluded_notif_types) = 'array'),
  CONSTRAINT ck_optout_transactional CHECK (NOT (excluded_notif_types @> '["OTP"]'::jsonb OR excluded_notif_types @> '["APPOINTMENT_CONFIRMED"]'::jsonb OR excluded_notif_types @> '["APPOINTMENT_RESCHEDULED"]'::jsonb OR excluded_notif_types @> '["APPOINTMENT_CANCELLED"]'::jsonb))
);

-- [Đặt lịch & Tài nguyên] dental_chair  (ERD: Dental_Chair)
-- Ghế nha — tài nguyên được chống trùng lịch.

CREATE TABLE dental_chair (
  chair_id               BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  chair_name             VARCHAR(50) NOT NULL,
  status                 VARCHAR(15) NOT NULL DEFAULT 'ACTIVE',
  CONSTRAINT pk_dental_chair PRIMARY KEY (chair_id),
  CONSTRAINT uq_dental_chair_chair_name UNIQUE (chair_name),
  CONSTRAINT ck_chair_status CHECK (status IN ('ACTIVE','MAINTENANCE','INACTIVE'))
);

-- [Chăm sóc khách hàng & Phản hồi] care_scenario  (ERD: Care_Scenario)
-- Kịch bản chăm sóc sau điều trị theo 4 nhóm dịch vụ (FR-21).

CREATE TABLE care_scenario (
  scenario_id            BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  category               VARCHAR(15) NOT NULL,
  followup_min_days      SMALLINT NOT NULL,
  followup_max_days      SMALLINT NOT NULL,
  message_template       TEXT NOT NULL,
  CONSTRAINT pk_care_scenario PRIMARY KEY (scenario_id),
  CONSTRAINT ck_scenario_category CHECK (category IN ('GENERAL','MINOR_SURGERY','PROSTHETIC','LONG_TERM')),
  CONSTRAINT ck_scenario_days CHECK (followup_min_days >= 0 AND followup_max_days >= followup_min_days)
);

-- [Đặt lịch & Tài nguyên] service  (ERD: Service)
-- Danh mục dịch vụ nha khoa (FR-34).

CREATE TABLE service (
  service_id             BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  name                   VARCHAR(150) NOT NULL,
  duration               SMALLINT NOT NULL,
  price                  NUMERIC(12,0),
  care_scenario_id       BIGINT,
  followup_cycle_days    INTEGER,
  is_active              BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT pk_service PRIMARY KEY (service_id),
  CONSTRAINT uq_service_name UNIQUE (name),
  CONSTRAINT fk_service_care_scenario_id FOREIGN KEY (care_scenario_id) REFERENCES care_scenario (scenario_id),
  CONSTRAINT ck_service_duration CHECK (duration > 0),
  CONSTRAINT ck_service_price CHECK (price IS NULL OR price >= 0),
  CONSTRAINT ck_service_cycle CHECK (followup_cycle_days IS NULL OR followup_cycle_days > 0)
);

-- [Đặt lịch & Tài nguyên] doctor_schedule  (ERD: Doctor_Schedule)
-- Ca làm việc của bác sĩ theo ngày (FR-12).

CREATE TABLE doctor_schedule (
  schedule_id            BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  staff_id               BIGINT NOT NULL,
  shift_date             DATE NOT NULL,
  start_time             TIME NOT NULL,
  end_time               TIME NOT NULL,
  status                 VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
  CONSTRAINT pk_doctor_schedule PRIMARY KEY (schedule_id),
  CONSTRAINT fk_doctor_schedule_staff_id FOREIGN KEY (staff_id) REFERENCES staff_account (staff_id),
  CONSTRAINT ck_schedule_time CHECK (end_time > start_time),
  CONSTRAINT ck_schedule_status CHECK (status IN ('ACTIVE','CANCELLED')),
  CONSTRAINT uq_schedule_shift UNIQUE (staff_id, shift_date, start_time)
);

-- [Đặt lịch & Tài nguyên] doctor_leave  (ERD: Doctor_Leave)
-- Lịch nghỉ (kể cả đột xuất) của bác sĩ. Khi bản ghi APPROVED chồng lên lịch CONFIRMED, lịch đó bị cảnh báo (FR-13).

CREATE TABLE doctor_leave (
  leave_id               BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  staff_id               BIGINT NOT NULL,
  leave_date             DATE NOT NULL,
  start_time             TIME NOT NULL,
  end_time               TIME NOT NULL,
  reason                 VARCHAR(255) NOT NULL,
  status                 VARCHAR(10) NOT NULL DEFAULT 'PENDING',
  approved_by            BIGINT,
  approved_at            TIMESTAMPTZ,
  CONSTRAINT pk_doctor_leave PRIMARY KEY (leave_id),
  CONSTRAINT fk_doctor_leave_staff_id FOREIGN KEY (staff_id) REFERENCES staff_account (staff_id),
  CONSTRAINT fk_doctor_leave_approved_by FOREIGN KEY (approved_by) REFERENCES staff_account (staff_id),
  CONSTRAINT ck_leave_time CHECK (end_time > start_time),
  CONSTRAINT ck_leave_status CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  CONSTRAINT ck_leave_approved CHECK (status <> 'APPROVED' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);

-- [Đặt lịch & Tài nguyên] appointment  (ERD: Appointment)
-- Lịch hẹn — trung tâm của phân hệ đặt lịch; vòng đời 6 trạng thái; chống chồng lấn bác sĩ/ghế bằng exclusion constraint (NFR-06).

CREATE TABLE appointment (
  appointment_id         BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  patient_id             BIGINT NOT NULL,
  staff_id               BIGINT NOT NULL,
  chair_id               BIGINT NOT NULL,
  date_time              TIMESTAMPTZ NOT NULL,
  duration               SMALLINT NOT NULL,
  end_time               TIMESTAMPTZ GENERATED ALWAYS AS (add_minutes(date_time, duration)) STORED,
  status                 VARCHAR(12) NOT NULL DEFAULT 'PENDING',
  source                 VARCHAR(10) NOT NULL,
  booked_by_phone        VARCHAR(15),
  hold_until             TIMESTAMPTZ,
  cancelled_by           BIGINT,
  cancelled_by_type      VARCHAR(10),
  cancel_reason          VARCHAR(255),
  actual_arrival_at      TIMESTAMPTZ,
  is_priority            BOOLEAN NOT NULL DEFAULT FALSE,
  note                   VARCHAR(500),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by             BIGINT,
  CONSTRAINT pk_appointment PRIMARY KEY (appointment_id),
  CONSTRAINT fk_appointment_patient_id FOREIGN KEY (patient_id) REFERENCES patient_profile (patient_id),
  CONSTRAINT fk_appointment_staff_id FOREIGN KEY (staff_id) REFERENCES staff_account (staff_id),
  CONSTRAINT fk_appointment_chair_id FOREIGN KEY (chair_id) REFERENCES dental_chair (chair_id),
  CONSTRAINT fk_appointment_booked_by_phone FOREIGN KEY (booked_by_phone) REFERENCES customer (phone),
  CONSTRAINT fk_appointment_cancelled_by FOREIGN KEY (cancelled_by) REFERENCES staff_account (staff_id),
  CONSTRAINT fk_appointment_created_by FOREIGN KEY (created_by) REFERENCES staff_account (staff_id),
  CONSTRAINT ck_appt_status CHECK (status IN ('PENDING','CONFIRMED','CHECKED_IN','COMPLETED','CANCELLED','NO_SHOW')),
  CONSTRAINT ck_appt_source CHECK (source IN ('ONLINE','PHONE','SOCIAL','WALK_IN')),
  CONSTRAINT ck_appt_duration CHECK (duration > 0),
  CONSTRAINT ck_appt_hold_pending CHECK (status <> 'PENDING' OR hold_until IS NOT NULL),
  CONSTRAINT ck_appt_hold_before_start CHECK (hold_until IS NULL OR hold_until <= date_time),
  CONSTRAINT ck_appt_cancel_type CHECK (cancelled_by_type IS NULL OR cancelled_by_type IN ('CUSTOMER','STAFF','SYSTEM')),
  CONSTRAINT ck_appt_cancel_required CHECK (status <> 'CANCELLED' OR cancelled_by_type IS NOT NULL),
  CONSTRAINT ck_appt_cancel_staff CHECK (COALESCE(cancelled_by_type = 'STAFF', FALSE) = (cancelled_by IS NOT NULL)),
  CONSTRAINT ck_appt_arrival CHECK (status NOT IN ('CHECKED_IN','COMPLETED') OR actual_arrival_at IS NOT NULL),
  CONSTRAINT ck_appt_creator CHECK (source = 'ONLINE' OR created_by IS NOT NULL),
  CONSTRAINT uq_appt_patient UNIQUE (appointment_id, patient_id),
  CONSTRAINT uq_appt_patient_staff UNIQUE (appointment_id, patient_id, staff_id),
  CONSTRAINT ex_appt_staff_no_overlap EXCLUDE USING gist (staff_id WITH =, tstzrange(date_time, end_time) WITH &&) WHERE (status IN ('PENDING','CONFIRMED','CHECKED_IN')),
  CONSTRAINT ex_appt_chair_no_overlap EXCLUDE USING gist (chair_id WITH =, tstzrange(date_time, end_time) WITH &&) WHERE (status IN ('PENDING','CONFIRMED','CHECKED_IN'))
);

-- [Đặt lịch & Tài nguyên] appointment_service  (ERD: Appointment_Service)
-- Bảng N–N lịch hẹn ↔ dịch vụ, lưu snapshot thời lượng/giá tại thời điểm đặt.

CREATE TABLE appointment_service (
  appt_service_id        BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  appointment_id         BIGINT NOT NULL,
  service_id             BIGINT,
  is_temporary           BOOLEAN NOT NULL DEFAULT FALSE,
  duration_snapshot      SMALLINT NOT NULL,
  price_snapshot         NUMERIC(12,0),
  is_performed           BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT pk_appointment_service PRIMARY KEY (appt_service_id),
  CONSTRAINT fk_appointment_service_appointment_id FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id),
  CONSTRAINT fk_appointment_service_service_id FOREIGN KEY (service_id) REFERENCES service (service_id),
  CONSTRAINT ck_apsvc_service CHECK (is_temporary OR service_id IS NOT NULL),
  CONSTRAINT ck_apsvc_duration CHECK (duration_snapshot > 0),
  CONSTRAINT ck_apsvc_price CHECK (price_snapshot IS NULL OR price_snapshot >= 0)
);

-- [Tiến trình điều trị] treatment_record  (ERD: Treatment_Record)
-- Kết quả khám/điều trị của một lịch hẹn (1–1 với Appointment).

CREATE TABLE treatment_record (
  record_id              BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  appointment_id         BIGINT NOT NULL,
  patient_id             BIGINT NOT NULL,
  staff_id               BIGINT NOT NULL,
  clinical_note          TEXT,
  treatment_result       TEXT,
  next_appointment_date  DATE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pk_treatment_record PRIMARY KEY (record_id),
  CONSTRAINT uq_treatment_record_appointment_id UNIQUE (appointment_id),
  CONSTRAINT fk_treatment_record_appointment_id FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id),
  CONSTRAINT fk_treatment_record_patient_id FOREIGN KEY (patient_id) REFERENCES patient_profile (patient_id),
  CONSTRAINT fk_treatment_record_staff_id FOREIGN KEY (staff_id) REFERENCES staff_account (staff_id),
  CONSTRAINT fk_record_appt_patient FOREIGN KEY (appointment_id, patient_id) REFERENCES appointment (appointment_id, patient_id)
);

-- [Tiến trình điều trị] treatment_progress  (ERD: Treatment_Progress)
-- Tiến trình liệu trình dài, hiển thị 'Buổi X / Tổng Y' (FR-19, UC-15).

CREATE TABLE treatment_progress (
  progress_id            BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  patient_id             BIGINT NOT NULL,
  service_id             BIGINT NOT NULL,
  start_date             DATE NOT NULL,
  expected_end           DATE,
  current_session        SMALLINT NOT NULL DEFAULT 0,
  total_sessions         SMALLINT NOT NULL,
  status                 VARCHAR(12) NOT NULL DEFAULT 'IN_PROGRESS',
  CONSTRAINT pk_treatment_progress PRIMARY KEY (progress_id),
  CONSTRAINT fk_treatment_progress_patient_id FOREIGN KEY (patient_id) REFERENCES patient_profile (patient_id),
  CONSTRAINT fk_treatment_progress_service_id FOREIGN KEY (service_id) REFERENCES service (service_id),
  CONSTRAINT ck_progress_sessions CHECK (total_sessions > 0 AND current_session >= 0 AND current_session <= total_sessions),
  CONSTRAINT ck_progress_dates CHECK (expected_end IS NULL OR expected_end >= start_date),
  CONSTRAINT ck_progress_status CHECK (status IN ('IN_PROGRESS','PAUSED','COMPLETED','CANCELLED'))
);

-- [Chăm sóc khách hàng & Phản hồi] care_task  (ERD: Care_Task)
-- Công việc chăm sóc khách hàng: hỏi thăm sau khám, nhắc tái khám, gọi xác nhận lịch (FR-24).

CREATE TABLE care_task (
  task_id                BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  appointment_id         BIGINT,
  patient_id             BIGINT NOT NULL,
  task_type              VARCHAR(20) NOT NULL,
  source                 VARCHAR(10) NOT NULL,
  care_scenario_id       BIGINT,
  assignee_id            BIGINT NOT NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  scheduled_at           TIMESTAMPTZ NOT NULL,
  sla_deadline           TIMESTAMPTZ NOT NULL,
  status                 VARCHAR(12) NOT NULL DEFAULT 'WAITING',
  is_overdue             BOOLEAN NOT NULL DEFAULT FALSE,
  result_note            TEXT,
  completed_at           TIMESTAMPTZ,
  CONSTRAINT pk_care_task PRIMARY KEY (task_id),
  CONSTRAINT fk_care_task_appointment_id FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id),
  CONSTRAINT fk_care_task_patient_id FOREIGN KEY (patient_id) REFERENCES patient_profile (patient_id),
  CONSTRAINT fk_care_task_care_scenario_id FOREIGN KEY (care_scenario_id) REFERENCES care_scenario (scenario_id),
  CONSTRAINT fk_care_task_assignee_id FOREIGN KEY (assignee_id) REFERENCES staff_account (staff_id),
  CONSTRAINT ck_task_type CHECK (task_type IN ('POST_VISIT_CHECK','RECALL','CONFIRM_CALL')),
  CONSTRAINT ck_task_source CHECK (source IN ('SYSTEM','MANUAL')),
  CONSTRAINT ck_task_status CHECK (status IN ('WAITING','IN_PROGRESS','CLOSED')),
  CONSTRAINT ck_task_sla CHECK (sla_deadline >= created_at),
  CONSTRAINT ck_task_closed CHECK (status <> 'CLOSED' OR completed_at IS NOT NULL)
);

-- [Chăm sóc khách hàng & Phản hồi] feedback  (ERD: Feedback)
-- Đánh giá sao + bình luận của khách cho mỗi lịch hẹn (FR-30). Không xóa vật lý, chỉ ẩn (FR-33).

CREATE TABLE feedback (
  feedback_id            BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  appointment_id         BIGINT NOT NULL,
  customer_id            BIGINT NOT NULL,
  patient_id             BIGINT NOT NULL,
  staff_id               BIGINT NOT NULL,
  rating_score           SMALLINT NOT NULL,
  comment                TEXT,
  alert_flag             BOOLEAN NOT NULL DEFAULT FALSE,
  is_hidden              BOOLEAN NOT NULL DEFAULT FALSE,
  hidden_by              BIGINT,
  hidden_at              TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pk_feedback PRIMARY KEY (feedback_id),
  CONSTRAINT uq_feedback_appointment_id UNIQUE (appointment_id),
  CONSTRAINT fk_feedback_appointment_id FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id),
  CONSTRAINT fk_feedback_customer_id FOREIGN KEY (customer_id) REFERENCES customer (customer_id),
  CONSTRAINT fk_feedback_patient_id FOREIGN KEY (patient_id) REFERENCES patient_profile (patient_id),
  CONSTRAINT fk_feedback_staff_id FOREIGN KEY (staff_id) REFERENCES staff_account (staff_id),
  CONSTRAINT fk_feedback_hidden_by FOREIGN KEY (hidden_by) REFERENCES staff_account (staff_id),
  CONSTRAINT ck_feedback_rating CHECK (rating_score BETWEEN 1 AND 5),
  CONSTRAINT ck_feedback_hidden CHECK (NOT is_hidden OR (hidden_by IS NOT NULL AND hidden_at IS NOT NULL)),
  CONSTRAINT fk_feedback_appt FOREIGN KEY (appointment_id, patient_id, staff_id) REFERENCES appointment (appointment_id, patient_id, staff_id),
  CONSTRAINT fk_feedback_patient_customer FOREIGN KEY (patient_id, customer_id) REFERENCES patient_profile (patient_id, customer_id)
);

-- [Chăm sóc khách hàng & Phản hồi] complaint  (ERD: Complaint)
-- Khiếu nại/ticket xử lý phản hồi (FR-32). Không xóa vật lý, chỉ ẩn (FR-33).

CREATE TABLE complaint (
  complaint_id           BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  patient_id             BIGINT NOT NULL,
  feedback_id            BIGINT,
  content                TEXT NOT NULL,
  severity               VARCHAR(10) NOT NULL DEFAULT 'MEDIUM',
  handler_id             BIGINT,
  action_taken           TEXT,
  result                 TEXT,
  status                 VARCHAR(18) NOT NULL DEFAULT 'OPEN',
  sla_deadline           TIMESTAMPTZ,
  is_hidden              BOOLEAN NOT NULL DEFAULT FALSE,
  hidden_by              BIGINT,
  hidden_at              TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at              TIMESTAMPTZ,
  CONSTRAINT pk_complaint PRIMARY KEY (complaint_id),
  CONSTRAINT fk_complaint_patient_id FOREIGN KEY (patient_id) REFERENCES patient_profile (patient_id),
  CONSTRAINT fk_complaint_feedback_id FOREIGN KEY (feedback_id) REFERENCES feedback (feedback_id),
  CONSTRAINT fk_complaint_handler_id FOREIGN KEY (handler_id) REFERENCES staff_account (staff_id),
  CONSTRAINT fk_complaint_hidden_by FOREIGN KEY (hidden_by) REFERENCES staff_account (staff_id),
  CONSTRAINT ck_complaint_severity CHECK (severity IN ('LOW','MEDIUM','HIGH')),
  CONSTRAINT ck_complaint_status CHECK (status IN ('OPEN','IN_PROGRESS','WAITING_RESPONSE','CLOSED')),
  CONSTRAINT ck_complaint_closed CHECK (status <> 'CLOSED' OR (closed_at IS NOT NULL AND result IS NOT NULL)),
  CONSTRAINT ck_complaint_hidden CHECK (NOT is_hidden OR (hidden_by IS NOT NULL AND hidden_at IS NOT NULL))
);

-- [Log & Tracking] audit_log  (ERD: Audit_Log)
-- Nhật ký thao tác quan trọng (tài khoản, phân quyền, cấu hình, đổi/hủy lịch). Append-only (NFR-04).

CREATE TABLE audit_log (
  log_id                 BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  actor_type             VARCHAR(10) NOT NULL,
  actor_staff_id         BIGINT,
  actor_customer_id      BIGINT,
  action_type            VARCHAR(50) NOT NULL,
  target_entity          VARCHAR(64) NOT NULL,
  target_id              VARCHAR(64) NOT NULL,
  old_value              JSONB,
  new_value              JSONB,
  ip_address             INET,
  event_time             TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pk_audit_log PRIMARY KEY (log_id),
  CONSTRAINT fk_audit_log_actor_staff_id FOREIGN KEY (actor_staff_id) REFERENCES staff_account (staff_id),
  CONSTRAINT fk_audit_log_actor_customer_id FOREIGN KEY (actor_customer_id) REFERENCES customer (customer_id),
  CONSTRAINT ck_audit_actor_type CHECK (actor_type IN ('STAFF','CUSTOMER','SYSTEM')),
  CONSTRAINT ck_audit_actor CHECK ((actor_type = 'STAFF' AND actor_staff_id IS NOT NULL AND actor_customer_id IS NULL) OR (actor_type = 'CUSTOMER' AND actor_customer_id IS NOT NULL AND actor_staff_id IS NULL) OR (actor_type = 'SYSTEM' AND actor_staff_id IS NULL AND actor_customer_id IS NULL))
);

-- [Log & Tracking] notification_log  (ERD: Notification_Log)
-- Nhật ký kết quả gửi tin (Zalo ZNS / SMS). Append-only; mỗi lần gửi/chuyển kênh dự phòng là 1 dòng (FR-28, NFR-10).

CREATE TABLE notification_log (
  notif_id               BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  customer_id            BIGINT,
  appointment_id         BIGINT,
  care_task_id           BIGINT,
  notif_type             VARCHAR(25) NOT NULL,
  channel                VARCHAR(10) NOT NULL,
  recipient_phone        VARCHAR(15) NOT NULL,
  content                TEXT NOT NULL,
  status                 VARCHAR(10) NOT NULL,
  error_code             VARCHAR(50),
  provider_msg_id        VARCHAR(100),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at                TIMESTAMPTZ,
  CONSTRAINT pk_notification_log PRIMARY KEY (notif_id),
  CONSTRAINT fk_notification_log_customer_id FOREIGN KEY (customer_id) REFERENCES customer (customer_id),
  CONSTRAINT fk_notification_log_appointment_id FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id),
  CONSTRAINT fk_notification_log_care_task_id FOREIGN KEY (care_task_id) REFERENCES care_task (task_id),
  CONSTRAINT ck_notif_type CHECK (notif_type IN ('OTP','APPOINTMENT_CONFIRMED','APPOINTMENT_RESCHEDULED','APPOINTMENT_CANCELLED','APPOINTMENT_REMINDER','POST_VISIT_CHECK','RECALL','BIRTHDAY')),
  CONSTRAINT ck_notif_channel CHECK (channel IN ('ZALO_ZNS','SMS')),
  CONSTRAINT ck_notif_status CHECK (status IN ('SUCCESS','FAILED')),
  CONSTRAINT ck_notif_customer CHECK (customer_id IS NOT NULL OR notif_type = 'OTP'),
  CONSTRAINT ck_notif_error CHECK ((status = 'FAILED') = (error_code IS NOT NULL)),
  CONSTRAINT ck_notif_sent CHECK (status <> 'SUCCESS' OR sent_at IS NOT NULL)
);

-- [Log & Tracking] no_show_event  (ERD: No_Show_Event)
-- Sự kiện 'Không đến' phục vụ Blacklist. Append-only; chỉ cho phép hoàn lại một chiều (Is_Reversed).

CREATE TABLE no_show_event (
  event_id               BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  patient_id             BIGINT NOT NULL,
  appointment_id         BIGINT NOT NULL,
  occurred_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_reversed            BOOLEAN NOT NULL DEFAULT FALSE,
  reversed_by            BIGINT,
  reversed_at            TIMESTAMPTZ,
  reversed_reason        VARCHAR(255),
  CONSTRAINT pk_no_show_event PRIMARY KEY (event_id),
  CONSTRAINT uq_no_show_event_appointment_id UNIQUE (appointment_id),
  CONSTRAINT fk_no_show_event_patient_id FOREIGN KEY (patient_id) REFERENCES patient_profile (patient_id),
  CONSTRAINT fk_no_show_event_appointment_id FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id),
  CONSTRAINT fk_no_show_event_reversed_by FOREIGN KEY (reversed_by) REFERENCES staff_account (staff_id),
  CONSTRAINT ck_noshow_reversed CHECK (NOT is_reversed OR (reversed_by IS NOT NULL AND reversed_at IS NOT NULL AND reversed_reason IS NOT NULL)),
  CONSTRAINT fk_noshow_appt_patient FOREIGN KEY (appointment_id, patient_id) REFERENCES appointment (appointment_id, patient_id)
);

-- ---------------------------------------------------------------------
-- Chỉ mục
-- ---------------------------------------------------------------------
CREATE INDEX ix_otp_phone_created ON otp_request (phone, created_at DESC);
CREATE INDEX ix_patient_customer ON patient_profile (customer_id);
CREATE INDEX ix_patient_name ON patient_profile (lower(full_name));
CREATE INDEX ix_consent_phone ON consent (phone, consent_time DESC);
CREATE INDEX ix_consent_customer ON consent (customer_id);
CREATE INDEX ix_optout_customer_active ON opt_out (customer_id) WHERE is_active;
CREATE INDEX ix_service_scenario ON service (care_scenario_id);
CREATE INDEX ix_leave_staff_date ON doctor_leave (staff_id, leave_date);
CREATE INDEX ix_appt_patient ON appointment (patient_id, date_time DESC);
CREATE INDEX ix_appt_staff_time ON appointment (staff_id, date_time);
CREATE INDEX ix_appt_status_time ON appointment (status, date_time);
CREATE INDEX ix_appt_hold ON appointment (hold_until) WHERE status = 'PENDING';
CREATE INDEX ix_appt_phone ON appointment (booked_by_phone);
CREATE UNIQUE INDEX ux_apsvc_appt_service ON appointment_service (appointment_id, service_id) WHERE service_id IS NOT NULL;
CREATE INDEX ix_apsvc_service ON appointment_service (service_id);
CREATE INDEX ix_record_patient ON treatment_record (patient_id, created_at DESC);
CREATE INDEX ix_progress_patient ON treatment_progress (patient_id, status);
CREATE INDEX ix_task_open_sla ON care_task (sla_deadline) WHERE status <> 'CLOSED';
CREATE INDEX ix_task_assignee ON care_task (assignee_id, status);
CREATE INDEX ix_task_patient ON care_task (patient_id);
CREATE INDEX ix_task_appt ON care_task (appointment_id);
CREATE INDEX ix_task_scheduled ON care_task (scheduled_at) WHERE status <> 'CLOSED';
CREATE INDEX ix_feedback_staff ON feedback (staff_id, created_at DESC);
CREATE INDEX ix_feedback_alert ON feedback (created_at DESC) WHERE alert_flag;
CREATE UNIQUE INDEX ux_complaint_feedback ON complaint (feedback_id) WHERE feedback_id IS NOT NULL;
CREATE INDEX ix_complaint_status ON complaint (status, created_at DESC);
CREATE INDEX ix_complaint_handler ON complaint (handler_id);
CREATE INDEX ix_complaint_patient ON complaint (patient_id);
CREATE INDEX ix_audit_target ON audit_log (target_entity, target_id);
CREATE INDEX ix_audit_time ON audit_log (event_time DESC);
CREATE INDEX ix_audit_staff ON audit_log (actor_staff_id);
CREATE INDEX ix_audit_customer ON audit_log (actor_customer_id);
CREATE INDEX ix_notif_customer ON notification_log (customer_id, created_at DESC);
CREATE INDEX ix_notif_appt ON notification_log (appointment_id);
CREATE INDEX ix_notif_task ON notification_log (care_task_id);
CREATE INDEX ix_notif_status_time ON notification_log (status, created_at DESC);
CREATE INDEX ix_noshow_patient ON no_show_event (patient_id, occurred_at DESC) WHERE NOT is_reversed;

-- ---------------------------------------------------------------------
-- Trigger / hàm nghiệp vụ ràng buộc ở mức CSDL
-- ---------------------------------------------------------------------

-- (1) Append-only tuyệt đối: audit_log, notification_log  (NFR-04, 4.1 mục 5 'Tính bất biến')
CREATE OR REPLACE FUNCTION fn_block_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% là bảng append-only, không được % bản ghi', TG_TABLE_NAME, TG_OP;
END $$;

CREATE TRIGGER trg_audit_log_immutable BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION fn_block_mutation();
CREATE TRIGGER trg_notification_log_immutable BEFORE UPDATE OR DELETE ON notification_log
  FOR EACH ROW EXECUTE FUNCTION fn_block_mutation();

-- (2) Cấm xóa vật lý phản hồi/khiếu nại (FR-33; chỉ được ẩn bằng is_hidden)
CREATE OR REPLACE FUNCTION fn_block_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Không được xóa vật lý bản ghi của %, hãy dùng is_hidden', TG_TABLE_NAME;
END $$;

CREATE TRIGGER trg_feedback_nodelete BEFORE DELETE ON feedback
  FOR EACH ROW EXECUTE FUNCTION fn_block_delete();
CREATE TRIGGER trg_complaint_nodelete BEFORE DELETE ON complaint
  FOR EACH ROW EXECUTE FUNCTION fn_block_delete();

-- (3) no_show_event: append-only, chỉ cho phép hoàn lại một chiều FALSE -> TRUE (D15)
CREATE OR REPLACE FUNCTION fn_no_show_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'no_show_event là append-only, không được xóa';
  END IF;
  IF OLD.is_reversed THEN
    RAISE EXCEPTION 'no_show_event đã hoàn lại, không được sửa';
  END IF;
  IF NOT NEW.is_reversed
     OR (NEW.event_id, NEW.patient_id, NEW.appointment_id, NEW.occurred_at)
        IS DISTINCT FROM (OLD.event_id, OLD.patient_id, OLD.appointment_id, OLD.occurred_at) THEN
    RAISE EXCEPTION 'no_show_event chỉ cho phép hoàn lại (is_reversed = TRUE) cùng reversed_*';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_no_show_guard BEFORE UPDATE OR DELETE ON no_show_event
  FOR EACH ROW EXECUTE FUNCTION fn_no_show_guard();

-- (4) Blacklist tự động (3.1.7 / UC-11 / FR-15): đếm sự kiện chưa hoàn lại trong cửa sổ N tháng
--     của MỌI hồ sơ bệnh nhân thuộc cùng customer, so với ngưỡng cấu hình (mặc định 3, 12 tháng).
--     Dùng >= theo SRS 2.1/FR-15 ('từ 3 lần trở lên'); ERD 4.1 ghi 'vượt quá' -> xem Q4.
--     Cột is_blacklisted không tự hết hạn khi cửa sổ trượt: cần job định kỳ gọi lại fn_refresh_blacklist(customer_id).
CREATE OR REPLACE FUNCTION fn_refresh_blacklist(p_customer_id BIGINT) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  v_threshold INTEGER;
  v_months    INTEGER;
  v_cnt       INTEGER;
BEGIN
  SELECT COALESCE((SELECT (config_value #>> '{}')::INTEGER FROM clinic_config
                    WHERE config_key = 'blacklist_threshold'), 3) INTO v_threshold;
  SELECT COALESCE((SELECT (config_value #>> '{}')::INTEGER FROM clinic_config
                    WHERE config_key = 'blacklist_window_months'), 12) INTO v_months;
  SELECT count(*) INTO v_cnt
    FROM no_show_event e
    JOIN patient_profile p ON p.patient_id = e.patient_id
   WHERE p.customer_id = p_customer_id
     AND NOT e.is_reversed
     AND e.occurred_at >= now() - make_interval(months => v_months);
  UPDATE customer SET is_blacklisted = (v_cnt >= v_threshold)
   WHERE customer_id = p_customer_id AND is_blacklisted IS DISTINCT FROM (v_cnt >= v_threshold);
END $$;

CREATE OR REPLACE FUNCTION fn_no_show_after_change() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_customer BIGINT;
BEGIN
  SELECT customer_id INTO v_customer FROM patient_profile WHERE patient_id = NEW.patient_id;
  PERFORM fn_refresh_blacklist(v_customer);
  RETURN NEW;
END $$;

CREATE TRIGGER trg_no_show_blacklist AFTER INSERT OR UPDATE ON no_show_event
  FOR EACH ROW EXECUTE FUNCTION fn_no_show_after_change();

-- (5) Treatment_Record chỉ sửa/xóa được khi lịch hẹn chưa COMPLETED (4.1 mục 5)
CREATE OR REPLACE FUNCTION fn_treatment_record_lock() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v_status VARCHAR;
BEGIN
  SELECT status INTO v_status FROM appointment WHERE appointment_id = OLD.appointment_id;
  IF v_status = 'COMPLETED' THEN
    RAISE EXCEPTION 'treatment_record bị khóa vì lịch hẹn % đã COMPLETED', OLD.appointment_id;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_treatment_record_lock BEFORE UPDATE OR DELETE ON treatment_record
  FOR EACH ROW EXECUTE FUNCTION fn_treatment_record_lock();

-- (6) Đánh giá <= 3 sao: bật alert_flag và tự sinh Complaint (matrix 4.1, FR-31)
CREATE OR REPLACE FUNCTION fn_feedback_before_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.rating_score <= 3 THEN NEW.alert_flag := TRUE; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_feedback_bi BEFORE INSERT ON feedback
  FOR EACH ROW EXECUTE FUNCTION fn_feedback_before_insert();

CREATE OR REPLACE FUNCTION fn_feedback_after_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.rating_score <= 3 THEN
    INSERT INTO complaint (patient_id, feedback_id, content)
    VALUES (NEW.patient_id, NEW.feedback_id,
            COALESCE(NULLIF(btrim(NEW.comment), ''), 'Đánh giá ' || NEW.rating_score || ' sao'));
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_feedback_ai AFTER INSERT ON feedback
  FOR EACH ROW EXECUTE FUNCTION fn_feedback_after_insert();


-- ---------------------------------------------------------------------
-- View: lịch CONFIRMED bị ảnh hưởng bởi lịch nghỉ APPROVED của bác sĩ (FR-13, UC-10)
-- Tính động nên tự hết cảnh báo khi lịch được dời/hủy; không cần cột cờ trên appointment.
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_appointment_leave_conflict AS
SELECT a.appointment_id, a.patient_id, a.staff_id, a.date_time, a.end_time, l.leave_id
  FROM appointment a
  JOIN doctor_leave l
    ON l.staff_id = a.staff_id
   AND l.status = 'APPROVED'
   AND tstzrange(a.date_time, a.end_time) &&
       tstzrange((l.leave_date + l.start_time) AT TIME ZONE 'Asia/Ho_Chi_Minh',
                 (l.leave_date + l.end_time)   AT TIME ZONE 'Asia/Ho_Chi_Minh')
 WHERE a.status = 'CONFIRMED';


-- ---------------------------------------------------------------------
-- Dữ liệu khởi tạo (chỉ giá trị SRS nêu một con số xác định)
-- Chưa seed: giờ mở/đóng cửa, thời gian đệm ghế 5–10', tham số OTP, cấu hình Zalo/SMS,
--            Care_Scenario (số ngày hỏi thăm theo nhóm), cấu trúc JSON quyền (SRS chưa chốt).
-- ---------------------------------------------------------------------
INSERT INTO role_permission (role_name) VALUES ('MANAGER'), ('RECEPTIONIST'), ('DOCTOR');

INSERT INTO clinic_config (config_key, config_value, config_group) VALUES
  ('booking_min_lead_hours',       '2'::jsonb,       'booking'),      -- 2.1 mục 9: tự đặt trước tối thiểu 2 giờ
  ('booking_max_lead_days',        '30'::jsonb,      'booking'),      -- tối đa 30 ngày
  ('customer_change_min_hours',    '4'::jsonb,       'booking'),      -- tự đổi/hủy trước tối thiểu 4 giờ
  ('late_noshow_minutes',          '15'::jsonb,      'booking'),      -- đến muộn quá 15 phút
  ('new_patient_buffer_minutes',   '15'::jsonb,      'booking'),      -- đệm hồ sơ mới 15 phút
  ('blacklist_threshold',          '3'::jsonb,       'blacklist'),    -- từ 3 lần Không đến
  ('reminder_hours_before',        '[24, 2]'::jsonb, 'notification'), -- nhắc trước 24h và 2h
  ('care_sla_hours',               '48'::jsonb,      'care');         -- SLA 48 giờ


COMMIT;

-- >>> PART 2: 02_sample_data.sql
-- =====================================================================
-- 02_sample_data.sql — DỮ LIỆU MẪU CHỈ DÙNG KIỂM THỬ (không dùng production)
-- Giả định: đã chạy 01_schema.sql trên database trống.
-- Dữ liệu hư cấu: họ tên, số điện thoại (09xx...), email @chia-dental.test, hash giả.
-- Dữ liệu phủ cả 24 bảng, đủ 6 trạng thái lịch hẹn, Blacklist, hoàn lại no-show,
-- đánh giá <= 3 sao (trigger tạo complaint), lịch nghỉ bác sĩ chồng lên lịch đã xác nhận.
-- Mốc thời gian lấy quanh 06/11/2026; các test Blacklist dùng cửa sổ 12 tháng so với now().
-- =====================================================================
BEGIN;

-- role_permission: đã có 3 vai trò từ 01_schema.sql

-- staff_account
INSERT INTO staff_account (staff_id, username, email, phone, full_name, password_hash, status, role_id) OVERRIDING SYSTEM VALUE VALUES
  (1, 'quanly01', 'quanly01@chia-dental.test', '0911000001', 'Nguyễn Minh Quân', '$argon2id$v=19$m=65536,t=3,p=4$MAU$KHONG_DUNG_THAT', TRUE, (SELECT role_id FROM role_permission WHERE role_name = 'MANAGER')),
  (2, 'letan01', 'letan01@chia-dental.test', '0911000002', 'Trần Thị Hà', '$argon2id$v=19$m=65536,t=3,p=4$MAU$KHONG_DUNG_THAT', TRUE, (SELECT role_id FROM role_permission WHERE role_name = 'RECEPTIONIST')),
  (3, 'letan02', 'letan02@chia-dental.test', '0911000003', 'Lê Thu Trang', '$argon2id$v=19$m=65536,t=3,p=4$MAU$KHONG_DUNG_THAT', TRUE, (SELECT role_id FROM role_permission WHERE role_name = 'RECEPTIONIST')),
  (4, 'bacsi01', 'bacsi01@chia-dental.test', '0911000004', 'BS. Phạm Văn An', '$argon2id$v=19$m=65536,t=3,p=4$MAU$KHONG_DUNG_THAT', TRUE, (SELECT role_id FROM role_permission WHERE role_name = 'DOCTOR')),
  (5, 'bacsi02', 'bacsi02@chia-dental.test', '0911000005', 'BS. Võ Thị Bích', '$argon2id$v=19$m=65536,t=3,p=4$MAU$KHONG_DUNG_THAT', TRUE, (SELECT role_id FROM role_permission WHERE role_name = 'DOCTOR')),
  (6, 'bacsi03', 'bacsi03@chia-dental.test', '0911000006', 'BS. Đặng Quốc Cường', '$argon2id$v=19$m=65536,t=3,p=4$MAU$KHONG_DUNG_THAT', TRUE, (SELECT role_id FROM role_permission WHERE role_name = 'DOCTOR'));

-- clinic_config
INSERT INTO clinic_config (config_key, config_value, config_group, updated_by) VALUES
  ('clinic_open_time', '"08:00"'::jsonb, 'booking', 1),
  ('clinic_close_time', '"18:00"'::jsonb, 'booking', 1),
  ('chair_buffer_minutes', '5'::jsonb, 'booking', 1);

-- clinic_holiday
INSERT INTO clinic_holiday (holiday_id, holiday_date, name) OVERRIDING SYSTEM VALUE VALUES
  (1, '2027-01-01', 'Tết Dương lịch'),
  (2, '2027-04-30', 'Ngày Giải phóng miền Nam'),
  (3, '2027-05-01', 'Ngày Quốc tế Lao động');

-- otp_request
INSERT INTO otp_request (otp_id, phone, otp_hash, purpose, expired_at, retry_count, locked_until, is_used, created_at) OVERRIDING SYSTEM VALUE VALUES
  (1, '0900000001', '$argon2id$MAU$OTP_MAU', 'LOGIN', '2026-10-12 08:40:00+07', 0, NULL, TRUE, '2026-10-12 08:35:00+07'),
  (2, '0900000003', '$argon2id$MAU$OTP_MAU', 'BOOKING', '2026-10-20 10:10:00+07', 3, '2026-10-20 10:30:00+07', FALSE, '2026-10-20 10:05:00+07'),
  (3, '0900000007', '$argon2id$MAU$OTP_MAU', 'LOGIN', '2026-11-06 09:10:00+07', 0, NULL, FALSE, '2026-11-06 09:05:00+07');

-- customer
INSERT INTO customer (customer_id, phone, is_blacklisted, first_consent_at, created_at) OVERRIDING SYSTEM VALUE VALUES
  (1, '0900000001', FALSE, '2026-03-01 09:00:00+07', '2026-03-01 09:00:00+07'),
  (2, '0900000002', FALSE, '2026-03-02 09:00:00+07', '2026-03-02 09:00:00+07'),
  (3, '0900000003', FALSE, '2026-03-03 09:00:00+07', '2026-03-03 09:00:00+07'),
  (4, '0900000004', FALSE, '2026-03-04 09:00:00+07', '2026-03-04 09:00:00+07'),
  (5, '0900000005', FALSE, '2026-03-05 09:00:00+07', '2026-03-05 09:00:00+07'),
  (6, '0900000006', FALSE, '2026-03-06 09:00:00+07', '2026-03-06 09:00:00+07');

-- patient_profile
INSERT INTO patient_profile (patient_id, customer_id, full_name, birth_year, dob, gender, address, medical_history) OVERRIDING SYSTEM VALUE VALUES
  (1, 1, 'Nguyễn Văn Hùng', 1985, '1985-04-12', 'MALE', '12 Lê Lợi, Vũng Tàu', decode('4d4f434b5f43495048455254455854','hex')),
  (2, 1, 'Nguyễn Gia Bảo', 2015, NULL, NULL, NULL, NULL),
  (3, 2, 'Trần Thị Mai', 1990, '1990-09-30', 'FEMALE', '45 Trần Phú, Vũng Tàu', decode('4d4f434b5f43495048455254455854','hex')),
  (4, 2, 'Trần Văn Lộc', 1962, '1962-01-20', 'MALE', '45 Trần Phú, Vũng Tàu', decode('4d4f434b5f43495048455254455854','hex')),
  (5, 3, 'Lê Hoàng Nam', 2001, '2001-06-05', 'MALE', '8 Nguyễn Thái Học, Vũng Tàu', NULL),
  (6, 3, 'Lê Thị Hoa', 1998, NULL, 'FEMALE', NULL, NULL),
  (7, 4, 'Phạm Quốc Việt', 1979, '1979-12-02', 'MALE', '101 Thùy Vân, Vũng Tàu', NULL),
  (8, 5, 'Võ Ngọc Anh', 1995, '1995-03-18', 'FEMALE', '3 Hoàng Hoa Thám, Vũng Tàu', NULL);

-- consent
INSERT INTO consent (consent_id, phone, customer_id, consent_time, channel, action, policy_version, consented_by, for_patient_id, relation, is_guardian) OVERRIDING SYSTEM VALUE VALUES
  (1, '0900000001', 1, '2026-03-01 09:00:00+07', 'Zalo', 'GIVEN', 'v1.0', 'Chính chủ', NULL, NULL, FALSE),
  (2, '0900000001', 1, '2026-03-01 09:05:00+07', 'Zalo', 'GIVEN', 'v1.0', 'Nguyễn Văn Hùng', 2, 'Con', TRUE),
  (3, '0900000002', 2, '2026-03-02 09:00:00+07', 'Zalo', 'GIVEN', 'v1.0', 'Chính chủ', NULL, NULL, FALSE),
  (4, '0900000003', 3, '2026-03-03 09:00:00+07', 'SMS', 'GIVEN', 'v1.0', 'Chính chủ', NULL, NULL, FALSE),
  (5, '0900000004', 4, '2026-03-04 09:00:00+07', 'Zalo', 'GIVEN', 'v1.0', 'Chính chủ', NULL, NULL, FALSE),
  (6, '0900000004', 4, '2026-09-01 14:00:00+07', 'Zalo', 'WITHDRAWN', 'v1.0', 'Chính chủ', NULL, NULL, FALSE),
  (7, '0900000005', 5, '2026-03-05 09:00:00+07', 'SMS', 'GIVEN', 'v1.0', 'Chính chủ', NULL, NULL, FALSE),
  (8, '0900000007', NULL, '2026-11-06 09:06:00+07', 'Zalo', 'GIVEN', 'v1.0', 'Chính chủ', NULL, NULL, FALSE);

-- opt_out
INSERT INTO opt_out (opt_out_id, customer_id, channel, excluded_notif_types, reason, is_active, created_at, created_by) OVERRIDING SYSTEM VALUE VALUES
  (1, 4, 'ALL', '["RECALL", "BIRTHDAY", "POST_VISIT_CHECK"]'::jsonb, 'Khách không muốn nhận tin chăm sóc', TRUE, '2026-09-01 14:05:00+07', 2);

-- dental_chair
INSERT INTO dental_chair (chair_id, chair_name, status) OVERRIDING SYSTEM VALUE VALUES
  (1, 'Ghế 01', 'ACTIVE'),
  (2, 'Ghế 02', 'ACTIVE'),
  (3, 'Ghế 03', 'MAINTENANCE');

-- care_scenario
INSERT INTO care_scenario (scenario_id, category, followup_min_days, followup_max_days, message_template) OVERRIDING SYSTEM VALUE VALUES
  (1, 'GENERAL', 1, 3, 'Cảm ơn quý khách đã khám tại CHIA. Nếu có bất thường, vui lòng liên hệ phòng khám.'),
  (2, 'MINOR_SURGERY', 1, 2, 'Phòng khám hỏi thăm tình trạng vết thương sau tiểu phẫu của quý khách.'),
  (3, 'PROSTHETIC', 1, 3, 'Phòng khám hỏi thăm cảm giác ăn nhai với phục hình của quý khách.'),
  (4, 'LONG_TERM', 1, 3, 'Nhắc quý khách duy trì lịch tái khám theo liệu trình.');

-- service
INSERT INTO service (service_id, name, duration, price, care_scenario_id, followup_cycle_days, is_active) OVERRIDING SYSTEM VALUE VALUES
  (1, 'Khám tổng quát', 30, 150000, 1, NULL, TRUE),
  (2, 'Cạo vôi răng', 30, 300000, 1, 180, TRUE),
  (3, 'Trám răng', 45, 400000, 1, NULL, TRUE),
  (4, 'Nhổ răng khôn', 60, 1500000, 2, NULL, TRUE),
  (5, 'Bọc răng sứ', 90, 4500000, 3, NULL, TRUE),
  (6, 'Niềng răng - tái khám', 30, 800000, 4, 30, TRUE),
  (7, 'Tẩy trắng răng', 60, 2000000, NULL, NULL, TRUE),
  (8, 'Tư vấn', 15, NULL, NULL, NULL, TRUE);

-- doctor_schedule
INSERT INTO doctor_schedule (schedule_id, staff_id, shift_date, start_time, end_time, status) OVERRIDING SYSTEM VALUE VALUES
  (1, 4, '2026-11-09', '08:00', '17:00', 'ACTIVE'),
  (2, 4, '2026-11-10', '08:00', '17:00', 'ACTIVE'),
  (3, 4, '2026-11-12', '08:00', '17:00', 'ACTIVE'),
  (4, 4, '2026-11-20', '08:00', '17:00', 'ACTIVE'),
  (5, 5, '2026-11-09', '08:00', '17:00', 'ACTIVE'),
  (6, 5, '2026-11-10', '08:00', '17:00', 'ACTIVE'),
  (7, 5, '2026-11-12', '08:00', '17:00', 'ACTIVE'),
  (8, 5, '2026-11-20', '08:00', '17:00', 'ACTIVE'),
  (9, 6, '2026-11-09', '08:00', '17:00', 'ACTIVE'),
  (10, 6, '2026-11-10', '08:00', '17:00', 'ACTIVE'),
  (11, 6, '2026-11-12', '08:00', '17:00', 'ACTIVE'),
  (12, 6, '2026-11-20', '08:00', '17:00', 'ACTIVE');

-- doctor_leave
INSERT INTO doctor_leave (leave_id, staff_id, leave_date, start_time, end_time, reason, status, approved_by, approved_at) OVERRIDING SYSTEM VALUE VALUES
  (1, 5, '2026-11-10', '09:00', '12:00', 'Việc gia đình đột xuất', 'APPROVED', 1, '2026-11-06 08:30:00+07'),
  (2, 6, '2026-11-20', '13:00', '17:00', 'Dự hội thảo', 'PENDING', NULL, NULL);

-- appointment
INSERT INTO appointment (appointment_id, patient_id, staff_id, chair_id, date_time, duration, status, source, booked_by_phone, hold_until, cancelled_by, cancelled_by_type, cancel_reason, actual_arrival_at, is_priority, note, created_at, created_by) OVERRIDING SYSTEM VALUE VALUES
  (1, 1, 4, 1, '2026-10-12 09:00:00+07', 50, 'COMPLETED', 'ONLINE', '0900000001', NULL, NULL, NULL, NULL, '2026-10-12 08:55:00+07', FALSE, NULL, '2026-10-10 09:00:00+07', NULL),
  (2, 2, 5, 2, '2026-10-15 10:00:00+07', 35, 'COMPLETED', 'PHONE', '0900000001', NULL, NULL, NULL, NULL, '2026-10-15 09:58:00+07', FALSE, NULL, '2026-10-13 10:00:00+07', 2),
  (3, 3, 4, 1, '2026-10-18 14:00:00+07', 80, 'COMPLETED', 'ONLINE', '0900000002', NULL, NULL, NULL, NULL, '2026-10-18 13:50:00+07', FALSE, NULL, '2026-10-16 14:00:00+07', NULL),
  (4, 4, 6, 1, '2026-10-20 15:00:00+07', 110, 'COMPLETED', 'WALK_IN', '0900000002', NULL, NULL, NULL, NULL, '2026-10-20 15:00:00+07', FALSE, NULL, '2026-10-20 14:50:00+07', 3),
  (5, 5, 4, 2, '2026-08-20 09:00:00+07', 35, 'COMPLETED', 'PHONE', '0900000003', NULL, NULL, NULL, NULL, '2026-08-20 09:02:00+07', FALSE, NULL, '2026-08-18 09:00:00+07', 2),
  (6, 6, 5, 1, '2026-09-15 09:00:00+07', 35, 'NO_SHOW', 'PHONE', '0900000003', NULL, NULL, NULL, NULL, NULL, FALSE, NULL, '2026-09-13 09:00:00+07', 2),
  (7, 5, 5, 1, '2026-09-22 09:00:00+07', 35, 'NO_SHOW', 'PHONE', '0900000003', NULL, NULL, NULL, NULL, NULL, FALSE, NULL, '2026-09-20 09:00:00+07', 2),
  (8, 6, 5, 1, '2026-10-02 09:00:00+07', 35, 'NO_SHOW', 'PHONE', '0900000003', NULL, NULL, NULL, NULL, NULL, FALSE, NULL, '2026-09-30 09:00:00+07', 2),
  (9, 8, 6, 2, '2026-10-05 09:00:00+07', 50, 'COMPLETED', 'PHONE', '0900000005', NULL, NULL, NULL, NULL, '2026-10-05 09:40:00+07', FALSE, NULL, '2026-10-03 09:00:00+07', 2),
  (10, 7, 6, 2, '2026-11-03 10:00:00+07', 50, 'CANCELLED', 'ONLINE', '0900000004', NULL, NULL, 'CUSTOMER', 'Khách bận việc đột xuất', NULL, FALSE, NULL, '2026-11-01 10:00:00+07', NULL),
  (11, 8, 4, 2, '2026-11-04 11:00:00+07', 35, 'CANCELLED', 'PHONE', '0900000005', NULL, 2, 'STAFF', 'Bác sĩ đổi ca, đã báo khách', NULL, FALSE, NULL, '2026-11-02 11:00:00+07', 2),
  (12, 7, 4, 1, '2026-11-07 09:00:00+07', 50, 'PENDING', 'ONLINE', '0900000004', '2026-11-06 20:00:00+07', NULL, NULL, NULL, NULL, FALSE, 'Đau răng hàm trên bên phải', '2026-11-06 08:00:00+07', NULL),
  (13, 1, 5, 2, '2026-11-10 09:00:00+07', 50, 'CONFIRMED', 'ONLINE', '0900000001', NULL, NULL, NULL, NULL, NULL, FALSE, 'Trám răng số 6', '2026-11-08 09:00:00+07', NULL),
  (14, 3, 4, 1, '2026-11-12 14:00:00+07', 35, 'CONFIRMED', 'PHONE', '0900000002', NULL, NULL, NULL, NULL, NULL, FALSE, NULL, '2026-11-10 14:00:00+07', 2),
  (15, 4, 6, 1, '2026-11-06 09:00:00+07', 35, 'CHECKED_IN', 'WALK_IN', '0900000002', NULL, NULL, NULL, NULL, '2026-11-06 09:00:00+07', TRUE, 'Đau nhức dữ dội, cần xử lý gấp', '2026-11-06 08:50:00+07', 3),
  (16, 2, 4, 2, '2026-11-20 10:00:00+07', 65, 'CONFIRMED', 'ONLINE', '0900000001', NULL, NULL, NULL, NULL, NULL, FALSE, NULL, '2026-11-18 10:00:00+07', NULL);

-- appointment_service
INSERT INTO appointment_service (appt_service_id, appointment_id, service_id, is_temporary, duration_snapshot, price_snapshot, is_performed) OVERRIDING SYSTEM VALUE VALUES
  (1, 1, 1, FALSE, 30, 150000, TRUE),
  (2, 2, 2, FALSE, 30, 300000, TRUE),
  (3, 3, 4, FALSE, 60, 1500000, TRUE),
  (4, 4, 5, FALSE, 90, 4500000, TRUE),
  (5, 5, 6, FALSE, 30, 800000, TRUE),
  (6, 6, 1, FALSE, 30, 150000, FALSE),
  (7, 7, 6, FALSE, 30, 800000, FALSE),
  (8, 8, 2, FALSE, 30, 300000, FALSE),
  (9, 9, 3, FALSE, 45, 400000, TRUE),
  (10, 10, 1, FALSE, 30, 150000, FALSE),
  (11, 11, 2, FALSE, 30, 300000, FALSE),
  (12, 12, 1, FALSE, 30, 150000, FALSE),
  (13, 13, 3, FALSE, 45, 400000, FALSE),
  (14, 14, 2, FALSE, 30, 300000, FALSE),
  (15, 15, NULL, TRUE, 30, NULL, FALSE),
  (16, 16, 7, FALSE, 60, 2000000, FALSE);

-- treatment_record
INSERT INTO treatment_record (record_id, appointment_id, patient_id, staff_id, clinical_note, treatment_result, next_appointment_date, created_at) OVERRIDING SYSTEM VALUE VALUES
  (1, 1, 1, 4, 'Răng sạch, không sâu. Hồ sơ mới.', 'Khám tổng quát hoàn tất.', NULL, '2026-10-01 10:00:00+07'),
  (2, 2, 2, 5, 'Cao răng vừa, đã làm sạch.', 'Hoàn tất cạo vôi.', '2027-04-15', '2026-10-01 10:00:00+07'),
  (3, 3, 3, 4, 'Răng khôn hàm dưới trái mọc lệch.', 'Đã nhổ, dặn kiêng.', NULL, '2026-10-01 10:00:00+07'),
  (4, 4, 4, 6, 'Mài răng 36, lấy dấu.', 'Gắn răng sứ tạm.', '2026-11-03', '2026-10-01 10:00:00+07'),
  (5, 5, 5, 4, 'Siết dây cung.', 'Tiến triển tốt.', '2026-09-20', '2026-10-01 10:00:00+07'),
  (6, 9, 8, 6, 'Trám răng 25.', 'Hoàn tất.', NULL, '2026-10-01 10:00:00+07');

-- treatment_progress
INSERT INTO treatment_progress (progress_id, patient_id, service_id, start_date, expected_end, current_session, total_sessions, status) OVERRIDING SYSTEM VALUE VALUES
  (1, 5, 6, '2026-03-01', '2027-09-01', 8, 18, 'IN_PROGRESS'),
  (2, 3, 5, '2026-10-20', NULL, 1, 3, 'PAUSED');

-- care_task
INSERT INTO care_task (task_id, appointment_id, patient_id, task_type, source, care_scenario_id, assignee_id, created_at, scheduled_at, sla_deadline, status, is_overdue, result_note, completed_at) OVERRIDING SYSTEM VALUE VALUES
  (1, 3, 3, 'POST_VISIT_CHECK', 'SYSTEM', 2, 2, '2026-10-18 16:00:00+07', '2026-10-19 16:00:00+07', '2026-10-21 16:00:00+07', 'WAITING', TRUE, NULL, NULL),
  (2, 14, 3, 'CONFIRM_CALL', 'MANUAL', NULL, 3, '2026-11-06 08:00:00+07', '2026-11-10 09:00:00+07', '2026-11-11 09:00:00+07', 'CLOSED', FALSE, 'Đã gọi xác nhận, khách đồng ý', '2026-11-06 10:00:00+07'),
  (3, 1, 1, 'RECALL', 'SYSTEM', 1, 2, '2026-10-12 10:00:00+07', '2027-04-12 09:00:00+07', '2027-04-14 09:00:00+07', 'WAITING', FALSE, NULL, NULL),
  (4, 4, 4, 'POST_VISIT_CHECK', 'SYSTEM', 3, 2, '2026-10-20 17:00:00+07', '2026-10-23 09:00:00+07', '2026-10-25 09:00:00+07', 'CLOSED', FALSE, 'Khách ổn, không đau', '2026-10-23 10:00:00+07');

-- feedback: trigger đặt alert_flag và tự tạo complaint khi rating_score <= 3

-- feedback
INSERT INTO feedback (feedback_id, appointment_id, customer_id, patient_id, staff_id, rating_score, comment, created_at) OVERRIDING SYSTEM VALUE VALUES
  (1, 1, 1, 1, 4, 5, 'Bác sĩ nhẹ nhàng, phòng khám sạch.', '2026-10-12 12:00:00+07'),
  (2, 2, 1, 2, 5, 2, 'Chờ lâu hơn giờ hẹn, nhân viên chưa nhiệt tình.', '2026-10-15 12:00:00+07'),
  (3, 4, 2, 4, 6, 4, 'Hài lòng, mong thời gian chờ ngắn hơn.', '2026-10-20 18:00:00+07');

-- complaint #1 do trigger sinh từ feedback #2 (đánh giá 2 sao): phân công và cập nhật xử lý
UPDATE complaint SET handler_id = 2, status = 'IN_PROGRESS', severity = 'MEDIUM',
       action_taken = 'Lễ tân gọi xin lỗi khách, ghi nhận phản hồi về thời gian chờ'
 WHERE feedback_id = 2;
-- complaint #2 nhập tay, không gắn đánh giá, đã đóng
INSERT INTO complaint (patient_id, feedback_id, content, severity, handler_id, action_taken, result, status, created_at, closed_at)
VALUES (4, NULL, 'Răng sứ tạm bị bong sau 2 ngày', 'HIGH', 1, 'Hẹn khách quay lại gắn lại răng', 'Đã gắn lại, khách hài lòng',
        'CLOSED', '2026-10-23 09:00:00+07', '2026-10-24 10:00:00+07');

-- audit_log
INSERT INTO audit_log (actor_type, actor_staff_id, actor_customer_id, action_type, target_entity, target_id, old_value, new_value, ip_address, event_time) VALUES
  ('STAFF', 1, NULL, 'ACCOUNT_CREATE', 'staff_account', '4', NULL, '{"username": "bacsi01", "role": "DOCTOR"}'::jsonb, '10.0.0.5'::inet, '2026-03-01 08:00:00+07'),
  ('CUSTOMER', NULL, 4, 'APPOINTMENT_CANCEL', 'appointment', '10', '{"status": "CONFIRMED"}'::jsonb, '{"status": "CANCELLED"}'::jsonb, '203.0.113.10'::inet, '2026-11-02 20:15:00+07'),
  ('SYSTEM', NULL, NULL, 'APPOINTMENT_AUTO_CANCEL', 'appointment', '99', '{"status": "PENDING"}'::jsonb, '{"status": "CANCELLED"}'::jsonb, NULL, '2026-11-01 07:00:00+07'),
  ('STAFF', 2, NULL, 'APPOINTMENT_RESCHEDULE', 'appointment', '14', '{"date_time": "2026-11-11T14:00"}'::jsonb, '{"date_time": "2026-11-12T14:00"}'::jsonb, '10.0.0.7'::inet, '2026-11-05 15:00:00+07'),
  ('STAFF', 1, NULL, 'CONFIG_UPDATE', 'clinic_config', 'blacklist_threshold', '2'::jsonb, '3'::jsonb, '10.0.0.5'::inet, '2026-04-01 09:00:00+07');

-- notification_log
INSERT INTO notification_log (notif_id, customer_id, appointment_id, care_task_id, notif_type, channel, recipient_phone, content, status, error_code, provider_msg_id, created_at, sent_at) OVERRIDING SYSTEM VALUE VALUES
  (1, NULL, NULL, NULL, 'OTP', 'SMS', '0900000007', 'Ma xac thuc cua ban la ******', 'SUCCESS', NULL, 'MSG0001', '2026-11-06 09:05:00+07', '2026-11-06 09:05:00+07'),
  (2, 2, 3, NULL, 'APPOINTMENT_CONFIRMED', 'ZALO_ZNS', '0900000002', 'Lich hen cua ban da duoc xac nhan', 'SUCCESS', NULL, 'MSG0002', '2026-10-16 10:00:00+07', '2026-10-16 10:00:00+07'),
  (3, 2, 14, NULL, 'APPOINTMENT_REMINDER', 'ZALO_ZNS', '0900000002', 'Nhac lich hen 24h', 'FAILED', 'ZNS_USER_NOT_FOUND', NULL, '2026-11-11 14:00:00+07', NULL),
  (4, 2, 14, NULL, 'APPOINTMENT_REMINDER', 'SMS', '0900000002', 'Nhac lich hen 24h', 'SUCCESS', NULL, 'MSG0004', '2026-11-11 14:01:00+07', '2026-11-11 14:01:00+07'),
  (5, 2, 3, 1, 'POST_VISIT_CHECK', 'ZALO_ZNS', '0900000002', 'Hoi tham sau tieu phau', 'SUCCESS', NULL, 'MSG0005', '2026-10-19 16:00:00+07', '2026-10-19 16:00:00+07');

-- no_show_event
INSERT INTO no_show_event (event_id, patient_id, appointment_id, occurred_at, is_reversed, reversed_by, reversed_at, reversed_reason) OVERRIDING SYSTEM VALUE VALUES
  (1, 6, 6, '2026-09-15 09:30:00+07', FALSE, NULL, NULL, NULL),
  (2, 5, 7, '2026-09-22 09:30:00+07', FALSE, NULL, NULL, NULL),
  (3, 6, 8, '2026-10-02 09:30:00+07', FALSE, NULL, NULL, NULL),
  (4, 8, 9, '2026-10-05 09:16:00+07', TRUE, 2, '2026-10-05 09:40:00+07', 'Khách đến trễ 40 phút do kẹt xe, lễ tân xác nhận');

-- Đồng bộ sequence IDENTITY sau khi chèn ID tường minh

SELECT setval(pg_get_serial_sequence('role_permission', 'role_id'), (SELECT COALESCE(MAX(role_id), 1) FROM role_permission));
SELECT setval(pg_get_serial_sequence('staff_account', 'staff_id'), (SELECT COALESCE(MAX(staff_id), 1) FROM staff_account));
SELECT setval(pg_get_serial_sequence('clinic_holiday', 'holiday_id'), (SELECT COALESCE(MAX(holiday_id), 1) FROM clinic_holiday));
SELECT setval(pg_get_serial_sequence('otp_request', 'otp_id'), (SELECT COALESCE(MAX(otp_id), 1) FROM otp_request));
SELECT setval(pg_get_serial_sequence('customer', 'customer_id'), (SELECT COALESCE(MAX(customer_id), 1) FROM customer));
SELECT setval(pg_get_serial_sequence('patient_profile', 'patient_id'), (SELECT COALESCE(MAX(patient_id), 1) FROM patient_profile));
SELECT setval(pg_get_serial_sequence('consent', 'consent_id'), (SELECT COALESCE(MAX(consent_id), 1) FROM consent));
SELECT setval(pg_get_serial_sequence('opt_out', 'opt_out_id'), (SELECT COALESCE(MAX(opt_out_id), 1) FROM opt_out));
SELECT setval(pg_get_serial_sequence('dental_chair', 'chair_id'), (SELECT COALESCE(MAX(chair_id), 1) FROM dental_chair));
SELECT setval(pg_get_serial_sequence('care_scenario', 'scenario_id'), (SELECT COALESCE(MAX(scenario_id), 1) FROM care_scenario));
SELECT setval(pg_get_serial_sequence('service', 'service_id'), (SELECT COALESCE(MAX(service_id), 1) FROM service));
SELECT setval(pg_get_serial_sequence('doctor_schedule', 'schedule_id'), (SELECT COALESCE(MAX(schedule_id), 1) FROM doctor_schedule));
SELECT setval(pg_get_serial_sequence('doctor_leave', 'leave_id'), (SELECT COALESCE(MAX(leave_id), 1) FROM doctor_leave));
SELECT setval(pg_get_serial_sequence('appointment', 'appointment_id'), (SELECT COALESCE(MAX(appointment_id), 1) FROM appointment));
SELECT setval(pg_get_serial_sequence('appointment_service', 'appt_service_id'), (SELECT COALESCE(MAX(appt_service_id), 1) FROM appointment_service));
SELECT setval(pg_get_serial_sequence('treatment_record', 'record_id'), (SELECT COALESCE(MAX(record_id), 1) FROM treatment_record));
SELECT setval(pg_get_serial_sequence('treatment_progress', 'progress_id'), (SELECT COALESCE(MAX(progress_id), 1) FROM treatment_progress));
SELECT setval(pg_get_serial_sequence('care_task', 'task_id'), (SELECT COALESCE(MAX(task_id), 1) FROM care_task));
SELECT setval(pg_get_serial_sequence('feedback', 'feedback_id'), (SELECT COALESCE(MAX(feedback_id), 1) FROM feedback));
SELECT setval(pg_get_serial_sequence('audit_log', 'log_id'), (SELECT COALESCE(MAX(log_id), 1) FROM audit_log));
SELECT setval(pg_get_serial_sequence('notification_log', 'notif_id'), (SELECT COALESCE(MAX(notif_id), 1) FROM notification_log));
SELECT setval(pg_get_serial_sequence('no_show_event', 'event_id'), (SELECT COALESCE(MAX(event_id), 1) FROM no_show_event));

COMMIT;

-- >>> PART 3: 05_cskh_patch.sql
-- =====================================================================
-- 05_cskh_patch.sql — Bổ sung schema cho phân hệ CSKH tự động hóa
-- Chạy SAU 01_schema.sql và 02_sample_data.sql (idempotent ở mức có thể).
-- Nguồn: SRS 2.2 (CSKH), 3.2 (UC-CSKH-01..10), 4.1 (mô hình dữ liệu),
--        mục "6 điểm mâu thuẫn đã chốt" (Care_Task 4 trạng thái, token K9 dùng một lần).
-- =====================================================================
BEGIN;

-- ---------------------------------------------------------------------
-- 1. care_task: thêm trạng thái "Cần hỗ trợ chuyên môn" (NEEDS_MEDICAL)
--    status VARCHAR(12) quá ngắn cho 'NEEDS_MEDICAL' (13 ký tự) -> nới rộng.
-- ---------------------------------------------------------------------
DROP INDEX IF EXISTS ix_task_open_sla;
DROP INDEX IF EXISTS ix_task_scheduled;

ALTER TABLE care_task ALTER COLUMN status TYPE VARCHAR(16);
ALTER TABLE care_task DROP CONSTRAINT IF EXISTS ck_task_status;
ALTER TABLE care_task ADD CONSTRAINT ck_task_status
  CHECK (status IN ('WAITING','IN_PROGRESS','NEEDS_MEDICAL','CLOSED'));

-- visible_from: thời điểm việc "đến hạn xuất hiện" trong danh sách lễ tân; mốc bắt đầu tính SLA 48h.
--   POST_VISIT_CHECK: = scheduled_at;  RECALL: = scheduled_at - recall_lead_days.
ALTER TABLE care_task ADD COLUMN IF NOT EXISTS visible_from TIMESTAMPTZ;
ALTER TABLE care_task ADD COLUMN IF NOT EXISTS medical_request_note TEXT;
ALTER TABLE care_task ADD COLUMN IF NOT EXISTS medical_response_note TEXT;
UPDATE care_task SET visible_from = scheduled_at WHERE visible_from IS NULL;
ALTER TABLE care_task ALTER COLUMN visible_from SET NOT NULL;

-- SRS 2.2.8: "Đóng bắt buộc có Result_Note"
ALTER TABLE care_task DROP CONSTRAINT IF EXISTS ck_task_closed_note;
ALTER TABLE care_task ADD CONSTRAINT ck_task_closed_note
  CHECK (status <> 'CLOSED' OR (result_note IS NOT NULL AND btrim(result_note) <> ''));

-- Chống sinh trùng việc tự động cho cùng một lịch hẹn (reconcile/event có thể chạy 2 lần)
CREATE UNIQUE INDEX IF NOT EXISTS ux_task_system_per_appt
  ON care_task (appointment_id, task_type)
  WHERE source = 'SYSTEM' AND appointment_id IS NOT NULL;

CREATE INDEX ix_task_open_sla ON care_task (sla_deadline) WHERE status <> 'CLOSED';
CREATE INDEX ix_task_scheduled ON care_task (scheduled_at) WHERE status <> 'CLOSED';
CREATE INDEX IF NOT EXISTS ix_task_visible ON care_task (visible_from) WHERE status <> 'CLOSED';

-- ---------------------------------------------------------------------
-- 2. notification_job: hàng đợi gửi tin (outbox)
--    notification_log là append-only (mỗi lần gửi/chuyển kênh = 1 dòng) nên không thể
--    dùng để lưu "việc gửi nào đã xử lý / bị bỏ qua". Bảng này lưu vòng đời của việc gửi,
--    chống gửi trùng (dedupe_key UNIQUE) và ghi nhận lý do KHÔNG gửi (opt-out, lịch đã hủy...).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification_job (
  job_id            BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  dedupe_key        VARCHAR(120) NOT NULL,
  notif_type        VARCHAR(25)  NOT NULL,
  customer_id       BIGINT       NOT NULL,
  patient_id        BIGINT,
  appointment_id    BIGINT,
  care_task_id      BIGINT,
  target_time       TIMESTAMPTZ,
  reminder_hours    SMALLINT,
  scheduled_at      TIMESTAMPTZ  NOT NULL,
  next_attempt_at   TIMESTAMPTZ  NOT NULL,
  locked_until      TIMESTAMPTZ,
  status            VARCHAR(12)  NOT NULL DEFAULT 'PENDING',
  attempts          SMALLINT     NOT NULL DEFAULT 0,
  skip_reason       VARCHAR(40),
  last_error        VARCHAR(255),
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  processed_at      TIMESTAMPTZ,
  CONSTRAINT pk_notification_job PRIMARY KEY (job_id),
  CONSTRAINT uq_job_dedupe UNIQUE (dedupe_key),
  CONSTRAINT fk_job_customer FOREIGN KEY (customer_id) REFERENCES customer (customer_id),
  CONSTRAINT fk_job_patient FOREIGN KEY (patient_id) REFERENCES patient_profile (patient_id),
  CONSTRAINT fk_job_appointment FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id),
  CONSTRAINT fk_job_task FOREIGN KEY (care_task_id) REFERENCES care_task (task_id),
  CONSTRAINT ck_job_type CHECK (notif_type IN ('OTP','APPOINTMENT_CONFIRMED','APPOINTMENT_RESCHEDULED','APPOINTMENT_CANCELLED','APPOINTMENT_REMINDER','POST_VISIT_CHECK','RECALL','BIRTHDAY')),
  CONSTRAINT ck_job_status CHECK (status IN ('PENDING','PROCESSING','SENT','FAILED','SKIPPED')),
  CONSTRAINT ck_job_skip CHECK ((status = 'SKIPPED') = (skip_reason IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS ix_job_due ON notification_job (next_attempt_at) WHERE status IN ('PENDING','PROCESSING');
CREATE INDEX IF NOT EXISTS ix_job_customer ON notification_job (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_job_task ON notification_job (care_task_id);

-- Liên kết từng lần gửi (notification_log) với job. ADD COLUMN không kích hoạt trigger append-only.
ALTER TABLE notification_log ADD COLUMN IF NOT EXISTS job_id BIGINT;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_notification_log_job') THEN
    ALTER TABLE notification_log ADD CONSTRAINT fk_notification_log_job
      FOREIGN KEY (job_id) REFERENCES notification_job (job_id);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS ix_notif_job ON notification_log (job_id);

-- ---------------------------------------------------------------------
-- 3. feedback_token: link đánh giá K9 — token dùng một lần gắn Appointment_ID, không cần đăng nhập
--    Chỉ lưu SHA-256 của token (lộ DB không lộ link).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS feedback_token (
  token_id        BIGINT GENERATED ALWAYS AS IDENTITY NOT NULL,
  appointment_id  BIGINT      NOT NULL,
  token_hash      VARCHAR(64) NOT NULL,
  expires_at      TIMESTAMPTZ NOT NULL,
  used_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pk_feedback_token PRIMARY KEY (token_id),
  CONSTRAINT uq_feedback_token_appt UNIQUE (appointment_id),
  CONSTRAINT uq_feedback_token_hash UNIQUE (token_hash),
  CONSTRAINT fk_feedback_token_appt FOREIGN KEY (appointment_id) REFERENCES appointment (appointment_id)
);

-- ---------------------------------------------------------------------
-- 4. service: lưu ý đặc biệt trước khám (SRS 2.2.3 "Nội dung tự động ... lưu ý đặc biệt")
-- ---------------------------------------------------------------------
ALTER TABLE service ADD COLUMN IF NOT EXISTS pre_visit_instruction VARCHAR(255);
UPDATE service SET pre_visit_instruction = 'Vui lòng ăn no trước khi đến nhổ răng.'
 WHERE name = 'Nhổ răng khôn' AND pre_visit_instruction IS NULL;   -- ví dụ nêu trong SRS

-- SRS 2.2.2: "Nhóm phục hình/thẩm mỹ (Bọc răng sứ, Tẩy trắng...)" -> dữ liệu mẫu đang để Tẩy trắng chưa gán kịch bản
UPDATE service SET care_scenario_id = (SELECT scenario_id FROM care_scenario WHERE category = 'PROSTHETIC' LIMIT 1)
 WHERE name = 'Tẩy trắng răng' AND care_scenario_id IS NULL;

-- ---------------------------------------------------------------------
-- 5. clinic_config: tham số CSKH (không ghi đè giá trị đã có)
-- ---------------------------------------------------------------------
INSERT INTO clinic_config (config_key, config_value, config_group) VALUES
  ('clinic_name',              '"Phòng khám nha khoa CHIA"'::jsonb, 'care'),
  ('clinic_hotline',           '"1900 1234"'::jsonb,                'care'),   -- số hotline nêu ở SRS K9
  ('clinic_working_days',      '[1,2,3,4,5,6]'::jsonb,              'booking'), -- ISO: 1=Thứ 2 ... 7=CN (GIẢ ĐỊNH: T2–T7)
  ('reminder_grace_minutes',   '30'::jsonb,                         'notification'),
  ('notification_max_attempts','3'::jsonb,                          'notification'),
  ('feedback_link_ttl_days',   '14'::jsonb,                         'care'),
  ('recall_lead_days',         '7'::jsonb,                          'care'),
  ('alert_keywords',           '["đau kéo dài","đau nhức kéo dài","đau nhiều","chảy máu nhiều","máu chảy nhiều"]'::jsonb, 'care')
ON CONFLICT (config_key) DO NOTHING;

COMMIT;

-- >>> PART 4: 06_security_91_patch.sql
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

-- =====================================================================
-- 5. Tự động tạo ca làm việc cho 3 bác sĩ (T2-T7, 08:00-17:00) trong 30 ngày tới
--    để màn hình đặt lịch K4 luôn có khung giờ trống ngay khi demo/bảo vệ đồ án.
-- =====================================================================
BEGIN;

INSERT INTO doctor_schedule (staff_id, shift_date, start_time, end_time, status)
SELECT d.staff_id, gs::date, '08:00'::time, '17:00'::time, 'ACTIVE'
FROM (VALUES (4), (5), (6)) AS d(staff_id)
CROSS JOIN generate_series(
  (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
  (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + INTERVAL '30 days',
  INTERVAL '1 day'
) AS gs
WHERE EXTRACT(ISODOW FROM gs) BETWEEN 1 AND 6
ON CONFLICT (staff_id, shift_date, start_time) DO NOTHING;

COMMIT;

-- Kiểm tra nhanh sau khi chạy (kỳ vọng: tables >= 26, staff = 6, services = 8, upcoming_shifts > 0)
SELECT
  (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS total_tables,
  (SELECT count(*) FROM staff_account) AS total_staff,
  (SELECT count(*) FROM service WHERE is_active = TRUE) AS active_services,
  (SELECT count(*) FROM doctor_schedule WHERE shift_date >= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AND status = 'ACTIVE') AS upcoming_shifts;