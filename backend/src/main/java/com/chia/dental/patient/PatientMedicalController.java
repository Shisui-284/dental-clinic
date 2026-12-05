package com.chia.dental.patient;

import com.chia.dental.care.CareDtos.PageResult;
import com.chia.dental.common.response.ApiResponse;
import com.chia.dental.patient.PatientDtos.*;
import com.chia.dental.security.UserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@Tag(name = "14. Hồ sơ Bệnh nhân, Tiền sử y tế AES-256 & Tiến trình (L4, B2, K8)",
        description = "Quản lý hồ sơ bệnh nhân, Customer 360 kèm cảnh báo đỏ tiền sử y tế (AES-256) và tra cứu tiến trình X/Y cho khách hàng")
public class PatientMedicalController {

    private final PatientMedicalService patientService;

    @GetMapping("/staff/patients")
    @PreAuthorize("hasAnyRole('RECEPTIONIST','MANAGER','DOCTOR')")
    @Operation(summary = "Tra cứu danh sách hồ sơ bệnh nhân theo SĐT, mã BN hoặc họ tên (không giải mã medical_history ở danh sách)")
    public ApiResponse<PageResult<PatientListItem>> searchPatients(
            @AuthenticationPrincipal UserPrincipal actor,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(patientService.searchPatients(actor, q, page, size));
    }

    @GetMapping("/staff/patients/{id}/360")
    @PreAuthorize("hasAnyRole('RECEPTIONIST','MANAGER','DOCTOR')")
    @Operation(summary = "Xem chi tiết Customer/Patient 360: giải mã AES-256 medical_history hiển thị cảnh báo đỏ, tiến trình X/Y, lịch sử khám, CSKH")
    public ApiResponse<Patient360View> getPatient360(
            @PathVariable long id,
            @AuthenticationPrincipal UserPrincipal actor) {
        return ApiResponse.ok(patientService.getPatient360(id, actor));
    }

    @PostMapping("/staff/patients")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('RECEPTIONIST','MANAGER')")
    @Operation(summary = "Lễ tân tạo mới hồ sơ bệnh nhân, ghi nhận đồng ý dữ liệu (consent) và mã hóa AES-256 tiền sử y tế")
    public ApiResponse<Patient360View> createPatient(
            @AuthenticationPrincipal UserPrincipal actor,
            @Valid @RequestBody CreatePatientRequest req) {
        return ApiResponse.ok("Đã tạo hồ sơ bệnh nhân thành công", patientService.createPatient(actor, req));
    }

    @PutMapping("/staff/patients/{id}")
    @PreAuthorize("hasAnyRole('RECEPTIONIST','MANAGER','DOCTOR')")
    @Operation(summary = "Cập nhật thông tin hành chính và tiền sử y tế (tự động mã hóa AES-256 xuống cột BYTEA)")
    public ApiResponse<Patient360View> updatePatient(
            @PathVariable long id,
            @AuthenticationPrincipal UserPrincipal actor,
            @Valid @RequestBody UpdatePatientRequest req) {
        return ApiResponse.ok("Đã cập nhật hồ sơ bệnh nhân", patientService.updatePatient(id, actor, req));
    }

    @GetMapping("/customer/patients")
    @PreAuthorize("hasRole('CUSTOMER')")
    @Operation(summary = "Cổng khách hàng (K8): Xem hồ sơ bệnh nhân của mình/người thân, lịch sử khám và tiến trình điều trị Buổi X/Y")
    public ApiResponse<List<CustomerPatientPortalView>> getMyPatients(
            @AuthenticationPrincipal UserPrincipal customerPrincipal) {
        return ApiResponse.ok(patientService.getCustomerPatientsPortal(customerPrincipal));
    }

    @GetMapping("/customer/patients/{id}")
    @PreAuthorize("hasRole('CUSTOMER')")
    @Operation(summary = "Cổng khách hàng (K8): Xem chi tiết 1 hồ sơ bệnh nhân theo ID (kiểm tra ownership từ JWT — trả 403 ACCESS_DENIED_SCOPE nếu truy cập hồ sơ người khác)")
    public ApiResponse<CustomerPatientPortalView> getMyPatientById(
            @PathVariable long id,
            @AuthenticationPrincipal UserPrincipal customerPrincipal) {
        return ApiResponse.ok(patientService.getCustomerPatientPortalById(id, customerPrincipal));
    }
}

