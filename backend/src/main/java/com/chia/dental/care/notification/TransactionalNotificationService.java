package com.chia.dental.care.notification;

import com.chia.dental.care.CareConstants;
import com.chia.dental.care.support.AssigneeSelector;
import com.chia.dental.care.support.CareSettings;
import com.chia.dental.care.support.WorkingTimeCalculator;
import com.chia.dental.entity.Appointment;
import com.chia.dental.entity.AppointmentServiceEntity;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Bộ điều hợp gửi thông báo giao dịch cho phân hệ Đặt lịch & Xác thực (5.3.6 mục b, FR-27, FR-28, FR-29, NFR-10):
 *  - Kiểm tra chính sách Opt-out (nhóm giao dịch OTP / CONFIRMED / RESCHEDULED / CANCELLED không bao giờ bị chặn).
 *  - Ưu tiên gửi qua Zalo ZNS -> nếu bị từ chối hoặc lỗi thì tự động chuyển kênh dự phòng SMS Brandname.
 *  - Mỗi lần thử gửi trên mỗi kênh ghi 1 dòng append-only vào bảng notification_log.
 *  - Riêng thông báo xác nhận lịch (APPOINTMENT_CONFIRMED): nếu cả 2 kênh đều thất bại, tự động sinh
 *    công việc CSKH loại CONFIRM_CALL (status = WAITING) để Lễ tân gọi điện xác nhận thủ công (5.3.5 mục 4a).
 */
@Slf4j
@Service
public class TransactionalNotificationService {

    private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("HH:mm 'ngày' dd/MM/yyyy");

    private final NamedParameterJdbcTemplate jdbc;
    private final CareSettings config;
    private final OptOutPolicy optOutPolicy;
    private final AssigneeSelector assigneeSelector;
    private final WorkingTimeCalculator workingTime;
    private final Map<String, NotificationSender> senders;

    public TransactionalNotificationService(
            NamedParameterJdbcTemplate jdbc,
            CareSettings config,
            OptOutPolicy optOutPolicy,
            AssigneeSelector assigneeSelector,
            WorkingTimeCalculator workingTime,
            List<NotificationSender> senderBeans) {
        this.jdbc = jdbc;
        this.config = config;
        this.optOutPolicy = optOutPolicy;
        this.assigneeSelector = assigneeSelector;
        this.workingTime = workingTime;
        this.senders = senderBeans.stream()
                .collect(Collectors.toMap(NotificationSender::channel, Function.identity()));
    }

    /** Gửi mã OTP xác thực SĐT (Màn K5 / K7 — UC-01, FR-01, FR-27). */
    public boolean sendOtp(String phone, Long customerId, String rawOtp, int expireMinutes) {
        String clinic = clinicName();
        String hotline = clinicHotline();
        String text = String.format(
                "[%s] Mã xác thực OTP của quý khách là %s (hiệu lực %d phút). Vui lòng không chia sẻ mã này. Hotline: %s.",
                clinic, rawOtp, expireMinutes, hotline);

        Map<String, String> params = new LinkedHashMap<>();
        params.put("clinic_name", clinic);
        params.put("otp_code", rawOtp);
        params.put("expire_minutes", String.valueOf(expireMinutes));
        params.put("hotline", hotline);

        OutboundMessage message = new OutboundMessage(
                NotificationType.OTP,
                phone,
                text,
                params,
                "otp-" + System.currentTimeMillis()
        );
        return dispatch(message, customerId, null);
    }

