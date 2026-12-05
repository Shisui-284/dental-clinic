package com.chia.dental.patient;

import com.chia.dental.care.CareConstants;
import com.chia.dental.care.CareDtos.CareTaskView;
import com.chia.dental.care.CareDtos.FeedbackView;
import com.chia.dental.care.CareDtos.OptOutView;
import com.chia.dental.care.CareDtos.PageResult;
import com.chia.dental.care.CareQueryRepository;
import com.chia.dental.care.feedback.FeedbackTokenService;
import com.chia.dental.common.audit.AuditLogService;
import com.chia.dental.common.exception.BusinessException;
import com.chia.dental.entity.Consent;
import com.chia.dental.entity.Customer;
import com.chia.dental.entity.PatientProfile;
import com.chia.dental.patient.PatientDtos.*;
import com.chia.dental.repository.ConsentRepository;
import com.chia.dental.repository.CustomerRepository;
import com.chia.dental.repository.PatientProfileRepository;
import com.chia.dental.security.UserPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Nghiệp vụ Hồ sơ bệnh nhân, Customer 360 (có tiền sử y tế mã hóa AES-256 & cảnh báo đỏ)
 * và Cổng tra cứu lịch sử khám / tiến trình điều trị cá nhân K8 (UC-12, UC-13, UC-15, FR-16..20, NFR-01).
 */
@Service
@RequiredArgsConstructor
public class PatientMedicalService {

    private final NamedParameterJdbcTemplate jdbc;
    private final CustomerRepository customerRepository;
    private final PatientProfileRepository patientRepository;
    private final ConsentRepository consentRepository;
    private final MedicalHistoryCryptoService cryptoService;
    private final CareQueryRepository careQueries;
    private final FeedbackTokenService feedbackTokenService;
    private final AuditLogService auditLogService;

    /**
     * Tìm kiếm hồ sơ bệnh nhân theo SĐT, mã bệnh nhân (BN-000xxx) hoặc họ tên (5.3.4 Nhóm 4).
     * Bác sĩ chỉ nhìn thấy hồ sơ bệnh nhân có lịch hẹn được phân công cho mình (Least Privilege — NFR-01, NFR-02).
     * Danh sách bên ngoài KHÔNG giải mã medical_history, chỉ trả cờ hasMedicalAlert (5.3.6 mục c).
     */
    @Transactional(readOnly = true)
    public PageResult<PatientListItem> searchPatients(UserPrincipal actor, String q, int page, int size) {
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(size, 1), 100);
        Long doctorFilter = CareConstants.ROLE_DOCTOR.equals(actor.getRole()) ? actor.getId() : null;

        Long parsedId = parsePatientCodeOrId(q);
        String like = (q == null || q.isBlank()) ? null
                : "%" + q.trim().toLowerCase().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";

        String where = """
            WHERE (CAST(:doctorId AS BIGINT) IS NULL
                   OR EXISTS (SELECT 1 FROM appointment a WHERE a.patient_id = p.patient_id AND a.staff_id = CAST(:doctorId AS BIGINT)))
              AND (CAST(:like AS VARCHAR) IS NULL
                   OR lower(p.full_name) LIKE CAST(:like AS VARCHAR) ESCAPE '\\'
                   OR lower(c.phone) LIKE CAST(:like AS VARCHAR) ESCAPE '\\'
                   OR (CAST(:parsedId AS BIGINT) IS NOT NULL AND p.patient_id = CAST(:parsedId AS BIGINT)))
            """;

        MapSqlParameterSource params = new MapSqlParameterSource()
                .addValue("doctorId", doctorFilter)
                .addValue("like", like)
                .addValue("parsedId", parsedId)
                .addValue("limit", safeSize)
                .addValue("offset", (long) safePage * safeSize);

        Long total = jdbc.queryForObject(
                "SELECT count(*) FROM patient_profile p JOIN customer c ON c.customer_id = p.customer_id " + where,
                params, Long.class);

