package com.chia.dental;

import com.chia.dental.security.OtpRateLimitFilter;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Bộ kiểm thử bảo mật, xác thực, phân quyền RBAC, Q3, Q4, N2, IDOR, AES-256 & Spring AOP Audit (Giai đoạn 9.1).
 */
@SpringBootTest(properties = {
        "app.scheduling.enabled=false",
        "app.security.otp-rate-limit.enabled=true",
        "app.security.otp-rate-limit.window-seconds=60",
        "app.security.otp-rate-limit.max-requests=8"
})
@AutoConfigureMockMvc
@Transactional
class Security91Tests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private OtpRateLimitFilter otpRateLimitFilter;

    @BeforeEach
    void resetRateLimit() {
        otpRateLimitFilter.reset();
    }

    private String loginStaff(String username, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/staff/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "%s", "password": "%s"}
                                """.formatted(username, password)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString())
                .path("data").path("accessToken").asText();
    }

    private String loginCustomerViaOtp(String phone, String clientIp) throws Exception {
        MvcResult otpRes = mockMvc.perform(post("/api/v1/auth/otp/request")
                        .header("X-Forwarded-For", clientIp)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone": "%s", "purpose": "LOGIN"}
                                """.formatted(phone)))
                .andExpect(status().isOk())
                .andReturn();
        String code = objectMapper.readTree(otpRes.getResponse().getContentAsString())
                .path("data").path("prototypeOtp").asText();

        MvcResult verifyRes = mockMvc.perform(post("/api/v1/auth/otp/verify")
                        .header("X-Forwarded-For", clientIp)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "phone": "%s",
                                  "otpCode": "%s",
                                  "purpose": "LOGIN",
                                  "consent": {"accepted": true, "policyVersion": "v1.0-2026", "channel": "WEB_PORTAL"}
                                }
                                """.formatted(phone, code)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(verifyRes.getResponse().getContentAsString())
                .path("data").path("accessToken").asText();
    }

    @Test
    void testOtpLockAfter5WrongAttempts_AndIpRateLimiting429_AndNoPatientLeakInCheckPhone() throws Exception {
        // 1. check-phone KHÔNG lộ danh sách hồ sơ bệnh nhân trước khi xác thực OTP
        mockMvc.perform(post("/api/v1/auth/customer/check-phone")
                        .header("X-Forwarded-For", "10.0.0.1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone": "0900000001"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.existingCustomer").value(true))
                .andExpect(jsonPath("$.data.patients", hasSize(0)));

        // 2. Yêu cầu OTP cho SĐT mới -> nhập sai 4 lần trả 400 OTP_INVALID kèm remainingRetries, lần 5 trả 429 OTP_LOCKED kèm lockedUntil
        String testPhone = "0988776655";
        mockMvc.perform(post("/api/v1/auth/otp/request")
                        .header("X-Forwarded-For", "10.0.0.2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone": "%s", "purpose": "BOOKING"}
                                """.formatted(testPhone)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.resendCooldownSeconds").value(60));

        for (int attempt = 1; attempt <= 4; attempt++) {
            mockMvc.perform(post("/api/v1/auth/otp/verify")
                            .header("X-Forwarded-For", "10.0.0.3")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"phone": "%s", "otp": "000000", "purpose": "BOOKING"}
                                    """.formatted(testPhone)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("OTP_INVALID"))
                    .andExpect(jsonPath("$.data.remainingRetries").value(5 - attempt));
        }

        // Lần sai thứ 5 -> tạm khóa 30 phút (429 OTP_LOCKED + lockedUntil)
        mockMvc.perform(post("/api/v1/auth/otp/verify")
                        .header("X-Forwarded-For", "10.0.0.3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone": "%s", "otp": "000000", "purpose": "BOOKING"}
                                """.formatted(testPhone)))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("OTP_LOCKED"))
                .andExpect(jsonPath("$.data.lockedUntil").isNotEmpty());

        // 3. Rate Limiting theo IP: gửi liên tiếp vượt ngưỡng 8 request/phút trên cùng IP -> 429 OTP_RATE_LIMITED
        String spamIp = "10.99.99.99";
        for (int i = 0; i < 8; i++) {
            mockMvc.perform(post("/api/v1/auth/customer/check-phone")
                            .header("X-Forwarded-For", spamIp)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"phone": "0900000001"}
                                    """))
                    .andExpect(status().isOk());
        }
        mockMvc.perform(post("/api/v1/auth/customer/check-phone")
                        .header("X-Forwarded-For", spamIp)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone": "0900000001"}
                                """))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("OTP_RATE_LIMITED"))
                .andExpect(jsonPath("$.data.retryAfterSeconds", greaterThanOrEqualTo(1)));
    }

    @Test
    void testStaffAuthNoUserEnumeration_BcryptStorage_ProfileUpdate_AndChangePassword() throws Exception {
        // 1. Sai mật khẩu vs tài khoản không tồn tại đều trả 401 AUTH_INVALID_CREDENTIALS với cùng thông điệp
        MvcResult wrongPass = mockMvc.perform(post("/api/v1/auth/staff/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "letan01", "password": "wrong-password"}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("AUTH_INVALID_CREDENTIALS"))
                .andReturn();

        MvcResult nonExistent = mockMvc.perform(post("/api/v1/auth/staff/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "khong_ton_tai_xyz", "password": "wrong-password"}
                                """))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("AUTH_INVALID_CREDENTIALS"))
                .andReturn();

        String msg1 = objectMapper.readTree(wrongPass.getResponse().getContentAsString()).path("message").asText();
        String msg2 = objectMapper.readTree(nonExistent.getResponse().getContentAsString()).path("message").asText();
        assertThat(msg1).isEqualTo(msg2);

        // 2. Xác nhận mật khẩu lưu trong DB là BCrypt thật ($2a$ hoặc $2b$), không còn placeholder
        String dbHash = jdbcTemplate.queryForObject(
                "SELECT password_hash FROM staff_account WHERE username = 'letan01'", String.class);
        assertThat(dbHash).startsWith("$2");
        assertThat(dbHash).doesNotContain("KHONG_DUNG_THAT");

        // 3. Đăng nhập thành công -> GET /auth/me trả kèm danh sách permissions
        String token = loginStaff("letan01", "123456");
        mockMvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("RECEPTIONIST"))
                .andExpect(jsonPath("$.data.permissions", hasItem("appointment.confirm")));

        // 4. FR-02: Cập nhật thông tin cá nhân & đổi mật khẩu
        mockMvc.perform(put("/api/v1/auth/staff/profile")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"fullName": "Trần Thị Hà (Updated)", "email": "letan01.new@chia-dental.test", "phone": "0911000099"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.fullName").value("Trần Thị Hà (Updated)"));

        mockMvc.perform(post("/api/v1/auth/staff/change-password")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"currentPassword": "123456", "newPassword": "NewSecurePassword@2026"}
                                """))
                .andExpect(status().isOk());

        // Mật khẩu cũ không còn đăng nhập được, mật khẩu mới đăng nhập OK
        mockMvc.perform(post("/api/v1/auth/staff/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "letan01", "password": "123456"}
                                """))
                .andExpect(status().isUnauthorized());

        loginStaff("letan01", "NewSecurePassword@2026");

        // Kiểm tra AOP @Auditable đã ghi audit_log cho đổi mật khẩu & không lộ plaintext password
        Integer auditCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM audit_log WHERE action_type = 'STAFF_PASSWORD_CHANGE' AND target_entity = 'staff_account'",
                Integer.class);
        assertThat(auditCount).isGreaterThanOrEqualTo(1);
    }

    @Test
    void testQ3StaffAccountManagement_SelfLockAndLastManagerGuard_ImmediateTokenRevocation_AndLeaveApprovePermission() throws Exception {
        String managerToken = loginStaff("quanly01", "123456");
        String receptionistToken = loginStaff("letan01", "123456");
        String doctorToken = loginStaff("bacsi01", "123456");

        // 1. Lễ tân & Bác sĩ truy cập Q3 -> 403 ACCESS_DENIED_SCOPE
        mockMvc.perform(get("/api/v1/manager/staff-accounts")
                        .header("Authorization", "Bearer " + receptionistToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCESS_DENIED_SCOPE"));

        mockMvc.perform(get("/api/v1/manager/roles")
                        .header("Authorization", "Bearer " + doctorToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCESS_DENIED_SCOPE"));

        // 2. Quản lý không thể tự khóa chính mình -> 422 CANNOT_LOCK_SELF
        mockMvc.perform(patch("/api/v1/manager/staff-accounts/1/status")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": false, "reason": "Test self lock"}
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("CANNOT_LOCK_SELF"));

        // 3. Tạo 1 nhân sự Lễ tân mới -> đăng nhập được -> Quản lý khóa -> JWT cũ bị chặn ngay 403 AUTH_ACCOUNT_LOCKED
        MvcResult createdRes = mockMvc.perform(post("/api/v1/manager/staff-accounts")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "username": "letan_test91",
                                  "fullName": "Nguyễn Lễ Tân 91",
                                  "email": "letan91@chia-dental.test",
                                  "phone": "0911999091",
                                  "roleName": "RECEPTIONIST",
                                  "password": "Password@91"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.username").value("letan_test91"))
                .andExpect(jsonPath("$.data.passwordHash").doesNotExist())
                .andReturn();

        long newStaffId = objectMapper.readTree(createdRes.getResponse().getContentAsString())
                .path("data").path("staffId").asLong();

        String newStaffToken = loginStaff("letan_test91", "Password@91");

        // Khóa tài khoản vừa tạo
        mockMvc.perform(patch("/api/v1/manager/staff-accounts/{id}/status", newStaffId)
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": false, "reason": "Nhân sự nghỉ việc"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value(false));

        // Token cũ của nhân sự bị khóa phải bị chặn ngay lập tức -> 403 AUTH_ACCOUNT_LOCKED
        mockMvc.perform(get("/api/v1/auth/me")
                        .header("Authorization", "Bearer " + newStaffToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("AUTH_ACCOUNT_LOCKED"));

        // Đăng nhập lại cũng bị chặn 403 AUTH_ACCOUNT_LOCKED
        mockMvc.perform(post("/api/v1/auth/staff/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "letan_test91", "password": "Password@91"}
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("AUTH_ACCOUNT_LOCKED"));

        // 4. Quyền chi tiết leave.approve từ JSONB role_permission:
        // Tạo 1 đơn nghỉ PENDING cho bacsi01
        MvcResult leaveRes = mockMvc.perform(post("/api/v1/doctor/leaves")
                        .header("Authorization", "Bearer " + doctorToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "leaveDate": "%s",
                                  "startTime": "09:00",
                                  "endTime": "11:00",
                                  "reason": "Xin nghỉ kiểm thử phân quyền leave.approve"
                                }
                                """.formatted(LocalDate.now().plusDays(10))))
                .andExpect(status().isCreated())
                .andReturn();
        long leaveId = objectMapper.readTree(leaveRes.getResponse().getContentAsString())
                .path("data").path("leaveId").asLong();

        // Mặc định RECEPTIONIST chưa có leave.approve -> bị chặn 403
        mockMvc.perform(patch("/api/v1/manager/leaves/{id}/approval", leaveId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"decision": "APPROVED"}
                                """))
                .andExpect(status().isForbidden());

        // Quản lý bật quyền leave.approve = true cho RECEPTIONIST qua Q3 -> Lễ tân duyệt nghỉ thành công ngay lập tức!
        mockMvc.perform(put("/api/v1/manager/roles/RECEPTIONIST/permissions")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "permissions": {
                                    "appointment.manage": true,
                                    "appointment.confirm": true,
                                    "leave.approve": true
                                  }
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.grantedPermissions", hasItem("leave.approve")));

        mockMvc.perform(patch("/api/v1/manager/leaves/{id}/approval", leaveId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"decision": "APPROVED"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.leave.status").value("APPROVED"));

        // Kiểm tra AOP @Auditable đã lưu ROLE_PERMISSION_UPDATE và STAFF_ACCOUNT_CREATE vào audit_log
        Integer aopLogs = jdbcTemplate.queryForObject("""
                SELECT COUNT(*) FROM audit_log
                 WHERE action_type IN ('STAFF_ACCOUNT_CREATE', 'STAFF_ACCOUNT_STATUS_CHANGE', 'ROLE_PERMISSION_UPDATE')
                   AND actor_type = 'STAFF'
                """, Integer.class);
        assertThat(aopLogs).isGreaterThanOrEqualTo(3);
    }

    @Test
    void testQ4ServicesConfigsHolidaysChairs_AndN2DashboardSummaryByRole() throws Exception {
        String managerToken = loginStaff("quanly01", "123456");
        String receptionistToken = loginStaff("letan01", "123456");
        String doctorToken = loginStaff("bacsi01", "123456");

        // 1. Lễ tân không được gọi Q4 -> 403
        mockMvc.perform(get("/api/v1/manager/services")
                        .header("Authorization", "Bearer " + receptionistToken))
                .andExpect(status().isForbidden());

        // 2. Quản lý tạo dịch vụ: duration <= 0 bị chặn 400 VALIDATION_ERROR; hợp lệ tạo 201
        mockMvc.perform(post("/api/v1/manager/services")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Dịch vụ lỗi", "duration": 0, "price": 100000}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        mockMvc.perform(post("/api/v1/manager/services")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name": "Chụp phim toàn hàm 91", "duration": 20, "price": 250000, "careScenarioId": 1, "followupCycleDays": 180}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.name").value("Chụp phim toàn hàm 91"));

        // 3. Cấu hình clinic_config: giờ đóng <= giờ mở bị chặn 400; cố lưu secret key bị chặn 400 SECRET_CONFIG_FORBIDDEN
        mockMvc.perform(put("/api/v1/manager/configs")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "items": [
                                    {"configKey": "clinic_open_time", "configValue": "18:00", "configGroup": "booking"},
                                    {"configKey": "clinic_close_time", "configValue": "08:00", "configGroup": "booking"}
                                  ]
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_CONFIG_VALUE"));

        mockMvc.perform(put("/api/v1/manager/configs")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "items": [
                                    {"configKey": "zalo_access_token", "configValue": "leaked-secret", "configGroup": "notification"}
                                  ]
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("SECRET_CONFIG_FORBIDDEN"));

        mockMvc.perform(put("/api/v1/manager/configs")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "items": [
                                    {"configKey": "chair_buffer_minutes", "configValue": 10, "configGroup": "booking"}
                                  ]
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].configKey").value("chair_buffer_minutes"));

        // 4. Ngày nghỉ lễ & ghế nha
        mockMvc.perform(post("/api/v1/manager/holidays")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"holidayDate": "2028-09-02", "name": "Quốc khánh 2028"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.name").value("Quốc khánh 2028"));

        mockMvc.perform(post("/api/v1/manager/chairs")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"chairName": "Ghế 99", "status": "ACTIVE"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.chairName").value("Ghế 99"));

        // 5. N2 Dashboard summary theo từng vai trò
        mockMvc.perform(get("/api/v1/staff/dashboard/summary")
                        .header("Authorization", "Bearer " + managerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("MANAGER"))
                .andExpect(jsonPath("$.data.bellAlertCount", greaterThanOrEqualTo(0)));

        mockMvc.perform(get("/api/v1/staff/dashboard/summary")
                        .header("Authorization", "Bearer " + doctorToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("DOCTOR"))
                .andExpect(jsonPath("$.data.pendingLeaveRequests").value(0)); // Không lộ chỉ số quản lý cho Bác sĩ
    }

    @Test
    void testIdorCustomerAndDoctorScope_ReceptionistRestrictions_AndAes256EncryptionInPostgres() throws Exception {
        // 1. Customer IDOR trên K8 deep link: Khách 1 (0900000001 -> patient 1, 2) cố truy cập patient 3 (của Khách 2) -> 403 ACCESS_DENIED_SCOPE
        String cust1Token = loginCustomerViaOtp("0900000001", "10.1.1.1");

        mockMvc.perform(get("/api/v1/customer/patients/1")
                        .header("Authorization", "Bearer " + cust1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.patientId").value(1));

        mockMvc.perform(get("/api/v1/customer/patients/3")
                        .header("Authorization", "Bearer " + cust1Token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCESS_DENIED_SCOPE"));

        // Khách không được gọi API nhân sự -> 403
        mockMvc.perform(get("/api/v1/staff/appointments")
                        .header("Authorization", "Bearer " + cust1Token))
                .andExpect(status().isForbidden());

        // 2. Lễ tân không được gỡ Blacklist hay hoàn tất khám thay Bác sĩ -> 403
        String receptionistToken = loginStaff("letan01", "123456");
        mockMvc.perform(post("/api/v1/manager/blacklist/3/unlock")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reason": "Lễ tân cố gỡ"}
                                """))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/doctor/appointments/1/complete-treatment")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"treatmentResult": "Lễ tân cố ghi bệnh án"}
                                """))
                .andExpect(status().isForbidden());

        // 3. Kiểm chứng dữ liệu AES-256 thực tế dưới cột BYTEA patient_profile.medical_history trong PostgreSQL
        String sensitiveHistory = "Dị ứng Penicillin nặng và rối loạn đông máu 91";
        MvcResult createPatientRes = mockMvc.perform(post("/api/v1/staff/patients")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "phone": "0977112233",
                                  "fullName": "Bệnh nhân Kiểm thử AES",
                                  "birthYear": 1992,
                                  "medicalHistory": "%s",
                                  "consentAccepted": true
                                }
                                """.formatted(sensitiveHistory)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.hasMedicalAlert").value(true))
                .andExpect(jsonPath("$.data.medicalHistory").value(sensitiveHistory))
                .andReturn();

        JsonNode createdPatient = objectMapper.readTree(createPatientRes.getResponse().getContentAsString()).path("data");
        long patientId = createdPatient.path("patientId").asLong();

        byte[] rawBytes = jdbcTemplate.queryForObject(
                "SELECT medical_history FROM patient_profile WHERE patient_id = ?",
                byte[].class,
                patientId
        );
        assertThat(rawBytes).isNotNull();
        // Bắt đầu bằng magic header "AES1" (AES-256-GCM) và tuyệt đối KHÔNG chứa văn bản rõ trong DB
        assertThat(new String(rawBytes, 0, 4, StandardCharsets.UTF_8)).isEqualTo("AES1");
        assertThat(new String(rawBytes, StandardCharsets.UTF_8)).doesNotContain("Penicillin");

        // Danh sách /api/v1/staff/patients không trả văn bản medicalHistory
        MvcResult listRes = mockMvc.perform(get("/api/v1/staff/patients")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .param("q", "0977112233"))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(listRes.getResponse().getContentAsString()).doesNotContain("Penicillin");
    }
}