    /**
     * Gửi thông báo xác nhận lịch hẹn (Màn L1 duyệt lịch / L2 tạo lịch hộ — UC-06, UC-07, FR-09, FR-27).
     * Nếu cả Zalo ZNS và SMS đều thất bại -> tự động tạo care_task loại CONFIRM_CALL (5.3.5 mục 4a).
     */
    public boolean sendAppointmentConfirmed(
            Appointment appt,
            String appointmentCode,
            List<AppointmentServiceEntity> services) {

        String clinic = clinicName();
        String hotline = clinicHotline();
        String phone = resolveRecipientPhone(appt);
        Long customerId = appt.getPatient().getCustomer().getCustomerId();
        String when = appt.getDateTime().atZoneSameInstant(CareConstants.ZONE).format(TIME_FMT);
        String doctorName = appt.getStaff().getFullName();
        String serviceNames = formatServiceNames(services);
        String preVisitNote = formatPreVisitInstructions(services);

        StringBuilder text = new StringBuilder()
                .append('[').append(clinic).append("] Lịch hẹn ").append(appointmentCode)
                .append(" của ").append(appt.getPatient().getFullName())
                .append(" đã được xác nhận vào ").append(when)
                .append(" với ").append(doctorName)
                .append(" (Dịch vụ: ").append(serviceNames).append(").");
        if (!preVisitNote.isBlank()) {
            text.append(" Lưu ý: ").append(preVisitNote);
        }
        text.append(" Vui lòng đến trước 10 phút. Hotline: ").append(hotline).append('.');

        Map<String, String> params = new LinkedHashMap<>();
        params.put("clinic_name", clinic);
        params.put("appointment_code", appointmentCode);
        params.put("patient_name", appt.getPatient().getFullName());
        params.put("appointment_time", when);
        params.put("doctor_name", doctorName);
        params.put("service_names", serviceNames);
        params.put("note", preVisitNote.isBlank() ? "Vui lòng đến trước 10 phút" : preVisitNote);
        params.put("hotline", hotline);

        OutboundMessage message = new OutboundMessage(
                NotificationType.APPOINTMENT_CONFIRMED,
                phone,
                text.toString(),
                params,
                "appt-confirm-" + appt.getAppointmentId()
        );

        boolean delivered = dispatch(message, customerId, appt.getAppointmentId());
        if (!delivered) {
            createFallbackConfirmCallTask(appt);
        }
        return delivered;
    }

    /** Gửi thông báo đổi lịch hẹn (Màn K7 / L3 — UC-08, FR-10, FR-27). */
    public boolean sendAppointmentRescheduled(
            Appointment appt,
            String appointmentCode,
            OffsetDateTime oldDateTime) {

        String clinic = clinicName();
        String hotline = clinicHotline();
        String phone = resolveRecipientPhone(appt);
        Long customerId = appt.getPatient().getCustomer().getCustomerId();
        String oldWhen = oldDateTime.atZoneSameInstant(CareConstants.ZONE).format(TIME_FMT);
        String newWhen = appt.getDateTime().atZoneSameInstant(CareConstants.ZONE).format(TIME_FMT);
        String doctorName = appt.getStaff().getFullName();

        String text = String.format(
                "[%s] Lịch hẹn %s của %s đã được đổi từ %s sang %s với %s. Cần hỗ trợ vui lòng gọi %s.",
                clinic, appointmentCode, appt.getPatient().getFullName(), oldWhen, newWhen, doctorName, hotline);

        Map<String, String> params = new LinkedHashMap<>();
        params.put("clinic_name", clinic);
        params.put("appointment_code", appointmentCode);
        params.put("patient_name", appt.getPatient().getFullName());
        params.put("old_time", oldWhen);
        params.put("appointment_time", newWhen);
        params.put("doctor_name", doctorName);
        params.put("hotline", hotline);

        OutboundMessage message = new OutboundMessage(
                NotificationType.APPOINTMENT_RESCHEDULED,
                phone,
                text,
                params,
                "appt-resched-" + appt.getAppointmentId() + "-" + System.currentTimeMillis()
        );
        return dispatch(message, customerId, appt.getAppointmentId());
    }

