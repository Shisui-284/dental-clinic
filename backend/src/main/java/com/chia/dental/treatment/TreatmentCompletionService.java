package com.chia.dental.treatment;

import com.chia.dental.care.CareConstants;
import com.chia.dental.care.task.CareTriggerService;
import com.chia.dental.care.task.CareTriggerService.GeneratedTaskSummary;
import com.chia.dental.common.audit.AuditLogService;
import com.chia.dental.common.exception.BusinessException;
import com.chia.dental.entity.PatientProfile;
import com.chia.dental.entity.ServiceEntity;
import com.chia.dental.patient.MedicalHistoryCryptoService;
import com.chia.dental.patient.PatientDtos.TreatmentProgressView;
import com.chia.dental.patient.PatientMedicalService;
import com.chia.dental.repository.PatientProfileRepository;
import com.chia.dental.repository.ServiceRepository;
import com.chia.dental.security.UserPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.*;

/**
 * Nghiệp vụ Khám điều trị, Cảnh báo đỏ tiền sử y tế, Tiến trình nhiều buổi X/Y & Hoàn tất khám (Màn B2 — UC-13, UC-14, UC-17, 5.3.5 mục 5):
 *  1. Kiểm tra bác sĩ phụ trách (403 ACCESS_DENIED_SCOPE), chặn sửa ca đã COMPLETED (409 TREATMENT_RECORD_LOCKED).
 *  2. Bắt buộc xác nhận đã đọc Cảnh báo đỏ tiền sử y tế nếu bệnh nhân có medical_history (422 MEDICAL_ALERT_UNACKNOWLEDGED).
 *  3. Hỗ trợ cập nhật tiền sử y tế mới (mã hóa AES-256).
 *  4. Cập nhật dịch vụ thực tế (is_performed) và chuyển đổi dịch vụ tạm thời (is_temporary) của khách vãng lai.
 *  5. Tạo mới / cập nhật tiến trình điều trị nhiều buổi (treatment_progress: Buổi X/Y).
 *  6. Lưu treatment_record, chuyển lịch sang COMPLETED và tự sinh công việc CSKH (POST_VISIT_CHECK, RECALL).
 */
@Service
@RequiredArgsConstructor
public class TreatmentCompletionService {

    private final JdbcTemplate jdbc;
    private final NamedParameterJdbcTemplate named;
    private final PatientProfileRepository patientRepository;
    private final ServiceRepository serviceRepository;
    private final MedicalHistoryCryptoService cryptoService;
    private final PatientMedicalService patientMedicalService;
    private final CareTriggerService careTriggerService;
    private final ApplicationEventPublisher events;
    private final AuditLogService audit;

    public record PerformedServiceInput(Long apptServiceId, Long serviceId, Boolean isPerformed) {}

    public record TreatmentProgressInput(
            Long progressId,
            Long serviceId,
            Integer currentSession,
            Integer totalSessions,
            LocalDate expectedEnd,
            String status) {}

    public record CompleteRequest(
            Boolean acknowledgedMedicalAlert,
            String updatedMedicalHistory,
            String clinicalNote,
            String treatmentResult,
            LocalDate nextAppointmentDate,
            List<Long> performedServiceIds,
            List<PerformedServiceInput> performedServices,
            TreatmentProgressInput treatmentProgress) {}

    public record CompleteTreatmentResponse(
            Long recordId,
            String appointmentStatus,
            Long progressId,
            List<GeneratedTaskSummary> generatedCareTasks) {}

    public record ExamAppointmentServiceView(
            Long apptServiceId,
            Long serviceId,
            String serviceName,
            boolean isTemporary,
            short durationSnapshot,
            BigDecimal priceSnapshot,
            boolean isPerformed) {}

    public record ExamContextView(
            Long appointmentId,
            String appointmentCode,
            String status,
            OffsetDateTime dateTime,
            Long patientId,
            String patientCode,
            String patientName,
            Short birthYear,
            String gender,
            boolean hasMedicalAlert,
            String medicalHistory,
            List<ExamAppointmentServiceView> services,
            List<TreatmentProgressView> activeProgresses) {}

