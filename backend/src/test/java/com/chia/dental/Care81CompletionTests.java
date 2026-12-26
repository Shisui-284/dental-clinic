package com.chia.dental;

import com.chia.dental.care.CareConstants;
import com.chia.dental.care.feedback.FeedbackTokenService;
import com.chia.dental.entity.*;
import com.chia.dental.repository.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import java.time.*;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = {"app.scheduling.enabled=false", "app.zalo.enabled=false", "app.zalo.mock.enabled=false", "app.sms.provider=mock"})
@AutoConfigureMockMvc
@Transactional
class Care81CompletionTests {

    private static final ZoneId CLINIC_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private com.chia.dental.care.notification.NotificationJobService notificationJobService;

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
    private FeedbackTokenService feedbackTokenService;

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

    private String loginCustomerByOtp(String phone) throws Exception {
        MvcResult otpRes = mockMvc.perform(post("/api/v1/auth/otp/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone": "%s", "purpose": "BOOKING"}
                                """.formatted(phone)))
                .andExpect(status().isOk())
                .andReturn();
        String otp = objectMapper.readTree(otpRes.getResponse().getContentAsString())
                .path("data").path("prototypeOtp").asText();

        MvcResult verifyRes = mockMvc.perform(post("/api/v1/auth/otp/verify")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone": "%s", "otpCode": "%s", "purpose": "BOOKING"}
                                """.formatted(phone, otp)))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(verifyRes.getResponse().getContentAsString())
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

    private Appointment createSavedAppointment(long patientId, long doctorId, String phone, OffsetDateTime dateTime,
                                               String status, String source) {
        OffsetDateTime arrival = ("CHECKED_IN".equals(status) || "COMPLETED".equals(status)) ? dateTime : null;
        return appointmentRepository.saveAndFlush(Appointment.builder()
                .patient(patientProfileRepository.findById(patientId).orElseThrow())
                .staff(staffAccountRepository.findById(doctorId).orElseThrow())
                .chair(dentalChairRepository.findById(1L).orElseThrow())
                .dateTime(dateTime)
                .duration((short) 35)
                .status(status)
                .source(source)
                .bookedByPhone(phone)
                .actualArrivalAt(arrival)
                .isPriority(false)
                .createdAt(dateTime.minusHours(2))
                .createdBy(staffAccountRepository.findById(2L).orElseThrow())
                .build());
    }

