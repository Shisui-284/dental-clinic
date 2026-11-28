package com.chia.dental;

import com.chia.dental.care.CareConstants;
import com.chia.dental.care.notification.*;
import com.chia.dental.care.support.AssigneeSelector;
import com.chia.dental.care.support.CareSettings;
import com.chia.dental.care.support.WorkingTimeCalculator;
import com.chia.dental.entity.*;
import com.chia.dental.repository.*;
import com.chia.dental.scheduler.HoldExpirationJob;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.time.*;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "app.scheduling.enabled=false")
@AutoConfigureMockMvc
@Transactional
class Booking71CompletionTests {

    private static final ZoneId CLINIC_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private NamedParameterJdbcTemplate namedJdbcTemplate;

    @Autowired
    private CareSettings careSettings;

    @Autowired
    private OptOutPolicy optOutPolicy;

    @Autowired
    private AssigneeSelector assigneeSelector;

    @Autowired
    private WorkingTimeCalculator workingTimeCalculator;

    @Autowired
    private AppointmentRepository appointmentRepository;

    @Autowired
    private AppointmentServiceRepository appointmentServiceRepository;

    @Autowired
    private PatientProfileRepository patientProfileRepository;

    @Autowired
    private StaffAccountRepository staffAccountRepository;

    @Autowired
    private DentalChairRepository dentalChairRepository;

    @Autowired
    private DoctorScheduleRepository doctorScheduleRepository;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private HoldExpirationJob holdExpirationJob;