        List<PatientListItem> items = jdbc.query("""
            SELECT p.patient_id, p.customer_id, c.phone, c.is_blacklisted,
                   p.full_name, p.birth_year, p.dob, p.gender, p.address,
                   (p.medical_history IS NOT NULL AND octet_length(p.medical_history) > 0) AS has_alert
              FROM patient_profile p
              JOIN customer c ON c.customer_id = p.customer_id
            """ + where + " ORDER BY p.patient_id DESC LIMIT :limit OFFSET :offset",
                params,
                (rs, i) -> {
                    long pid = rs.getLong("patient_id");
                    String phone = CareConstants.ROLE_DOCTOR.equals(actor.getRole()) ? maskPhone(rs.getString("phone")) : rs.getString("phone");
                    return new PatientListItem(
                            pid,
                            formatPatientCode(pid),
                            rs.getLong("customer_id"),
                            phone,
                            rs.getString("full_name"),
                            rs.getShort("birth_year"),
                            rs.getObject("dob", LocalDate.class),
                            rs.getString("gender"),
                            rs.getString("address"),
                            rs.getBoolean("has_alert"),
                            rs.getBoolean("is_blacklisted")
                    );
                });

        return new PageResult<>(items, total == null ? 0 : total, safePage, safeSize);
    }

    /**
     * Xem chi tiết Customer/Patient 360 tại màn L4 & B2 (giải mã medical_history hiển thị cảnh báo đỏ).
     */
    @Transactional(readOnly = true)
    public Patient360View getPatient360(long patientId, UserPrincipal actor) {
        PatientProfile patient = patientRepository.findById(patientId)
                .orElseThrow(() -> new BusinessException("PATIENT_NOT_FOUND", "Không tìm thấy hồ sơ bệnh nhân.", HttpStatus.NOT_FOUND));

        boolean isDoctor = CareConstants.ROLE_DOCTOR.equals(actor.getRole());
        if (isDoctor && !isDoctorAssignedToPatient(actor.getId(), patientId)) {
            throw new BusinessException(
                    "ACCESS_DENIED_SCOPE",
                    "Bác sĩ chỉ được xem hồ sơ bệnh nhân thuộc danh sách ca khám được phân công.",
                    HttpStatus.FORBIDDEN);
        }

        Customer customer = patient.getCustomer();
        long customerId = customer.getCustomerId();
        boolean hasAlert = cryptoService.hasMedicalHistory(patient.getMedicalHistory());
        String decryptedHistory = cryptoService.decrypt(patient.getMedicalHistory());

        Map<String, Long> apptCounts = queryAppointmentCountsByCustomer(customerId);
        long activeNoShow = countActiveNoShow12Months(customerId);
        Reputation rep = classifyReputation(Boolean.TRUE.equals(customer.getIsBlacklisted()), activeNoShow, apptCounts);

        List<OptOutView> optOuts = isDoctor ? List.of() : careQueries.customerOverview(customerId)
                .map(o -> o.activeOptOuts())
                .orElse(List.of());

        List<TreatmentProgressView> progresses = queryProgresses(patientId);
        List<TreatmentRecordView> records = queryTreatmentRecords(patientId, false);
        List<CareTaskView> tasks = careQueries.listTasks(null, null, null, null, isDoctor ? actor.getId() : null, false, 0, 10)
                .items().stream().filter(t -> patientId == t.patientId()).toList();
        List<FeedbackView> feedbacks = careQueries.listFeedback(isDoctor ? actor.getId() : null, false, false, customerId, 0, 10)
                .items().stream().filter(f -> patientId == f.patientId()).toList();

        return new Patient360View(
                patientId,
                formatPatientCode(patientId),
                customerId,
                isDoctor ? maskPhone(customer.getPhone()) : customer.getPhone(),
                Boolean.TRUE.equals(customer.getIsBlacklisted()),
                rep.tier(),
                rep.label(),
                activeNoShow,
                patient.getFullName(),
                patient.getBirthYear(),
                patient.getDob(),
                patient.getGender(),
                patient.getAddress(),
                hasAlert,
                decryptedHistory,
                apptCounts,
                optOuts,
                progresses,
                records,
                tasks,
                feedbacks
        );
    }

    /** Lễ tân / Quản lý tạo mới hồ sơ bệnh nhân, ghi nhận consent và mã hóa AES-256 tiền sử y tế (UC-12, FR-16, FR-17). */
    @Transactional
    public Patient360View createPatient(UserPrincipal actor, CreatePatientRequest req) {
        validateDobMatchesBirthYear(req.dob(), req.birthYear());
        OffsetDateTime now = OffsetDateTime.now(CareConstants.ZONE);
        String phone = req.phone().trim();

        Customer customer = customerRepository.findByPhone(phone)
                .orElseGet(() -> customerRepository.save(Customer.builder()
                        .phone(phone)
                        .isBlacklisted(false)
                        .firstConsentAt(!Boolean.FALSE.equals(req.consentAccepted()) ? now : null)
                        .createdAt(now)
                        .build()));

        if (!Boolean.FALSE.equals(req.consentAccepted()) && customer.getFirstConsentAt() == null) {
            customer.setFirstConsentAt(now);
            customer = customerRepository.save(customer);
        }

        byte[] encryptedMedical = cryptoService.encrypt(req.medicalHistory());
        PatientProfile saved = patientRepository.saveAndFlush(PatientProfile.builder()
                .customer(customer)
                .fullName(req.fullName().trim())
                .birthYear(req.birthYear())
                .dob(req.dob())
                .gender(req.gender())
                .address(req.address() == null || req.address().isBlank() ? null : req.address().trim())
                .medicalHistory(encryptedMedical)
                .build());

        if (!Boolean.FALSE.equals(req.consentAccepted())) {
            consentRepository.save(Consent.builder()
                    .phone(phone)
                    .customer(customer)
                    .consentTime(now)
                    .channel("COUNTER")
                    .action("GIVEN")
                    .policyVersion("v1.0-2026")
                    .consentedBy(saved.getFullName())
                    .forPatient(saved)
                    .relation(req.relation() != null && !req.relation().isBlank() ? req.relation() : "SELF")
                    .isGuardian(Boolean.TRUE.equals(req.isGuardian()))
                    .build());
        }

        auditLogService.logStaff(
                actor.getId(),
                "PATIENT_CREATE",
                "patient_profile",
                saved.getPatientId(),
                null,
                Map.of("fullName", saved.getFullName(), "birthYear", saved.getBirthYear(), "hasMedicalHistory", encryptedMedical != null)
        );

        return getPatient360(saved.getPatientId(), actor);
    }

    /** Lễ tân / Bác sĩ phụ trách / Quản lý cập nhật hành chính & tiền sử y tế AES-256 (UC-12, UC-13, FR-16, FR-17). */
    @Transactional
    public Patient360View updatePatient(long patientId, UserPrincipal actor, UpdatePatientRequest req) {
        PatientProfile patient = patientRepository.findById(patientId)
                .orElseThrow(() -> new BusinessException("PATIENT_NOT_FOUND", "Không tìm thấy hồ sơ bệnh nhân.", HttpStatus.NOT_FOUND));

        if (CareConstants.ROLE_DOCTOR.equals(actor.getRole()) && !isDoctorAssignedToPatient(actor.getId(), patientId)) {
            throw new BusinessException(
                    "ACCESS_DENIED_SCOPE",
                    "Bác sĩ chỉ được cập nhật hồ sơ của bệnh nhân được phân công.",
                    HttpStatus.FORBIDDEN);
        }

        validateDobMatchesBirthYear(req.dob(), req.birthYear());

        boolean oldAlert = cryptoService.hasMedicalHistory(patient.getMedicalHistory());
        patient.setFullName(req.fullName().trim());
        patient.setBirthYear(req.birthYear());
        patient.setDob(req.dob());
        patient.setGender(req.gender());
        patient.setAddress(req.address() == null || req.address().isBlank() ? null : req.address().trim());
        if (req.medicalHistory() != null) {
            patient.setMedicalHistory(req.medicalHistory().isBlank() ? null : cryptoService.encrypt(req.medicalHistory()));
        }

        patient = patientRepository.saveAndFlush(patient);
        boolean newAlert = cryptoService.hasMedicalHistory(patient.getMedicalHistory());

        auditLogService.logStaff(
                actor.getId(),
                "PATIENT_UPDATE",
                "patient_profile",
                patientId,
                Map.of("hasMedicalAlert", oldAlert),
                Map.of("fullName", patient.getFullName(), "birthYear", patient.getBirthYear(), "hasMedicalAlert", newAlert)
        );

        return getPatient360(patientId, actor);
    }

    /**
     * Cổng khách hàng K8: Xem danh sách hồ sơ bệnh nhân thuộc customerId trong JWT (chống IDOR — NFR-02),
     * kèm tiến trình điều trị X/Y và lịch sử các buổi khám đã hoàn tất (UC-15, FR-18, FR-19).
     */
    @Transactional
    public List<CustomerPatientPortalView> getCustomerPatientsPortal(UserPrincipal customerPrincipal) {
        List<PatientProfile> profiles = patientRepository.findByCustomerCustomerId(customerPrincipal.getId());
        return profiles.stream()
                .map(this::toCustomerPatientPortalView)
                .toList();
    }

    /**
     * Cổng khách hàng K8 (deep link theo patientId): kiểm tra chặt ownership chống IDOR (NFR-02, 5.2 mục 6.2).
     * Nếu khách hàng sửa URL trỏ sang hồ sơ của SĐT khác -> trả 403 ACCESS_DENIED_SCOPE.
     */
    @Transactional
    public CustomerPatientPortalView getCustomerPatientPortalById(long patientId, UserPrincipal customerPrincipal) {
        PatientProfile profile = patientRepository.findById(patientId)
                .orElseThrow(() -> new BusinessException("ACCESS_DENIED_SCOPE", "Bạn không có quyền xem hồ sơ này.", HttpStatus.FORBIDDEN));
        if (!profile.getCustomer().getCustomerId().equals(customerPrincipal.getId())) {
            throw new BusinessException("ACCESS_DENIED_SCOPE", "Bạn không có quyền xem hồ sơ này.", HttpStatus.FORBIDDEN);
        }
        return toCustomerPatientPortalView(profile);
    }

    private CustomerPatientPortalView toCustomerPatientPortalView(PatientProfile p) {
        return new CustomerPatientPortalView(
                p.getPatientId(),
                formatPatientCode(p.getPatientId()),
                p.getFullName(),
                p.getBirthYear(),
                p.getDob(),
                p.getGender(),
                p.getAddress(),
                queryProgresses(p.getPatientId()),
                queryTreatmentRecords(p.getPatientId(), true)
        );
    }

    // ============================================================ helpers

    public record Reputation(String tier, String label) {}

    public static Reputation classifyReputation(boolean blacklisted, long activeNoShowCount, Map<String, Long> apptCounts) {
        if (blacklisted || activeNoShowCount >= 3) {
            return new Reputation("RESTRICTED", "Hạn chế tự đặt lịch (Blacklist)");
        }
        if (activeNoShowCount == 2) {
            return new Reputation("WARNING", "Cần lưu ý (2 lần không đến)");
        }
        long visited = apptCounts.getOrDefault("COMPLETED", 0L) + apptCounts.getOrDefault("CHECKED_IN", 0L);
        if (visited >= 3 && activeNoShowCount == 0) {
            return new Reputation("LOYAL", "Khách hàng uy tín cao");
        }
        return new Reputation("NORMAL", "Bình thường");
    }

    public List<TreatmentProgressView> queryProgresses(long patientId) {
        return jdbc.query("""
            SELECT tp.progress_id, tp.patient_id, tp.service_id, s.name AS service_name,
                   tp.start_date, tp.expected_end, tp.current_session, tp.total_sessions, tp.status
              FROM treatment_progress tp
              JOIN service s ON s.service_id = tp.service_id
             WHERE tp.patient_id = :pid
             ORDER BY (tp.status = 'IN_PROGRESS') DESC, tp.start_date DESC, tp.progress_id DESC
            """, new MapSqlParameterSource("pid", patientId), (rs, i) -> {
            short cur = rs.getShort("current_session");
            short tot = rs.getShort("total_sessions");
            return new TreatmentProgressView(
                    rs.getLong("progress_id"),
                    rs.getLong("patient_id"),
                    rs.getLong("service_id"),
                    rs.getString("service_name"),
                    rs.getObject("start_date", LocalDate.class),
                    rs.getObject("expected_end", LocalDate.class),
                    cur,
                    tot,
                    "Buổi " + cur + "/" + tot,
                    rs.getString("status")
            );
        });
    }

    private List<TreatmentRecordView> queryTreatmentRecords(long patientId, boolean issueFeedbackTokenIfEligible) {
        OffsetDateTime now = OffsetDateTime.now(CareConstants.ZONE);
        return jdbc.query("""
            SELECT tr.record_id, tr.appointment_id, a.date_time, a.status AS appt_status,
                   tr.staff_id, d.full_name AS doctor_name,
                   tr.clinical_note, tr.treatment_result, tr.next_appointment_date, tr.created_at,
                   EXISTS (SELECT 1 FROM feedback f WHERE f.appointment_id = tr.appointment_id) AS has_feedback,
                   COALESCE((SELECT string_agg(COALESCE(s.name, 'Dịch vụ tạm'), ', ' ORDER BY aps.appt_service_id)
                               FROM appointment_service aps
                               LEFT JOIN service s ON s.service_id = aps.service_id
                              WHERE aps.appointment_id = tr.appointment_id AND aps.is_performed), '') AS services
              FROM treatment_record tr
              JOIN appointment a ON a.appointment_id = tr.appointment_id
              JOIN staff_account d ON d.staff_id = tr.staff_id
             WHERE tr.patient_id = :pid
             ORDER BY a.date_time DESC, tr.record_id DESC
            """, new MapSqlParameterSource("pid", patientId), (rs, i) -> mapRecord(rs, issueFeedbackTokenIfEligible, now));
    }

    private TreatmentRecordView mapRecord(ResultSet rs, boolean issueToken, OffsetDateTime now) throws SQLException {
        long apptId = rs.getLong("appointment_id");
        OffsetDateTime apptTime = rs.getObject("date_time", OffsetDateTime.class);
        boolean hasFeedback = rs.getBoolean("has_feedback");
        String apptStatus = rs.getString("appt_status");
        String token = null;
        if (issueToken && !hasFeedback && "COMPLETED".equals(apptStatus)) {
            token = feedbackTokenService.issue(apptId, now).orElse(null);
        }
        int year = apptTime != null ? apptTime.atZoneSameInstant(CareConstants.ZONE).getYear() : LocalDate.now().getYear();
        return new TreatmentRecordView(
                rs.getLong("record_id"),
                apptId,
                String.format("LH-%d-%06d", year, apptId),
                apptTime,
                rs.getLong("staff_id"),
                rs.getString("doctor_name"),
                rs.getString("services"),
                 issueToken ? null : rs.getString("clinical_note"), // K8 cổng khách chỉ hiển thị kết quả cơ bản, ẩn ghi chú lâm sàng nội bộ
                rs.getString("treatment_result"),
                rs.getObject("next_appointment_date", LocalDate.class),
                rs.getObject("created_at", OffsetDateTime.class),
                hasFeedback,
                token
        );
    }

    private boolean isDoctorAssignedToPatient(long doctorId, long patientId) {
        Integer cnt = jdbc.queryForObject(
                "SELECT count(*) FROM appointment WHERE patient_id = :pid AND staff_id = :sid",
                new MapSqlParameterSource().addValue("pid", patientId).addValue("sid", doctorId),
                Integer.class);
        return cnt != null && cnt > 0;
    }

    private Map<String, Long> queryAppointmentCountsByCustomer(long customerId) {
        Map<String, Long> counts = new LinkedHashMap<>();
        jdbc.query("""
            SELECT a.status, count(*) FROM appointment a
              JOIN patient_profile pp ON pp.patient_id = a.patient_id
             WHERE pp.customer_id = :cid GROUP BY a.status
            """, new MapSqlParameterSource("cid", customerId), rs -> {
            counts.put(rs.getString(1), rs.getLong(2));
        });
        return counts;
    }

    private long countActiveNoShow12Months(long customerId) {
        Long n = jdbc.queryForObject("""
            SELECT count(*) FROM no_show_event e
              JOIN patient_profile pp ON pp.patient_id = e.patient_id
             WHERE pp.customer_id = :cid AND NOT e.is_reversed
               AND e.occurred_at >= now() - interval '12 months'
            """, new MapSqlParameterSource("cid", customerId), Long.class);
        return n == null ? 0 : n;
    }

    private static void validateDobMatchesBirthYear(LocalDate dob, Short birthYear) {
        if (dob != null && birthYear != null && dob.getYear() != birthYear.intValue()) {
            throw new BusinessException(
                    "DOB_BIRTHYEAR_MISMATCH",
                    "Năm của ngày sinh (dob) phải khớp với năm sinh (birthYear).",
                    HttpStatus.BAD_REQUEST);
        }
    }

    public static String formatPatientCode(long patientId) {
        return String.format("BN-%06d", patientId);
    }

    private static Long parsePatientCodeOrId(String q) {
        if (q == null || q.isBlank()) return null;
        String cleaned = q.trim().toUpperCase();
        if (cleaned.startsWith("BN-")) {
            cleaned = cleaned.substring(3);
        }
        try {
            return Long.parseLong(cleaned);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static String maskPhone(String phone) {
        if (phone == null || phone.length() < 7) return phone;
        return phone.substring(0, 4) + " *** " + phone.substring(phone.length() - 3);
    }
}