    /** Gửi thông báo hủy lịch hẹn (Khách hủy / Lễ tân hủy / Hệ thống tự hủy quá hạn giữ chỗ — UC-08, 5.3.6 a.1). */
    public boolean sendAppointmentCancelled(
            Appointment appt,
            String appointmentCode,
            String cancelReason) {

        String clinic = clinicName();
        String hotline = clinicHotline();
        String phone = resolveRecipientPhone(appt);
        Long customerId = appt.getPatient().getCustomer().getCustomerId();
        String when = appt.getDateTime().atZoneSameInstant(CareConstants.ZONE).format(TIME_FMT);
        String reason = (cancelReason == null || cancelReason.isBlank()) ? "Theo yêu cầu" : cancelReason.trim();

        String text = String.format(
                "[%s] Lịch hẹn %s (%s) của %s đã được hủy. Lý do: %s. Để đặt lại lịch, vui lòng liên hệ %s.",
                clinic, appointmentCode, when, appt.getPatient().getFullName(), reason, hotline);

        Map<String, String> params = new LinkedHashMap<>();
        params.put("clinic_name", clinic);
        params.put("appointment_code", appointmentCode);
        params.put("patient_name", appt.getPatient().getFullName());
        params.put("appointment_time", when);
        params.put("cancel_reason", reason);
        params.put("hotline", hotline);

        OutboundMessage message = new OutboundMessage(
                NotificationType.APPOINTMENT_CANCELLED,
                phone,
                text,
                params,
                "appt-cancel-" + appt.getAppointmentId()
        );
        return dispatch(message, customerId, appt.getAppointmentId());
    }

    /**
     * Điều phối gửi tin ưu tiên Zalo ZNS -> dự phòng SMS và ghi nhật ký append-only vào notification_log.
     */
    private boolean dispatch(OutboundMessage message, Long customerId, Long appointmentId) {
        NotificationType type = message.type();
        boolean zaloAllowed = customerId == null || !optOutPolicy.isBlocked(customerId, type, CareConstants.CH_ZALO);
        boolean smsAllowed = customerId == null || !optOutPolicy.isBlocked(customerId, type, CareConstants.CH_SMS);

        NotificationSender zaloSender = senders.get(CareConstants.CH_ZALO);
        boolean zaloReady = zaloSender != null && (!(zaloSender instanceof ZaloZnsSender z) || z.isConfigured());
        if (zaloAllowed && zaloReady) {
            SendResult zaloRes = invokeSender(CareConstants.CH_ZALO, message);
            logAttempt(customerId, appointmentId, message, CareConstants.CH_ZALO, zaloRes);
            if (zaloRes.isSuccess()) {
                return true;
            }
        }

        if (smsAllowed) {
            SendResult smsRes = invokeSender(CareConstants.CH_SMS, message);
            logAttempt(customerId, appointmentId, message, CareConstants.CH_SMS, smsRes);
            if (smsRes.isSuccess()) {
                return true;
            }
        }

        return false;
    }

    private SendResult invokeSender(String channel, OutboundMessage message) {
        NotificationSender sender = senders.get(channel);
        if (sender == null) {
            return SendResult.rejected("SENDER_NOT_AVAILABLE", "Không có nhà cung cấp cho kênh " + channel);
        }
        try {
            return sender.send(message);
        } catch (Exception ex) {
            log.warn("Lỗi ngoại lệ khi gửi thông báo qua kênh {}: {}", channel, ex.getMessage());
            return SendResult.unknown("SENDER_EXCEPTION", ex.getClass().getSimpleName());
        }
    }

    private void logAttempt(
            Long customerId,
            Long appointmentId,
            OutboundMessage message,
            String channel,
            SendResult r) {
        try {
            boolean ok = r.isSuccess();
            String error = ok ? null : trunc(r.errorCode() == null ? "UNKNOWN_ERROR" : r.errorCode(), 50);
            jdbc.update("""
                INSERT INTO notification_log (
                    customer_id, appointment_id, care_task_id, notif_type, channel,
                    recipient_phone, content, status, error_code, provider_msg_id, sent_at
                ) VALUES (
                    :customerId, :appointmentId, NULL, :type, :channel,
                    :phone, :content, :status, :error, :providerId, :sentAt
                )
                """, new MapSqlParameterSource()
                    .addValue("customerId", customerId)
                    .addValue("appointmentId", appointmentId)
                    .addValue("type", message.type().name())
                    .addValue("channel", channel)
                    .addValue("phone", message.phone())
                    .addValue("content", message.text())
                    .addValue("status", ok ? "SUCCESS" : "FAILED")
                    .addValue("error", error)
                    .addValue("providerId", r.providerMsgId() == null ? null : trunc(r.providerMsgId(), 100))
                    .addValue("sentAt", ok ? OffsetDateTime.now(CareConstants.ZONE) : null));
        } catch (Exception ex) {
            log.error("Không thể ghi notification_log cho SĐT {}: {}", message.phone(), ex.getMessage());
        }
    }

