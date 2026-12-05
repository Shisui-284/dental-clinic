package com.chia.dental.admin;

import com.chia.dental.admin.AdminDtos.*;
import com.chia.dental.common.response.ApiResponse;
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
@RequestMapping("/api/v1/manager")
@RequiredArgsConstructor
@PreAuthorize("hasRole('MANAGER')")
@Tag(name = "16. Quản trị Dịch vụ, Cấu hình, Ngày lễ & Ghế nha (Q4)",
        description = "Chỉ Quản lý: quản lý danh mục dịch vụ (FR-34), tham số cấu hình phòng khám (FR-35), ngày nghỉ lễ và trạng thái ghế nha — tự động ghi Audit Log")
public class AdminConfigController {

    private final AdminConfigService adminConfigService;

    // ==================== Services ====================

    @GetMapping("/services")
    @Operation(summary = "Danh sách toàn bộ dịch vụ nha khoa (gồm cả đang bật và ngừng hoạt động)")
    public ApiResponse<List<ServiceAdminView>> listServices() {
        return ApiResponse.ok(adminConfigService.listServices());
    }

    @PostMapping("/services")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Tạo mới dịch vụ nha khoa (kiểm tra thời lượng > 0, tên không trùng)")
    public ApiResponse<ServiceAdminView> createService(@Valid @RequestBody UpsertServiceRequest req) {
        return ApiResponse.ok("Đã tạo dịch vụ mới thành công", adminConfigService.createService(req));
    }

    @PutMapping("/services/{id}")
    @Operation(summary = "Cập nhật dịch vụ nha khoa")
    public ApiResponse<ServiceAdminView> updateService(
            @PathVariable Long id,
            @Valid @RequestBody UpsertServiceRequest req) {
        return ApiResponse.ok("Đã cập nhật dịch vụ", adminConfigService.updateService(id, req));
    }

    @PatchMapping("/services/{id}/status")
    @Operation(summary = "Bật/tắt trạng thái hoạt động của dịch vụ (không xóa vật lý)")
    public ApiResponse<ServiceAdminView> toggleService(
            @PathVariable Long id,
            @Valid @RequestBody ToggleActiveRequest req) {
        return ApiResponse.ok("Đã cập nhật trạng thái dịch vụ", adminConfigService.toggleServiceActive(id, req));
    }

    // ==================== Clinic Configs ====================

    @GetMapping("/configs")
    @Operation(summary = "Lấy danh sách cấu hình vận hành phòng khám (tự động loại bỏ mọi khóa bí mật)")
    public ApiResponse<List<ClinicConfigView>> listConfigs() {
        return ApiResponse.ok(adminConfigService.listConfigs());
    }

    @PutMapping("/configs")
    @Operation(summary = "Cập nhật hàng loạt tham số cấu hình phòng khám (validate giờ mở < giờ đóng, không lưu secret key)")
    public ApiResponse<List<ClinicConfigView>> updateConfigs(
            @AuthenticationPrincipal UserPrincipal actor,
            @Valid @RequestBody BatchUpdateClinicConfigRequest req) {
        return ApiResponse.ok("Đã cập nhật cấu hình phòng khám", adminConfigService.updateConfigs(actor, req));
    }

    // ==================== Clinic Holidays ====================

    @GetMapping("/holidays")
    @Operation(summary = "Danh sách ngày nghỉ lễ của phòng khám")
    public ApiResponse<List<HolidayView>> listHolidays() {
        return ApiResponse.ok(adminConfigService.listHolidays());
    }

    @PostMapping("/holidays")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Thêm ngày nghỉ lễ mới")
    public ApiResponse<HolidayView> createHoliday(@Valid @RequestBody UpsertHolidayRequest req) {
        return ApiResponse.ok("Đã thêm ngày nghỉ lễ", adminConfigService.createHoliday(req));
    }

    @PutMapping("/holidays/{id}")
    @Operation(summary = "Cập nhật ngày nghỉ lễ")
    public ApiResponse<HolidayView> updateHoliday(
            @PathVariable Long id,
            @Valid @RequestBody UpsertHolidayRequest req) {
        return ApiResponse.ok("Đã cập nhật ngày nghỉ lễ", adminConfigService.updateHoliday(id, req));
    }

    @DeleteMapping("/holidays/{id}")
    @Operation(summary = "Xóa ngày nghỉ lễ cấu hình nhầm (chỉ áp dụng bảng cấu hình lịch nghỉ lễ, ghi Audit Log)")
    public ApiResponse<Void> deleteHoliday(@PathVariable Long id) {
        adminConfigService.deleteHoliday(id);
        return ApiResponse.ok("Đã xóa ngày nghỉ lễ", null);
    }

    // ==================== Dental Chairs ====================

    @GetMapping("/chairs")
    @Operation(summary = "Danh sách toàn bộ ghế nha (ACTIVE & MAINTENANCE)")
    public ApiResponse<List<ChairAdminView>> listChairs() {
        return ApiResponse.ok(adminConfigService.listChairs());
    }

    @PostMapping("/chairs")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Thêm ghế nha mới")
    public ApiResponse<ChairAdminView> createChair(@Valid @RequestBody UpsertChairRequest req) {
        return ApiResponse.ok("Đã thêm ghế nha mới", adminConfigService.createChair(req));
    }

    @PutMapping("/chairs/{id}")
    @Operation(summary = "Cập nhật tên/trạng thái ghế nha (ACTIVE/MAINTENANCE)")
    public ApiResponse<ChairAdminView> updateChair(
            @PathVariable Long id,
            @Valid @RequestBody UpsertChairRequest req) {
        return ApiResponse.ok("Đã cập nhật ghế nha", adminConfigService.updateChair(id, req));
    }
}