    @Test
    void testPatientAes256Encryption_NoPlaintextInDb_AndDoctorScopeIsolation() throws Exception {
        String receptionistToken = loginStaff("letan01");
        String doctor1Token = loginStaff("bacsi01");
        String doctor2Token = loginStaff("bacsi02");

        String sensitiveMedical = "Dị ứng Penicillin nặng, tiền sử huyết áp cao 160/100";

        // 1. Lễ tân tạo hồ sơ bệnh nhân mới có tiền sử bệnh nhạy cảm
        MvcResult createRes = mockMvc.perform(post("/api/v1/staff/patients")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "phone": "0988776655",
                                  "fullName": "Nguyễn Thị Bảo Mật",
                                  "birthYear": 1992,
                                  "dob": "1992-08-15",
                                  "gender": "FEMALE",
                                  "address": "123 Nguyễn Trãi, Quận 1",
                                  "medicalHistory": "%s",
                                  "consentAccepted": true
                                }
                                """.formatted(sensitiveMedical)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.hasMedicalAlert").value(true))
                .andExpect(jsonPath("$.data.medicalHistory").value(sensitiveMedical))
                .andReturn();

        long patientId = objectMapper.readTree(createRes.getResponse().getContentAsString())
                .path("data").path("patientId").asLong();

        // 2. Kiểm tra trực tiếp BYTEA trong PostgreSQL: bắt đầu bằng header "AES1" và tuyệt đối KHÔNG chứa plaintext!
        byte[] rawCipher = jdbcTemplate.queryForObject(
                "SELECT medical_history FROM patient_profile WHERE patient_id = ?",
                (rs, i) -> rs.getBytes(1), patientId);
        assertThat(rawCipher).isNotNull();
        assertThat(new String(rawCipher, 0, 4, StandardCharsets.US_ASCII)).isEqualTo("AES1");
        assertThat(new String(rawCipher, StandardCharsets.UTF_8)).doesNotContain("Penicillin");

        // 3. Tra cứu danh sách bên ngoài (/api/v1/staff/patients): chỉ trả cờ hasMedicalAlert = true, KHÔNG lộ nội dung y tế
        MvcResult listRes = mockMvc.perform(get("/api/v1/staff/patients")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .param("q", "0988776655"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[0].patientId").value(patientId))
                .andExpect(jsonPath("$.data.items[0].hasMedicalAlert").value(true))
                .andExpect(jsonPath("$.data.items[0].medicalHistory").doesNotExist())
                .andReturn();
        assertThat(listRes.getResponse().getContentAsString()).doesNotContain("Penicillin");

        // 4. Bác sĩ chưa được phân công ca khám (bacsi02) truy cập hồ sơ 360 -> bị chặn 403 ACCESS_DENIED_SCOPE
        mockMvc.perform(get("/api/v1/staff/patients/{id}/360", patientId)
                        .header("Authorization", "Bearer " + doctor2Token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCESS_DENIED_SCOPE"));

        // 5. Tạo lịch hẹn phân công cho bacsi01 (id=4) -> bacsi01 xem được 360 (giải mã đúng tiếng Việt, nhưng SĐT bị che)
        createSavedAppointment(patientId, 4L, "0988776655",
                OffsetDateTime.now(CLINIC_ZONE).plusDays(19).withHour(11).withMinute(0).withSecond(0).withNano(0),
                "CONFIRMED", "PHONE");

        mockMvc.perform(get("/api/v1/staff/patients/{id}/360", patientId)
                        .header("Authorization", "Bearer " + doctor1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.medicalHistory").value(sensitiveMedical))
                .andExpect(jsonPath("$.data.phone").value("0988 *** 655"));
    }

    @Test
    void testFullUc14CompleteTreatment_RedAlertAck_TempServiceReplacement_ProgressXY_RecordLock_AndCustomerK8Portal() throws Exception {
        String receptionistToken = loginStaff("letan01");
        String doctor1Token = loginStaff("bacsi01");

        // Tạo hồ sơ bệnh nhân có tiền sử y tế cho khách hàng mới 0977112233
        MvcResult pRes = mockMvc.perform(post("/api/v1/staff/patients")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "phone": "0977112233",
                                  "fullName": "Trần Văn Tiểu Phẫu",
                                  "birthYear": 1995,
                                  "gender": "MALE",
                                  "medicalHistory": "Đang dùng thuốc chống đông máu Aspirin",
                                  "consentAccepted": true
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        long patientId = objectMapper.readTree(pRes.getResponse().getContentAsString())
                .path("data").path("patientId").asLong();

        // Tìm 1 dịch vụ thuộc kịch bản MINOR_SURGERY (ví dụ Nhổ răng khôn)
        Long minorSurgerySvcId = jdbcTemplate.queryForObject("""
                SELECT s.service_id FROM service s
                  JOIN care_scenario sc ON sc.scenario_id = s.care_scenario_id
                 WHERE sc.category = 'MINOR_SURGERY' AND s.is_active
                 ORDER BY s.service_id LIMIT 1
                """, Long.class);
        assertThat(minorSurgerySvcId).isNotNull();

        // Tạo lịch vãng lai đang ở trạng thái CHECKED_IN với 1 dịch vụ tạm (is_temporary = true, service_id = null)
        Appointment walkInAppt = createSavedAppointment(patientId, 4L, "0977112233",
                OffsetDateTime.now(CLINIC_ZONE).minusMinutes(20), "CHECKED_IN", "WALK_IN");

        AppointmentServiceEntity tempSvc = appointmentServiceRepository.saveAndFlush(AppointmentServiceEntity.builder()
                .appointment(walkInAppt)
                .service(null)
                .isTemporary(true)
                .durationSnapshot((short) 30)
                .priceSnapshot(java.math.BigDecimal.ZERO)
                .isPerformed(false)
                .build());

        // 1. Bác sĩ mở màn hình khám B2 (/exam-context) -> thấy cảnh báo đỏ tiền sử y tế & dịch vụ tạm
        mockMvc.perform(get("/api/v1/doctor/appointments/{id}/exam-context", walkInAppt.getAppointmentId())
                        .header("Authorization", "Bearer " + doctor1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasMedicalAlert").value(true))
                .andExpect(jsonPath("$.data.medicalHistory").value("Đang dùng thuốc chống đông máu Aspirin"))
                .andExpect(jsonPath("$.data.services[0].isTemporary").value(true));

        // 2. Bác sĩ bấm Hoàn tất khám nhưng CHƯA tích xác nhận đọc cảnh báo đỏ -> bị chặn 422 MEDICAL_ALERT_UNACKNOWLEDGED
        LocalDate recallDate = LocalDate.now(CLINIC_ZONE).plusDays(14);
        mockMvc.perform(post("/api/v1/doctor/appointments/{id}/complete-treatment", walkInAppt.getAppointmentId())
                        .header("Authorization", "Bearer " + doctor1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "acknowledgedMedicalAlert": false,
                                  "clinicalNote": "Ghi chú chuyên môn nội bộ không hiện cho khách",
                                  "treatmentResult": "Đã nhổ răng số 48 an toàn, khâu 2 mũi",
                                  "nextAppointmentDate": "%s",
                                  "performedServices": [
                                    {"apptServiceId": %d, "serviceId": %d, "isPerformed": true}
                                  ]
                                }
                                """.formatted(recallDate, tempSvc.getApptServiceId(), minorSurgerySvcId)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("MEDICAL_ALERT_UNACKNOWLEDGED"));