    private void createFallbackConfirmCallTask(Appointment appt) {
        try {
            OffsetDateTime now = OffsetDateTime.now(CareConstants.ZONE);
            int slaHours = config.getInt("care_sla_hours", 48);
            OffsetDateTime slaDeadline = workingTime.addWorkingHours(now, slaHours);
            long assigneeId = assigneeSelector.nextForTask();

            jdbc.update("""
                INSERT INTO care_task (
                    appointment_id, patient_id, task_type, source, care_scenario_id,
                    assignee_id, created_at, scheduled_at, visible_from, sla_deadline,
                    status, is_overdue
                ) VALUES (
                    :apptId, :patientId, :taskType, :source, NULL,
                    :assigneeId, :now, :now, :now, :sla,
                    :status, FALSE
                )
                ON CONFLICT (appointment_id, task_type) WHERE source = 'SYSTEM' AND appointment_id IS NOT NULL
                DO NOTHING
                """, new MapSqlParameterSource()
                    .addValue("apptId", appt.getAppointmentId())
                    .addValue("patientId", appt.getPatient().getPatientId())
                    .addValue("taskType", CareConstants.TYPE_CONFIRM_CALL)
                    .addValue("source", CareConstants.SOURCE_SYSTEM)
                    .addValue("assigneeId", assigneeId)
                    .addValue("now", now)
                    .addValue("sla", slaDeadline)
                    .addValue("status", CareConstants.TASK_WAITING));

            log.warn("[NotificationFallback] Gửi tin xác nhận lịch #{} thất bại cả 2 kênh -> đã tạo việc CONFIRM_CALL cho lễ tân #{}.",
                    appt.getAppointmentId(), assigneeId);
        } catch (Exception ex) {
            log.error("Không thể tạo việc CONFIRM_CALL dự phòng cho lịch #{}: {}", appt.getAppointmentId(), ex.getMessage());
        }
    }

    private String resolveRecipientPhone(Appointment appt) {
        if (appt.getBookedByPhone() != null && !appt.getBookedByPhone().isBlank()) {
            return appt.getBookedByPhone().trim();
        }
        return appt.getPatient().getCustomer().getPhone();
    }

    private String formatServiceNames(List<AppointmentServiceEntity> services) {
        if (services == null || services.isEmpty()) {
            return "Khám nha khoa";
        }
        String joined = services.stream()
                .map(s -> s.getService() != null ? s.getService().getName() : "Dịch vụ tạm")
                .filter(Objects::nonNull)
                .collect(Collectors.joining(", "));
        return joined.isBlank() ? "Khám nha khoa" : joined;
    }

    private String formatPreVisitInstructions(List<AppointmentServiceEntity> services) {
        if (services == null || services.isEmpty()) {
            return "";
        }
        return services.stream()
                .map(AppointmentServiceEntity::getService)
                .filter(Objects::nonNull)
                .map(s -> {
                    try {
                        return jdbc.getJdbcOperations().queryForObject(
                                "SELECT pre_visit_instruction FROM service WHERE service_id = ?",
                                String.class,
                                s.getServiceId());
                    } catch (Exception e) {
                        return null;
                    }
                })
                .filter(note -> note != null && !note.isBlank())
                .distinct()
                .collect(Collectors.joining(" "));
    }

    private String clinicName() {
        return config.getString("clinic_name", "Phòng khám nha khoa CHIA");
    }

    private String clinicHotline() {
        return config.getString("clinic_hotline", "1900 1234");
    }

    private static String trunc(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }
}

