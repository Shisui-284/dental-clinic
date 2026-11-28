package com.chia.dental.treatment;

import com.chia.dental.common.response.ApiResponse;
import com.chia.dental.security.UserPrincipal;
import com.chia.dental.treatment.TreatmentCompletionService.CompleteRequest;
import com.chia.dental.treatment.TreatmentCompletionService.CompleteTreatmentResponse;
import com.chia.dental.treatment.TreatmentCompletionService.ExamContextView;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/doctor/appointments")
@RequiredArgsConstructor
@Tag(name = "13. Doctor - Màn hình khám B2 & Hoàn tất điều trị (UC-13, UC-14, UC-17)",
        description = "Bác sĩ xem cảnh báo đỏ tiền sử y tế, cập nhật kết quả khám, dịch vụ thực tế, tiến trình X/Y, ngày tái khám và kích hoạt CSKH")
public class DoctorTreatmentController {

    private final TreatmentCompletionService service;

    @GetMapping("/{appointmentId}/exam-context")
    @PreAuthorize("hasAnyRole('DOCTOR','MANAGER')")
    @Operation(summary = "Lấy thông tin ca khám cho màn B2: bệnh nhân, cảnh báo đỏ tiền sử y tế (giải mã AES-256), dịch vụ đã đặt và tiến trình đang mở")
    public ApiResponse<ExamContextView> getExamContext(
            @PathVariable long appointmentId,
            @AuthenticationPrincipal UserPrincipal actor) {
        return ApiResponse.ok(service.getExamContext(appointmentId, actor));
    }

    @PatchMapping("/{appointmentId}/complete")
    @PreAuthorize("hasRole('DOCTOR')")
    @Operation(summary = "Hoàn tất lịch Đã đến (PATCH tương thích ngược): ghi kết quả điều trị, tiến trình X/Y, ngày tái khám → sinh việc CSKH")
    public ApiResponse<CompleteTreatmentResponse> complete(
            @PathVariable long appointmentId,
            @AuthenticationPrincipal UserPrincipal actor,
            @RequestBody CompleteRequest req) {
        return ApiResponse.ok("Đã lưu hồ sơ điều trị và hoàn tất buổi khám", service.complete(appointmentId, actor, req));
    }

    @PostMapping("/{appointmentId}/complete-treatment")
    @PreAuthorize("hasRole('DOCTOR')")
    @Operation(summary = "Hoàn tất khám theo hợp đồng 5.3.5 mục 5 (POST /complete-treatment): bắt buộc tích đọc cảnh báo đỏ nếu có medical_history")
    public ApiResponse<CompleteTreatmentResponse> completeTreatment(
            @PathVariable long appointmentId,
            @AuthenticationPrincipal UserPrincipal actor,
            @RequestBody CompleteRequest req) {
        return ApiResponse.ok("Đã lưu hồ sơ điều trị và hoàn tất buổi khám", service.complete(appointmentId, actor, req));
    }
}