    private String loginStaff(String username) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/staff/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"username": "%s", "password": "123456"}
                                """.formatted(username)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString())
                .path("data").path("accessToken").asText();
    }

    private void ensureDoctorShift(long doctorId, LocalDate date) {
        if (doctorScheduleRepository.findByStaffStaffIdAndShiftDateAndStatus(doctorId, date, "ACTIVE").isEmpty()) {
            StaffAccount doc = staffAccountRepository.findById(doctorId).orElseThrow();
            doctorScheduleRepository.save(DoctorSchedule.builder()
                    .staff(doc)
                    .shiftDate(date)
                    .startTime(LocalTime.of(8, 0))
                    .endTime(LocalTime.of(17, 0))
                    .status("ACTIVE")
                    .build());
        }
    }

    @Test
    void testOtpLogsToNotificationLog_IgnoresOptOut_AndEnforces60sCooldown() throws Exception {
        // Khách 4 (0900000004) đang có opt_out active trên ALL kênh trong dữ liệu mẫu -> OTP vẫn được gửi!
        int beforeCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notification_log WHERE recipient_phone = '0900000004' AND notif_type = 'OTP' AND status = 'SUCCESS'",
                Integer.class);

        mockMvc.perform(post("/api/v1/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone": "0900000004", "purpose": "BOOKING"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.prototypeOtp").isNotEmpty());

        int afterCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notification_log WHERE recipient_phone = '0900000004' AND notif_type = 'OTP' AND status = 'SUCCESS'",
                Integer.class);
        assertThat(afterCount).isEqualTo(beforeCount + 1);

        // Gửi lại ngay trong vòng 60 giây khi mã cũ chưa dùng -> 429 OTP_RESEND_COOLDOWN
        mockMvc.perform(post("/api/v1/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone": "0900000004", "purpose": "BOOKING"}
                                """))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("OTP_RESEND_COOLDOWN"));
    }

    @Test
    void testBlacklistedCustomerCanAuthenticateAndManageExistingAppointments_WithOptionalCancelReason() throws Exception {
        LocalDate futureDay1 = LocalDate.now(CLINIC_ZONE).plusDays(6);
        LocalDate futureDay2 = LocalDate.now(CLINIC_ZONE).plusDays(7);
        ensureDoctorShift(4L, futureDay1);
        ensureDoctorShift(4L, futureDay2);

        // Tạo sẵn 1 lịch CONFIRMED cho khách 3 (0900000003 — đang bị Blacklist)
        Appointment existingAppt = appointmentRepository.saveAndFlush(Appointment.builder()
                .patient(patientProfileRepository.findById(5L).orElseThrow())
                .staff(staffAccountRepository.findById(4L).orElseThrow())
                .chair(dentalChairRepository.findById(1L).orElseThrow())
                .dateTime(ZonedDateTime.of(futureDay1, LocalTime.of(9, 0), CLINIC_ZONE).toOffsetDateTime())
                .duration((short) 35)
                .status("CONFIRMED")
                .source("PHONE")
                .bookedByPhone("0900000003")
                .isPriority(false)
                .createdAt(OffsetDateTime.now(CLINIC_ZONE).minusHours(2))
                .createdBy(staffAccountRepository.findById(2L).orElseThrow())
                .build());

        // 1. Khách Blacklist vẫn xin & xác thực OTP được (trả isBlacklisted = true) để vào K7
        MvcResult otpRes = mockMvc.perform(post("/api/v1/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone": "0900000003", "purpose": "LOGIN"}
                                """))
                .andExpect(status().isOk())
                .andReturn();
        String otp = objectMapper.readTree(otpRes.getResponse().getContentAsString())
                .path("data").path("prototypeOtp").asText();

        MvcResult verifyRes = mockMvc.perform(post("/api/v1/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone": "0900000003", "otp": "%s", "purpose": "LOGIN"}
                                """.formatted(otp)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.isBlacklisted").value(true))
                .andReturn();
        String blacklistedToken = objectMapper.readTree(verifyRes.getResponse().getContentAsString())
                .path("data").path("accessToken").asText();

        // 2. Khách Blacklist cố tự đặt lịch MỚI -> bị chặn 403 CUSTOMER_BLACKLISTED
        OffsetDateTime newSlot = ZonedDateTime.of(futureDay2, LocalTime.of(10, 0), CLINIC_ZONE).toOffsetDateTime();
        mockMvc.perform(post("/api/v1/customer/appointments")
                        .header("Authorization", "Bearer " + blacklistedToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "patientId": 5,
                                  "staffId": 4,
                                  "dateTime": "%s",
                                  "serviceIds": [1]
                                }
                                """.formatted(newSlot)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CUSTOMER_BLACKLISTED"));

        // 3. Khách Blacklist tự ĐỔI lịch đã có (>= 4h) -> THÀNH CÔNG & ghi notification_log APPOINTMENT_RESCHEDULED
        mockMvc.perform(put("/api/v1/customer/appointments/{id}/reschedule", existingAppt.getAppointmentId())
                        .header("Authorization", "Bearer " + blacklistedToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"dateTime": "%s"}
                                """.formatted(newSlot)))
                .andExpect(status().isOk());

        Integer reschedLogs = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notification_log WHERE appointment_id = ? AND notif_type = 'APPOINTMENT_RESCHEDULED' AND status = 'SUCCESS'",
                Integer.class, existingAppt.getAppointmentId());
        assertThat(reschedLogs).isEqualTo(1);

        // 4. Khách tự HỦY lịch không cần truyền lý do (tùy chọn với khách) -> THÀNH CÔNG & ghi APPOINTMENT_CANCELLED
        mockMvc.perform(patch("/api/v1/customer/appointments/{id}/cancel", existingAppt.getAppointmentId())
                        .header("Authorization", "Bearer " + blacklistedToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CANCELLED"))
                .andExpect(jsonPath("$.data.cancelReason").value("Khách hàng tự hủy lịch"));

        Integer cancelLogs = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notification_log WHERE appointment_id = ? AND notif_type = 'APPOINTMENT_CANCELLED' AND status = 'SUCCESS'",
                Integer.class, existingAppt.getAppointmentId());
        assertThat(cancelLogs).isEqualTo(1);
    }

    @Test
    void testStaffFollowUpConsent_BlockCheckedInCancel_ConfirmAndHoldExpiryNotifications() throws Exception {
        String receptionistToken = loginStaff("letan01");
        LocalDate futureDay = LocalDate.now(CLINIC_ZONE).plusDays(10);
        ensureDoctorShift(4L, futureDay);
        OffsetDateTime slotTime = ZonedDateTime.of(futureDay, LocalTime.of(14, 0), CLINIC_ZONE).toOffsetDateTime();

        // 1. Lễ tân tạo lịch FOLLOW_UP cho SĐT mới -> ghi consent GIVEN, gắn [Tái khám], gửi APPOINTMENT_CONFIRMED
        MvcResult createRes = mockMvc.perform(post("/api/v1/staff/appointments")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "source": "FOLLOW_UP",
                                  "phone": "0977111222",
                                  "patientInfo": {
                                    "fullName": "Phạm Tái Khám",
                                    "birthYear": 1994,
                                    "gender": "FEMALE"
                                  },
                                  "staffId": 4,
                                  "dateTime": "%s",
                                  "serviceIds": [2],
                                  "note": "Hẹn cạo vôi định kỳ"
                                }
                                """.formatted(slotTime)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("CONFIRMED"))
                .andExpect(jsonPath("$.data.source").value("PHONE"))
                .andExpect(jsonPath("$.data.note", containsString("[Tái khám]")))
                .andReturn();

        long followUpApptId = objectMapper.readTree(createRes.getResponse().getContentAsString())
                .path("data").path("appointmentId").asLong();

        Integer consentCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM consent WHERE phone = '0977111222' AND action = 'GIVEN'",
                Integer.class);
        assertThat(consentCount).isEqualTo(1);

        Integer confirmLogs = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notification_log WHERE appointment_id = ? AND notif_type = 'APPOINTMENT_CONFIRMED' AND status = 'SUCCESS'",
                Integer.class, followUpApptId);
        assertThat(confirmLogs).isEqualTo(1);

        // 2. Check-in khách sang CHECKED_IN, sau đó Lễ tân cố hủy -> bị chặn 400 INVALID_STATUS_TRANSITION (SRS UC-DL-07)
        mockMvc.perform(patch("/api/v1/staff/appointments/{id}/check-in", followUpApptId)
                        .header("Authorization", "Bearer " + receptionistToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CHECKED_IN"));

        mockMvc.perform(patch("/api/v1/staff/appointments/{id}/cancel", followUpApptId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"cancelReason": "Thử hủy sau khi đã đến"}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_STATUS_TRANSITION"));

        // 3. Job tự hủy lịch PENDING quá hạn hold_until -> ghi notification_log APPOINTMENT_CANCELLED
        OffsetDateTime now = OffsetDateTime.now(CLINIC_ZONE);
        Appointment expiredPending = appointmentRepository.saveAndFlush(Appointment.builder()
                .patient(patientProfileRepository.findById(1L).orElseThrow())
                .staff(staffAccountRepository.findById(5L).orElseThrow())
                .chair(dentalChairRepository.findById(2L).orElseThrow())
                .dateTime(ZonedDateTime.of(futureDay, LocalTime.of(15, 0), CLINIC_ZONE).toOffsetDateTime())
                .duration((short) 35)
                .status("PENDING")
                .source("ONLINE")
                .bookedByPhone("0900000001")
                .holdUntil(now.minusMinutes(3))
                .isPriority(false)
                .createdAt(now.minusHours(2))
                .build());

        holdExpirationJob.cancelExpiredPendingAppointments();

        Integer autoCancelNotif = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notification_log WHERE appointment_id = ? AND notif_type = 'APPOINTMENT_CANCELLED' AND status = 'SUCCESS'",
                Integer.class, expiredPending.getAppointmentId());
        assertThat(autoCancelNotif).isEqualTo(1);
    }

    @Test
    void testConfirmNotificationBothChannelsFailCreatesConfirmCallTask_AndUnlockResetsBlacklistWindow() throws Exception {
        // 1. Khi cả Zalo ZNS và SMS đều lỗi -> tự tạo care_task loại CONFIRM_CALL (status = WAITING)
        NotificationSender failZalo = new NotificationSender() {
            @Override public String channel() { return CareConstants.CH_ZALO; }
            @Override public SendResult send(OutboundMessage message) { return SendResult.rejected("ZALO_DOWN", "Zalo lỗi"); }
        };
        NotificationSender failSms = new NotificationSender() {
            @Override public String channel() { return CareConstants.CH_SMS; }
            @Override public SendResult send(OutboundMessage message) { return SendResult.rejected("SMS_DOWN", "SMS lỗi"); }
        };
        TransactionalNotificationService failingNotifService = new TransactionalNotificationService(
                namedJdbcTemplate, careSettings, optOutPolicy, assigneeSelector, workingTimeCalculator,
                List.of(failZalo, failSms)
        );

        Appointment appt13 = appointmentRepository.findByIdWithDetails(13L).orElseThrow();
        List<AppointmentServiceEntity> svcs13 = appointmentServiceRepository.findByAppointmentId(13L);
        boolean delivered = failingNotifService.sendAppointmentConfirmed(appt13, "LH-2026-000013", svcs13);
        assertThat(delivered).isFalse();

        Integer failedAttempts = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notification_log WHERE appointment_id = 13 AND notif_type = 'APPOINTMENT_CONFIRMED' AND status = 'FAILED'",
                Integer.class);
        assertThat(failedAttempts).isEqualTo(2);

        Integer fallbackTaskCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM care_task WHERE appointment_id = 13 AND task_type = 'CONFIRM_CALL' AND source = 'SYSTEM' AND status = 'WAITING'",
                Integer.class);
        assertThat(fallbackTaskCount).isEqualTo(1);

        // 2. Quản lý gỡ khóa Blacklist đặc cách cho khách 3 -> 1 lần No-show mới sau đó CHƯA bị khóa lại ngay (5.3.8 mục 3)
        String managerToken = loginStaff("quanly01");
        String receptionistToken = loginStaff("letan01");

        mockMvc.perform(post("/api/v1/manager/blacklist/3/unlock")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reason": "Gỡ khóa đặc cách theo 5.3.8 mục 3"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.isBlacklisted").value(false));

        OffsetDateTime now = OffsetDateTime.now(CLINIC_ZONE);
        ZonedDateTime nowZoned = now.atZoneSameInstant(CLINIC_ZONE);
        OffsetDateTime lateSlot = nowZoned.toLocalTime().isAfter(LocalTime.of(0, 25))
                ? now.minusMinutes(25)
                : nowZoned.toLocalDate().atStartOfDay(CLINIC_ZONE).toOffsetDateTime();

        Appointment newApptForCust3 = appointmentRepository.saveAndFlush(Appointment.builder()
                .patient(patientProfileRepository.findById(5L).orElseThrow())
                .staff(staffAccountRepository.findById(6L).orElseThrow())
                .chair(dentalChairRepository.findById(2L).orElseThrow())
                .dateTime(lateSlot)
                .duration((short) 30)
                .status("CONFIRMED")
                .source("PHONE")
                .bookedByPhone("0900000003")
                .isPriority(false)
                .createdAt(now.minusHours(2))
                .createdBy(staffAccountRepository.findById(2L).orElseThrow())
                .build());

        mockMvc.perform(patch("/api/v1/staff/appointments/{id}/no-show", newApptForCust3.getAppointmentId())
                        .header("Authorization", "Bearer " + receptionistToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("NO_SHOW"))
                .andExpect(jsonPath("$.data.customerBlacklisted").value(false));

        assertThat(customerRepository.findLatestBlacklistedStatus(3L)).isFalse();
    }
}

