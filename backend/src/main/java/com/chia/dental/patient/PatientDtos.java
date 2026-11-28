package com.chia.dental.patient;

import com.chia.dental.care.CareDtos.CareTaskView;
import com.chia.dental.care.CareDtos.FeedbackView;
import com.chia.dental.care.CareDtos.OptOutView;
import jakarta.validation.constraints.*;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

public final class PatientDtos {
    private PatientDtos() {}

    public record PatientListItem(
            Long patientId,
            String patientCode,
            Long customerId,
            String phone,
            String fullName,
            Short birthYear,
            LocalDate dob,
            String gender,
            String address,
            boolean hasMedicalAlert,
            boolean blacklisted) {}

    public record TreatmentRecordView(
            Long recordId,
            Long appointmentId,
            String appointmentCode,
            OffsetDateTime appointmentTime,
            Long doctorId,
            String doctorName,
            String services,
            String clinicalNote,
            String treatmentResult,
            LocalDate nextAppointmentDate,
            OffsetDateTime createdAt,
            boolean hasFeedback,
            String feedbackToken) {}

    public record TreatmentProgressView(
            Long progressId,
            Long patientId,
            Long serviceId,
            String serviceName,
            LocalDate startDate,
            LocalDate expectedEnd,
            Short currentSession,
            Short totalSessions,
            String progressDisplay,
            String status) {}

    public record Patient360View(
            Long patientId,
            String patientCode,
            Long customerId,
            String phone,
            boolean blacklisted,
            String reputationTier,
            String reputationLabel,
            long activeNoShowCount,
            String fullName,
            Short birthYear,
            LocalDate dob,
            String gender,
            String address,
            boolean hasMedicalAlert,
            String medicalHistory,
            Map<String, Long> appointmentCounts,
            List<OptOutView> activeOptOuts,
            List<TreatmentProgressView> treatmentProgresses,
            List<TreatmentRecordView> treatmentRecords,
            List<CareTaskView> recentCareTasks,
            List<FeedbackView> recentFeedbacks) {}

    public record CustomerPatientPortalView(
            Long patientId,
            String patientCode,
            String fullName,
            Short birthYear,
            LocalDate dob,
            String gender,
            String address,
            List<TreatmentProgressView> treatmentProgresses,
            List<TreatmentRecordView> visitHistory) {}

    public record CreatePatientRequest(
            @NotBlank(message = "Số điện thoại khách hàng không được để trống")
            @Pattern(regexp = "^\\+?[0-9]{9,15}$", message = "Số điện thoại không hợp lệ")
            String phone,

            @NotBlank(message = "Họ tên bệnh nhân không được để trống")
            @Size(max = 100)
            String fullName,

            @NotNull(message = "Năm sinh không được để trống")
            @Min(1900) @Max(2100)
            Short birthYear,

            LocalDate dob,

            @Pattern(regexp = "^(MALE|FEMALE|OTHER)$", message = "Giới tính phải là MALE, FEMALE hoặc OTHER")
            String gender,

            @Size(max = 255)
            String address,

            @Size(max = 4000)
            String medicalHistory,

            String relation,
            Boolean isGuardian,
            Boolean consentAccepted) {}

    public record UpdatePatientRequest(
            @NotBlank(message = "Họ tên bệnh nhân không được để trống")
            @Size(max = 100)
            String fullName,

            @NotNull(message = "Năm sinh không được để trống")
            @Min(1900) @Max(2100)
            Short birthYear,

            LocalDate dob,

            @Pattern(regexp = "^(MALE|FEMALE|OTHER)$", message = "Giới tính phải là MALE, FEMALE hoặc OTHER")
            String gender,

            @Size(max = 255)
            String address,

            /** Nếu truyền null -> giữ nguyên; truyền chuỗi rỗng "" -> xóa tiền sử; truyền nội dung -> mã hóa AES-256 lưu mới. */
            @Size(max = 4000)
            String medicalHistory) {}
}