    @Transactional(readOnly = true)
    public ExamContextView getExamContext(long appointmentId, UserPrincipal actor) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
            SELECT a.appointment_id, a.status, a.staff_id, a.patient_id, a.date_time
              FROM appointment a WHERE a.appointment_id = ?
            """, appointmentId);
        if (rows.isEmpty()) {
            throw new BusinessException("APPOINTMENT_NOT_FOUND", "Không tìm thấy lịch hẹn.", HttpStatus.NOT_FOUND);
        }
        Map<String, Object> a = rows.get(0);
        long staffId = ((Number) a.get("staff_id")).longValue();
        if (CareConstants.ROLE_DOCTOR.equals(actor.getRole()) && staffId != actor.getId()) {
            throw new BusinessException("ACCESS_DENIED_SCOPE", "Bạn chỉ xem được ca khám do chính bạn phụ trách.", HttpStatus.FORBIDDEN);
        }

        long patientId = ((Number) a.get("patient_id")).longValue();
        PatientProfile patient = patientRepository.findById(patientId)
                .orElseThrow(() -> new BusinessException("PATIENT_NOT_FOUND", "Không tìm thấy hồ sơ bệnh nhân.", HttpStatus.NOT_FOUND));

        OffsetDateTime dt = a.get("date_time") instanceof OffsetDateTime o ? o
                : ((java.sql.Timestamp) a.get("date_time")).toInstant().atZone(CareConstants.ZONE).toOffsetDateTime();
        String code = String.format("LH-%d-%06d", dt.atZoneSameInstant(CareConstants.ZONE).getYear(), appointmentId);

        List<ExamAppointmentServiceView> svcs = jdbc.query("""
            SELECT aps.appt_service_id, aps.service_id, COALESCE(s.name, 'Dịch vụ tạm') AS service_name,
                   aps.is_temporary, aps.duration_snapshot, aps.price_snapshot, aps.is_performed
              FROM appointment_service aps
              LEFT JOIN service s ON s.service_id = aps.service_id
             WHERE aps.appointment_id = ?
             ORDER BY aps.appt_service_id
            """, (rs, i) -> new ExamAppointmentServiceView(
                rs.getLong("appt_service_id"),
                rs.getObject("service_id") == null ? null : rs.getLong("service_id"),
                rs.getString("service_name"),
                rs.getBoolean("is_temporary"),
                rs.getShort("duration_snapshot"),
                rs.getBigDecimal("price_snapshot"),
                rs.getBoolean("is_performed")
        ), appointmentId);

        return new ExamContextView(
                appointmentId,
                code,
                String.valueOf(a.get("status")),
                dt,
                patientId,
                PatientMedicalService.formatPatientCode(patientId),
                patient.getFullName(),
                patient.getBirthYear(),
                patient.getGender(),
                cryptoService.hasMedicalHistory(patient.getMedicalHistory()),
                cryptoService.decrypt(patient.getMedicalHistory()),
                svcs,
                patientMedicalService.queryProgresses(patientId)
        );
    }

    @Transactional
    public CompleteTreatmentResponse complete(long appointmentId, UserPrincipal actor, CompleteRequest req) {
        if (req == null || req.treatmentResult() == null || req.treatmentResult().isBlank()) {
            throw new BusinessException("TREATMENT_RESULT_REQUIRED", "Bắt buộc nhập kết quả điều trị trước khi hoàn tất.", HttpStatus.BAD_REQUEST);
        }
        if (req.nextAppointmentDate() != null && !req.nextAppointmentDate().isAfter(LocalDate.now(CareConstants.ZONE))) {
            throw new BusinessException("INVALID_NEXT_DATE", "Ngày tái khám đề xuất phải sau hôm nay.", HttpStatus.BAD_REQUEST);
        }

        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT status, staff_id, patient_id FROM appointment WHERE appointment_id = ? FOR UPDATE", appointmentId);
        if (rows.isEmpty()) {
            throw new BusinessException("APPOINTMENT_NOT_FOUND", "Không tìm thấy lịch hẹn.", HttpStatus.NOT_FOUND);
        }
        Map<String, Object> a = rows.get(0);
        long staffId = ((Number) a.get("staff_id")).longValue();
        long patientId = ((Number) a.get("patient_id")).longValue();
        String currentStatus = String.valueOf(a.get("status"));

        if (CareConstants.ROLE_DOCTOR.equals(actor.getRole()) && staffId != actor.getId()) {
            throw new BusinessException("ACCESS_DENIED_SCOPE", "Bạn chỉ hoàn tất được lịch khám do chính bạn phụ trách.", HttpStatus.FORBIDDEN);
        }
        if ("COMPLETED".equals(currentStatus)) {
            throw new BusinessException("TREATMENT_RECORD_LOCKED",
                    "Không được phép sửa hồ sơ điều trị khi lịch hẹn đã chuyển sang COMPLETED.", HttpStatus.CONFLICT);
        }
        if (!"CHECKED_IN".equals(currentStatus)) {
            throw new BusinessException("INVALID_APPOINTMENT_STATE", "Chỉ hoàn tất được lịch đang ở trạng thái Đã đến.", HttpStatus.CONFLICT);
        }

        PatientProfile patient = patientRepository.findById(patientId)
                .orElseThrow(() -> new BusinessException("PATIENT_NOT_FOUND", "Không tìm thấy hồ sơ bệnh nhân.", HttpStatus.NOT_FOUND));

        // Kiểm tra xác nhận đã đọc Cảnh báo đỏ tiền sử y tế (5.3.5 mục 5, mã lỗi 5.3.3d)
        if (cryptoService.hasMedicalHistory(patient.getMedicalHistory())
                && !Boolean.TRUE.equals(req.acknowledgedMedicalAlert())) {
            throw new BusinessException(
                    "MEDICAL_ALERT_UNACKNOWLEDGED",
                    "Bệnh nhân có cảnh báo đỏ tiền sử y tế. Bác sĩ bắt buộc xác nhận đã đọc trước khi hoàn tất khám.",
                    HttpStatus.UNPROCESSABLE_ENTITY);
        }

        // Cập nhật tiền sử y tế mới nếu bác sĩ bổ sung (mã hóa AES-256)
        if (req.updatedMedicalHistory() != null) {
            patient.setMedicalHistory(req.updatedMedicalHistory().isBlank()
                    ? null
                    : cryptoService.encrypt(req.updatedMedicalHistory()));
            patientRepository.saveAndFlush(patient);
        }

        // Cập nhật dịch vụ thực tế (is_performed) & thay thế dịch vụ tạm (is_temporary)
        applyPerformedServices(appointmentId, req);

        Integer performedCount = jdbc.queryForObject(
                "SELECT count(*) FROM appointment_service WHERE appointment_id = ? AND is_performed = TRUE",
                Integer.class, appointmentId);
        if (performedCount == null || performedCount == 0) {
            throw new BusinessException(
                    "PERFORMED_SERVICE_REQUIRED",
                    "Cần đánh dấu ít nhất một dịch vụ thực tế đã thực hiện trước khi hoàn tất khám.",
                    HttpStatus.BAD_REQUEST);
        }

        // Cập nhật hoặc tạo mới tiến trình điều trị nhiều buổi (treatment_progress — Buổi X/Y)
        Long progressId = upsertTreatmentProgress(patientId, req.treatmentProgress());

        // Lưu kết quả điều trị (treatment_record)
        Long recordId = named.queryForObject("""
            INSERT INTO treatment_record (appointment_id, patient_id, staff_id, clinical_note, treatment_result, next_appointment_date)
            VALUES (:appt, :patient, :staff, :note, :result, :next)
            ON CONFLICT (appointment_id) DO UPDATE
               SET clinical_note = EXCLUDED.clinical_note,
                   treatment_result = EXCLUDED.treatment_result,
                   next_appointment_date = EXCLUDED.next_appointment_date
            RETURNING record_id
            """, new MapSqlParameterSource()
                .addValue("appt", appointmentId)
                .addValue("patient", patientId)
                .addValue("staff", staffId)
                .addValue("note", req.clinicalNote())
                .addValue("result", req.treatmentResult().trim())
                .addValue("next", req.nextAppointmentDate()), Long.class);

        jdbc.update("UPDATE appointment SET status = 'COMPLETED' WHERE appointment_id = ?", appointmentId);

        Map<String, Object> auditNew = new LinkedHashMap<>();
        auditNew.put("status", "COMPLETED");
        auditNew.put("recordId", recordId);
        if (progressId != null) {
            auditNew.put("progressId", progressId);
        }
        if (req.nextAppointmentDate() != null) {
            auditNew.put("nextAppointmentDate", req.nextAppointmentDate().toString());
        }
        audit.logStaff(actor.getId(), "APPOINTMENT_COMPLETE", "appointment", appointmentId,
                Map.of("status", "CHECKED_IN"), auditNew);

        List<GeneratedTaskSummary> generatedTasks = careTriggerService.ensureTasksInCurrentTx(appointmentId);
        events.publishEvent(new AppointmentCompletedEvent(appointmentId));

        return new CompleteTreatmentResponse(recordId, "COMPLETED", progressId, generatedTasks);
    }

    private void applyPerformedServices(long appointmentId, CompleteRequest req) {
        if (req.performedServices() != null && !req.performedServices().isEmpty()) {
            jdbc.update("UPDATE appointment_service SET is_performed = FALSE WHERE appointment_id = ?", appointmentId);
            for (PerformedServiceInput item : req.performedServices()) {
                boolean performed = !Boolean.FALSE.equals(item.isPerformed());
                if (item.apptServiceId() != null) {
                    if (item.serviceId() != null) {
                        ServiceEntity svc = loadActiveService(item.serviceId());
                        jdbc.update("""
                            UPDATE appointment_service
                               SET service_id = ?, is_temporary = FALSE,
                                   duration_snapshot = ?, price_snapshot = ?, is_performed = ?
                             WHERE appt_service_id = ? AND appointment_id = ?
                            """, svc.getServiceId(), svc.getDuration(), svc.getPrice(), performed,
                                item.apptServiceId(), appointmentId);
                    } else {
                        jdbc.update("UPDATE appointment_service SET is_performed = ? WHERE appt_service_id = ? AND appointment_id = ?",
                                performed, item.apptServiceId(), appointmentId);
                    }
                } else if (item.serviceId() != null) {
                    ServiceEntity svc = loadActiveService(item.serviceId());
                    int updated = jdbc.update("""
                        UPDATE appointment_service SET is_performed = ?
                         WHERE appointment_id = ? AND service_id = ?
                        """, performed, appointmentId, svc.getServiceId());
                    if (updated == 0 && performed) {
                        // Thay dịch vụ tạm đầu tiên nếu có, hoặc thêm dòng dịch vụ phát sinh mới
                        int replacedTemp = jdbc.update("""
                            UPDATE appointment_service
                               SET service_id = ?, is_temporary = FALSE,
                                   duration_snapshot = ?, price_snapshot = ?, is_performed = TRUE
                             WHERE appt_service_id = (
                                   SELECT appt_service_id FROM appointment_service
                                    WHERE appointment_id = ? AND is_temporary = TRUE
                                    ORDER BY appt_service_id LIMIT 1)
                            """, svc.getServiceId(), svc.getDuration(), svc.getPrice(), appointmentId);
                        if (replacedTemp == 0) {
                            jdbc.update("""
                                INSERT INTO appointment_service (appointment_id, service_id, is_temporary, duration_snapshot, price_snapshot, is_performed)
                                VALUES (?, ?, FALSE, ?, ?, TRUE)
                                """, appointmentId, svc.getServiceId(), svc.getDuration(), svc.getPrice());
                        }
                    }
                }
            }
            return;
        }

        if (req.performedServiceIds() != null) {
            if (req.performedServiceIds().isEmpty()) {
                jdbc.update("UPDATE appointment_service SET is_performed = FALSE WHERE appointment_id = ?", appointmentId);
                return;
            }
            jdbc.update("UPDATE appointment_service SET is_performed = FALSE WHERE appointment_id = ?", appointmentId);
            for (Long svcId : req.performedServiceIds()) {
                ServiceEntity svc = loadActiveService(svcId);
                int updated = jdbc.update(
                        "UPDATE appointment_service SET is_performed = TRUE WHERE appointment_id = ? AND service_id = ?",
                        appointmentId, svc.getServiceId());
                if (updated == 0) {
                    int replacedTemp = jdbc.update("""
                        UPDATE appointment_service
                           SET service_id = ?, is_temporary = FALSE,
                               duration_snapshot = ?, price_snapshot = ?, is_performed = TRUE
                         WHERE appt_service_id = (
                               SELECT appt_service_id FROM appointment_service
                                WHERE appointment_id = ? AND is_temporary = TRUE
                                ORDER BY appt_service_id LIMIT 1)
                        """, svc.getServiceId(), svc.getDuration(), svc.getPrice(), appointmentId);
                    if (replacedTemp == 0) {
                        jdbc.update("""
                            INSERT INTO appointment_service (appointment_id, service_id, is_temporary, duration_snapshot, price_snapshot, is_performed)
                            VALUES (?, ?, FALSE, ?, ?, TRUE)
                            """, appointmentId, svc.getServiceId(), svc.getDuration(), svc.getPrice());
                    }
                }
            }
            return;
        }

        // Mặc định: coi toàn bộ dịch vụ của lịch là đã thực hiện
        jdbc.update("UPDATE appointment_service SET is_performed = TRUE WHERE appointment_id = ?", appointmentId);
    }

    private Long upsertTreatmentProgress(long patientId, TreatmentProgressInput tp) {
        if (tp == null) {
            return null;
        }
        if (tp.totalSessions() == null || tp.totalSessions() <= 0) {
            throw new BusinessException("INVALID_PROGRESS", "Tổng số buổi điều trị (totalSessions) phải lớn hơn 0.", HttpStatus.BAD_REQUEST);
        }
        int current = tp.currentSession() == null ? 1 : tp.currentSession();
        int total = tp.totalSessions();
        if (current < 0 || current > total) {
            throw new BusinessException("INVALID_PROGRESS",
                    "Buổi điều trị hiện tại (currentSession) phải nằm trong khoảng 0.." + total + ".",
                    HttpStatus.BAD_REQUEST);
        }

        String status = tp.status() == null || tp.status().isBlank()
                ? (current == total ? "COMPLETED" : "IN_PROGRESS")
                : tp.status().trim().toUpperCase();
        if (!Set.of("IN_PROGRESS", "PAUSED", "COMPLETED", "CANCELLED").contains(status)) {
            throw new BusinessException("INVALID_PROGRESS_STATUS",
                    "Trạng thái tiến trình phải là IN_PROGRESS, PAUSED, COMPLETED hoặc CANCELLED.",
                    HttpStatus.BAD_REQUEST);
        }
        if (current == total && "IN_PROGRESS".equals(status)) {
            status = "COMPLETED";
        }

        LocalDate today = LocalDate.now(CareConstants.ZONE);

        if (tp.progressId() != null) {
            List<LocalDate> existingStarts = jdbc.query(
                    "SELECT start_date FROM treatment_progress WHERE progress_id = ? AND patient_id = ?",
                    (rs, i) -> rs.getObject("start_date", LocalDate.class),
                    tp.progressId(), patientId);
            if (existingStarts.isEmpty()) {
                throw new BusinessException("PROGRESS_NOT_FOUND", "Không tìm thấy tiến trình điều trị của bệnh nhân.", HttpStatus.NOT_FOUND);
            }
            LocalDate startDate = existingStarts.get(0);
            if (tp.expectedEnd() != null && tp.expectedEnd().isBefore(startDate)) {
                throw new BusinessException("INVALID_PROGRESS_DATE", "Ngày dự kiến kết thúc không được trước ngày bắt đầu.", HttpStatus.BAD_REQUEST);
            }
            jdbc.update("""
                UPDATE treatment_progress
                   SET current_session = ?, total_sessions = ?, expected_end = COALESCE(?, expected_end), status = ?
                 WHERE progress_id = ? AND patient_id = ?
                """, (short) current, (short) total, tp.expectedEnd(), status, tp.progressId(), patientId);
            return tp.progressId();
        }

        if (tp.serviceId() == null) {
            throw new BusinessException("PROGRESS_SERVICE_REQUIRED", "Vui lòng chọn dịch vụ (serviceId) cho tiến trình điều trị.", HttpStatus.BAD_REQUEST);
        }
        loadActiveService(tp.serviceId());

        // Tìm tiến trình đang mở cùng dịch vụ của bệnh nhân (nếu có) để cập nhật thay vì tạo trùng
        List<Long> openIds = jdbc.queryForList("""
            SELECT progress_id FROM treatment_progress
             WHERE patient_id = ? AND service_id = ? AND status IN ('IN_PROGRESS', 'PAUSED')
             ORDER BY progress_id DESC LIMIT 1
            """, Long.class, patientId, tp.serviceId());

        if (!openIds.isEmpty()) {
            long existingId = openIds.get(0);
            jdbc.update("""
                UPDATE treatment_progress
                   SET current_session = ?, total_sessions = ?, expected_end = COALESCE(?, expected_end), status = ?
                 WHERE progress_id = ?
                """, (short) current, (short) total, tp.expectedEnd(), status, existingId);
            return existingId;
        }

        if (tp.expectedEnd() != null && tp.expectedEnd().isBefore(today)) {
            throw new BusinessException("INVALID_PROGRESS_DATE", "Ngày dự kiến kết thúc không được trước hôm nay.", HttpStatus.BAD_REQUEST);
        }

        return named.queryForObject("""
            INSERT INTO treatment_progress (patient_id, service_id, start_date, expected_end, current_session, total_sessions, status)
            VALUES (:patientId, :serviceId, :startDate, :expectedEnd, :cur, :tot, :status)
            RETURNING progress_id
            """, new MapSqlParameterSource()
                .addValue("patientId", patientId)
                .addValue("serviceId", tp.serviceId())
                .addValue("startDate", today)
                .addValue("expectedEnd", tp.expectedEnd())
                .addValue("cur", (short) current)
                .addValue("tot", (short) total)
                .addValue("status", status), Long.class);
    }

    private ServiceEntity loadActiveService(Long serviceId) {
        return serviceRepository.findById(serviceId)
                .filter(s -> Boolean.TRUE.equals(s.getIsActive()))
                .orElseThrow(() -> new BusinessException("SERVICE_NOT_FOUND", "Không tìm thấy dịch vụ #" + serviceId, HttpStatus.NOT_FOUND));
    }
}