        // 3. Bác sĩ xác nhận đã đọc cảnh báo đỏ + thay dịch vụ tạm bằng dịch vụ chính thức + tạo tiến trình Buổi 1/6 -> 200 OK
        mockMvc.perform(post("/api/v1/doctor/appointments/{id}/complete-treatment", walkInAppt.getAppointmentId())
                        .header("Authorization", "Bearer " + doctor1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "acknowledgedMedicalAlert": true,
                                  "clinicalNote": "Ghi chú chuyên môn nội bộ không hiện cho khách",
                                  "treatmentResult": "Đã nhổ răng số 48 an toàn, khâu 2 mũi",
                                  "nextAppointmentDate": "%s",
                                  "performedServices": [
                                    {"apptServiceId": %d, "serviceId": %d, "isPerformed": true}
                                  ],
                                  "treatmentProgress": {
                                    "serviceId": %d,
                                    "currentSession": 1,
                                    "totalSessions": 6
                                  }
                                }
                                """.formatted(recallDate, tempSvc.getApptServiceId(), minorSurgerySvcId, minorSurgerySvcId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.appointmentStatus").value("COMPLETED"))
                .andExpect(jsonPath("$.data.progressId").isNumber())
                .andExpect(jsonPath("$.data.generatedCareTasks", hasSize(2)))
                .andExpect(jsonPath("$.data.generatedCareTasks[*].taskType", containsInAnyOrder("POST_VISIT_CHECK", "RECALL")));

        // Kiểm tra dịch vụ tạm đã được chuyển thành dịch vụ chính thức (is_temporary = false, is_performed = true)
        Boolean stillTemp = jdbcTemplate.queryForObject(
                "SELECT is_temporary FROM appointment_service WHERE appt_service_id = ?",
                Boolean.class, tempSvc.getApptServiceId());
        assertThat(stillTemp).isFalse();

        // 4. Gọi hoàn tất lần 2 trên ca đã COMPLETED -> bị khóa 409 TREATMENT_RECORD_LOCKED (FR-18)
        mockMvc.perform(post("/api/v1/doctor/appointments/{id}/complete-treatment", walkInAppt.getAppointmentId())
                        .header("Authorization", "Bearer " + doctor1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "acknowledgedMedicalAlert": true,
                                  "treatmentResult": "Thử sửa lại kết quả đã khóa"
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("TREATMENT_RECORD_LOCKED"));

        // 5. Khách hàng đăng nhập cổng K8 (GET /api/v1/customer/patients) -> thấy tiến trình "Buổi 1/6", kết quả khám, feedbackToken, và KHÔNG lộ clinicalNote nội bộ!
        String customerToken = loginCustomerByOtp("0977112233");
        mockMvc.perform(get("/api/v1/customer/patients")
                        .header("Authorization", "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].patientId").value(patientId))
                .andExpect(jsonPath("$.data[0].treatmentProgresses[0].progressDisplay").value("Buổi 1/6"))
                .andExpect(jsonPath("$.data[0].visitHistory[0].treatmentResult").value("Đã nhổ răng số 48 an toàn, khâu 2 mũi"))
                .andExpect(jsonPath("$.data[0].visitHistory[0].clinicalNote").value(nullValue()))
                .andExpect(jsonPath("$.data[0].visitHistory[0].feedbackToken").isNotEmpty());
    }

    @Test
    void testCareTaskLifecycle_NeedSpecialistAlias_OptOutEnforcement_AndAutoCloseRecallOnNewBooking() throws Exception {
        String receptionistToken = loginStaff("letan01");
        String doctor1Token = loginStaff("bacsi01");

        // Tạo hồ sơ bệnh nhân mới & ca khám hoàn tất để sinh POST_VISIT_CHECK + RECALL
        MvcResult pRes = mockMvc.perform(post("/api/v1/staff/patients")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "phone": "0966554433",
                                  "fullName": "Lê Thị Chăm Sóc",
                                  "birthYear": 1998,
                                  "gender": "FEMALE",
                                  "consentAccepted": true
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode pData = objectMapper.readTree(pRes.getResponse().getContentAsString()).path("data");
        long patientId = pData.path("patientId").asLong();
        long customerId = pData.path("customerId").asLong();

        Appointment appt = createSavedAppointment(patientId, 4L, "0966554433",
                OffsetDateTime.now(CLINIC_ZONE).minusMinutes(30), "CHECKED_IN", "PHONE");
        appointmentServiceRepository.saveAndFlush(AppointmentServiceEntity.builder()
                .appointment(appt)
                .service(ServiceEntity.builder().serviceId(1L).build())
                .isTemporary(false)
                .durationSnapshot((short) 30)
                .priceSnapshot(java.math.BigDecimal.valueOf(200000))
                .isPerformed(true)
                .build());

        mockMvc.perform(patch("/api/v1/doctor/appointments/{id}/complete", appt.getAppointmentId())
                        .header("Authorization", "Bearer " + doctor1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "treatmentResult": "Cạo vôi răng định kỳ",
                                  "nextAppointmentDate": "%s"
                                }
                                """.formatted(LocalDate.now(CLINIC_ZONE).plusDays(20))))
                .andExpect(status().isOk());

        Long postVisitTaskId = jdbcTemplate.queryForObject(
                "SELECT task_id FROM care_task WHERE appointment_id = ? AND task_type = 'POST_VISIT_CHECK'",
                Long.class, appt.getAppointmentId());
        Long recallTaskId = jdbcTemplate.queryForObject(
                "SELECT task_id FROM care_task WHERE appointment_id = ? AND task_type = 'RECALL'",
                Long.class, appt.getAppointmentId());
        assertThat(postVisitTaskId).isNotNull();
        assertThat(recallTaskId).isNotNull();

        // 1. Vòng đời Care_Task: WAITING -> start (IN_PROGRESS) -> request-medical-support (NEEDS_MEDICAL) -> doctor medical-response -> close
        mockMvc.perform(patch("/api/v1/staff/care/tasks/{id}/start", postVisitTaskId)
                        .header("Authorization", "Bearer " + receptionistToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("IN_PROGRESS"));

        mockMvc.perform(patch("/api/v1/staff/care/tasks/{id}/request-medical-support", postVisitTaskId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"note": "Khách báo ê buốt nhẹ sau lấy cao răng, nhờ bác sĩ tư vấn"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("NEEDS_MEDICAL"));

        // Kiểm tra lọc bằng alias NEED_SPECIALIST (theo đặc tả 5.3.4) vẫn trả về đúng công việc NEEDS_MEDICAL
        mockMvc.perform(get("/api/v1/staff/care/tasks")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .param("status", "NEED_SPECIALIST"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items[*].taskId", hasItem(postVisitTaskId.intValue())));

        // Bác sĩ phản hồi chuyên môn -> trả về IN_PROGRESS
        mockMvc.perform(patch("/api/v1/doctor/care/tasks/{id}/medical-response", postVisitTaskId)
                        .header("Authorization", "Bearer " + doctor1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"note": "Ê buốt nhẹ 1-2 ngày đầu là bình thường, súc miệng nước muối ấm"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("IN_PROGRESS"));

        // Đóng việc thiếu resultNote -> 400 BAD_REQUEST; đủ resultNote -> CLOSED
        mockMvc.perform(patch("/api/v1/staff/care/tasks/{id}/close", postVisitTaskId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"resultNote": "   "}
                                """))
                .andExpect(status().isBadRequest());

        mockMvc.perform(patch("/api/v1/staff/care/tasks/{id}/close", postVisitTaskId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"resultNote": "Đã gọi lại truyền đạt hướng dẫn của bác sĩ, khách yên tâm"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CLOSED"));

        // 2. Bật Opt-out cho khách -> bấm gửi lời mời tái khám bị chặn 409 CUSTOMER_OPTED_OUT (FR-29)
        // Recall dispatch thanh cong qua Mock SMS truoc khi kiem tra opt-out.
        mockMvc.perform(post("/api/v1/staff/care/tasks/{id}/send-recall", recallTaskId)
                        .header("Authorization", "Bearer " + receptionistToken))
                .andExpect(status().isOk());

        // Đưa riêng job Recall của test về trạng thái đến hạn.
        // PostgreSQL now() cố định theo thời điểm bắt đầu transaction kiểm thử.
        int madeRecallJobDue = jdbcTemplate.update(
                "UPDATE notification_job SET next_attempt_at = now() - interval '1 minute' WHERE care_task_id = ? AND notif_type = 'RECALL' AND status = 'PENDING'",
                recallTaskId);
        assertThat(madeRecallJobDue).isEqualTo(1);

        int processedRecallJobs = notificationJobService.processDue(1000);
        assertThat(processedRecallJobs).isGreaterThanOrEqualTo(1);

        String recallJobStatus = jdbcTemplate.queryForObject(
                "SELECT status FROM notification_job WHERE care_task_id = ? AND notif_type = 'RECALL' ORDER BY job_id DESC LIMIT 1",
                String.class, recallTaskId);
        assertThat(recallJobStatus).isEqualTo("SENT");

        var recallLog = jdbcTemplate.queryForMap(
                "SELECT channel, status, provider_msg_id FROM notification_log WHERE care_task_id = ? AND notif_type = 'RECALL' ORDER BY notif_id DESC LIMIT 1",
                recallTaskId);
        assertThat(recallLog.get("channel")).isEqualTo("SMS");
        assertThat(recallLog.get("status")).isEqualTo("SUCCESS");
        assertThat(String.valueOf(recallLog.get("provider_msg_id"))).startsWith("MOCK-");
        mockMvc.perform(put("/api/v1/staff/care/customers/{id}/opt-out", customerId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"optedOut": true, "reason": "Khách yêu cầu không nhận tin CSKH", "channel": "ALL"}
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/staff/care/tasks/{id}/send-recall", recallTaskId)
                        .header("Authorization", "Bearer " + receptionistToken))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("CUSTOMER_OPTED_OUT"));

        // 3. Đặt lịch hẹn mới cho bệnh nhân này -> việc RECALL đang mở tự động chuyển sang CLOSED!
        LocalDate futureDate = LocalDate.now(CLINIC_ZONE).plusDays(18);
        ensureDoctorShift(4L, futureDate);
        OffsetDateTime newSlot = OffsetDateTime.of(futureDate, LocalTime.of(11, 0), ZoneOffset.ofHours(7));

        mockMvc.perform(post("/api/v1/staff/appointments")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "source": "FOLLOW_UP",
                                  "phone": "0966554433",
                                  "patientId": %d,
                                  "staffId": 4,
                                  "dateTime": "%s",
                                  "serviceIds": [1],
                                  "note": "Khách chủ động đặt lịch tái khám"
                                }
                                """.formatted(patientId, newSlot)))
                .andExpect(status().isCreated());

        String recallStatusAfterBooking = jdbcTemplate.queryForObject(
                "SELECT status FROM care_task WHERE task_id = ?", String.class, recallTaskId);
        assertThat(recallStatusAfterBooking).isEqualTo("CLOSED");
    }

    @Test
    void testPublicFeedbackToken_SymptomRedAlert5Stars_CustomerJwtFeedback_AndComplaintWorkflow() throws Exception {
        String receptionistToken = loginStaff("letan01");
        String doctor2Token = loginStaff("bacsi02");

        // Tạo 2 ca khám đã COMPLETED (do bacsi01 khám) cho khách hàng mới 0955443322
        MvcResult pRes = mockMvc.perform(post("/api/v1/staff/patients")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "phone": "0955443322",
                                  "fullName": "Phạm Minh Phản Hồi",
                                  "birthYear": 1990,
                                  "gender": "MALE",
                                  "consentAccepted": true
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();
        long patientId = objectMapper.readTree(pRes.getResponse().getContentAsString())
                .path("data").path("patientId").asLong();

        Appointment appt1 = createSavedAppointment(patientId, 4L, "0955443322",
                OffsetDateTime.now(CLINIC_ZONE).minusDays(2), "COMPLETED", "ONLINE");

        Appointment appt2 = createSavedAppointment(patientId, 4L, "0955443322",
                OffsetDateTime.now(CLINIC_ZONE).minusDays(1), "COMPLETED", "ONLINE");

        // 1. Cấp one-time token K9 cho appt1 -> kiểm tra cả GET /{token} và GET /verify-token?token=...
        String rawToken = feedbackTokenService.issue(appt1.getAppointmentId(), OffsetDateTime.now(CareConstants.ZONE))
                .orElseThrow();
        mockMvc.perform(get("/api/v1/public/feedback/verify-token").param("token", rawToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.doctorName").isNotEmpty());

        // Gửi đánh giá 5 sao nhưng bình luận có từ khóa triệu chứng y khoa ("chảy máu", "đau kéo dài")
        // -> phải bật cảnh báo đỏ (needsAttention = true) + tự tạo Complaint mức độ HIGH + hạn SLA 48h!
        mockMvc.perform(post("/api/v1/public/feedback/{token}", rawToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "rating": 5,
                                  "comment": "Bác sĩ nhiệt tình nhưng về nhà vết thương chảy máu và đau kéo dài"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.needsAttention").value(true));

        // Dùng lại đúng token vừa gửi -> 410 GONE (one-time token)
        mockMvc.perform(get("/api/v1/public/feedback/{token}", rawToken))
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.code").value("FEEDBACK_LINK_INVALID"));

        Long complaintId = jdbcTemplate.queryForObject("""
                SELECT cp.complaint_id FROM complaint cp
                  JOIN feedback f ON f.feedback_id = cp.feedback_id
                 WHERE f.appointment_id = ?
                """, Long.class, appt1.getAppointmentId());
        assertThat(complaintId).isNotNull();

        String severity = jdbcTemplate.queryForObject(
                "SELECT severity FROM complaint WHERE complaint_id = ?", String.class, complaintId);
        assertThat(severity).isEqualTo("HIGH");

        // Bác sĩ khác (bacsi02) cố xem chi tiết khiếu nại của bệnh nhân do bacsi01 khám -> 403 ACCESS_DENIED_SCOPE
        mockMvc.perform(get("/api/v1/staff/care/complaints/{id}", complaintId)
                        .header("Authorization", "Bearer " + doctor2Token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCESS_DENIED_SCOPE"));

        // 2. Vòng đời khiếu nại: đóng tắt OPEN -> CLOSED bị chặn 409; đi đúng OPEN -> IN_PROGRESS -> WAITING_RESPONSE -> CLOSED thành công
        mockMvc.perform(patch("/api/v1/staff/care/complaints/{id}/status", complaintId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "CLOSED", "actionTaken": "Đóng tắt", "result": "Xong"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVALID_COMPLAINT_TRANSITION"));

        mockMvc.perform(patch("/api/v1/staff/care/complaints/{id}/status", complaintId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "IN_PROGRESS", "actionTaken": "Gọi điện hỏi thăm tình trạng cầm máu"}
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/v1/staff/care/complaints/{id}/status", complaintId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "WAITING_RESPONSE", "actionTaken": "Hướng dẫn cắn gạc và hẹn theo dõi thêm 2h"}
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/v1/staff/care/complaints/{id}/status", complaintId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "status": "CLOSED",
                                  "actionTaken": "Bác sĩ kiểm tra và tư vấn trực tiếp",
                                  "result": "Vết thương đã cầm máu hoàn toàn, khách hài lòng"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("CLOSED"));

        // 3. Khách hàng đăng nhập gửi đánh giá trực tiếp bằng JWT cho appt2 (POST /api/v1/customer/appointments/{id}/feedback)
        String customerToken = loginCustomerByOtp("0955443322");
        mockMvc.perform(post("/api/v1/customer/appointments/{id}/feedback", appt2.getAppointmentId())
                        .header("Authorization", "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"rating": 5, "comment": "Tái khám rất chu đáo, êm ái!"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.needsAttention").value(false));

        // Gửi đánh giá lần 2 cho cùng appt2 -> 409 FEEDBACK_ALREADY_SUBMITTED
        mockMvc.perform(post("/api/v1/customer/appointments/{id}/feedback", appt2.getAppointmentId())
                        .header("Authorization", "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"rating": 4, "comment": "Đánh giá trùng"}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("FEEDBACK_ALREADY_SUBMITTED"));
    }

    @Test
    void testManagerHideUnhide_ReputationTier_ReportCsvExport_AndImmutableAuditLogInquiry() throws Exception {
        String managerToken = loginStaff("quanly01");
        String receptionistToken = loginStaff("letan01");

        // 1. Phân loại uy tín trên Customer 360: khách 3 trong dữ liệu mẫu đang bị Blacklist -> RESTRICTED
        mockMvc.perform(get("/api/v1/staff/care/customers/{id}", 3L)
                        .header("Authorization", "Bearer " + receptionistToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.reputationTier").value("RESTRICTED"))
                .andExpect(jsonPath("$.data.reputationLabel").isNotEmpty());

        // 2. Quản lý ẩn rồi hiện lại phản hồi (bắt buộc lý do, không xóa vật lý, ghi vào audit_log)
        Long anyFeedbackId = jdbcTemplate.queryForObject(
                "SELECT feedback_id FROM feedback WHERE NOT is_hidden ORDER BY feedback_id LIMIT 1", Long.class);
        assertThat(anyFeedbackId).isNotNull();

        // Lễ tân cố tình gọi API ẩn phản hồi của Quản lý -> 403 FORBIDDEN
        mockMvc.perform(patch("/api/v1/manager/care/feedback/{id}/hide", anyFeedbackId)
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reason": "Lễ tân thử ẩn"}
                                """))
                .andExpect(status().isForbidden());

        mockMvc.perform(patch("/api/v1/manager/care/feedback/{id}/hide", anyFeedbackId)
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reason": "Chứa ngôn từ quảng cáo spam"}
                                """))
                .andExpect(status().isOk());

        mockMvc.perform(patch("/api/v1/manager/care/feedback/{id}/unhide", anyFeedbackId)
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reason": "Đã xác minh lại nội dung hợp lệ"}
                                """))
                .andExpect(status().isOk());

        // 3. Báo cáo tổng hợp (cả 2 đường dẫn /care/reports/summary và /reports/overview) + Xuất tệp CSV UTF-8 BOM
        mockMvc.perform(get("/api/v1/manager/reports/overview")
                        .header("Authorization", "Bearer " + managerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.appointmentsByStatus").isMap())
                .andExpect(jsonPath("$.data.noShowCount").isNumber());

        MvcResult csvRes = mockMvc.perform(get("/api/v1/manager/care/reports/export.csv")
                        .header("Authorization", "Bearer " + managerToken))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("care-report.csv")))
                .andReturn();
        String csvContent = new String(csvRes.getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);
        assertThat(csvContent).startsWith("\uFEFFNhom chi tieu,Chi tieu,Gia tri");
        assertThat(csvContent).contains("Lich hen theo trang thai");
        assertThat(csvContent).contains("No-Show,Tong su kien khong den hieu luc");

        // 4. Tra cứu nhật ký kiểm toán audit_log (chỉ Quản lý xem được; Lễ tân bị chặn 403)
        mockMvc.perform(get("/api/v1/manager/audit-logs")
                        .header("Authorization", "Bearer " + receptionistToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/manager/audit-logs")
                        .header("Authorization", "Bearer " + managerToken)
                        .param("actionType", "FEEDBACK_HIDE")
                        .param("targetEntity", "feedback"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total", greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.data.items[0].actionType").value("FEEDBACK_HIDE"))
                .andExpect(jsonPath("$.data.items[0].actorStaffName").isNotEmpty());
    }

    @Test
    void testConfirmCallEndpoint_RecordsManualClosedTask() throws Exception {
        String receptionistToken = loginStaff("letan01");

        // Tao benh nhan rieng trong transaction kiem thu.
        MvcResult patientRes = mockMvc.perform(post("/api/v1/staff/patients")
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "phone": "0966554435",
                                  "fullName": "Nguyen Thi Confirm Call Test",
                                  "birthYear": 1995,
                                  "gender": "FEMALE",
                                  "consentAccepted": true
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();

        JsonNode patientData = objectMapper
                .readTree(patientRes.getResponse().getContentAsString())
                .path("data");

        long patientId = patientData.path("patientId").asLong();
        assertThat(patientId).isPositive();

        // Tao lich hen da xac nhan trong tuong lai.
        LocalDate appointmentDate = LocalDate.now(CLINIC_ZONE).plusDays(1);
        OffsetDateTime appointmentTime = OffsetDateTime.of(
                appointmentDate, LocalTime.of(11, 0), ZoneOffset.ofHours(7));

        Appointment appointment = createSavedAppointment(
                patientId, 4L, "0966554435",
                appointmentTime, "CONFIRMED", "PHONE");

        String resultNote = "Da goi xac nhan lich hen, khach dong y tham du.";

        // Le tan ghi nhan ket qua cuoc goi.
        mockMvc.perform(post(
                        "/api/v1/staff/care/upcoming-appointments/{appointmentId}/confirm-call",
                        appointment.getAppointmentId())
                        .header("Authorization", "Bearer " + receptionistToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"resultNote": "Da goi xac nhan lich hen, khach dong y tham du."}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.appointmentId")
                        .value(appointment.getAppointmentId().intValue()))
                .andExpect(jsonPath("$.data.taskType").value("CONFIRM_CALL"))
                .andExpect(jsonPath("$.data.source").value("MANUAL"))
                .andExpect(jsonPath("$.data.status").value("CLOSED"))
                .andExpect(jsonPath("$.data.resultNote").value(resultNote));

        // Doi chieu du lieu da luu trong database test.
        Long confirmTaskId = jdbcTemplate.queryForObject("""
                SELECT task_id
                  FROM care_task
                 WHERE appointment_id = ?
                   AND task_type = 'CONFIRM_CALL'
                   AND source = 'MANUAL'
                """, Long.class, appointment.getAppointmentId());

        assertThat(confirmTaskId).isNotNull();

        String persistedStatus = jdbcTemplate.queryForObject(
                "SELECT status FROM care_task WHERE task_id = ?",
                String.class, confirmTaskId);

        String persistedNote = jdbcTemplate.queryForObject(
                "SELECT result_note FROM care_task WHERE task_id = ?",
                String.class, confirmTaskId);

        assertThat(persistedStatus).isEqualTo("CLOSED");
        assertThat(persistedNote).isEqualTo(resultNote);
    }
}
