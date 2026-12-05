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
@Tag(name = "15. Quản trị Tài khoản & Phân quyền RBAC (Q3)",
        description = "Chỉ Quản lý: tạo, cập nhật, khóa/mở khóa tài khoản nhân sự (không xóa vật lý, chặn tự khóa & khóa Quản lý cuối) và cập nhật ma trận quyền JSONB")
public class AdminStaffController {

    private final AdminStaffService adminStaffService;

    @GetMapping("/staff-accounts")
    @Operation(summary = "Danh sách tài khoản nhân sự (lọc theo vai trò, trạng thái, từ khóa; không trả mật khẩu)")
    public ApiResponse<List<StaffAccountView>> listStaffAccounts(
            @RequestParam(required = false) String role,
            @RequestParam(required = false) Boolean status,
            @RequestParam(required = false) String q) {
        return ApiResponse.ok(adminStaffService.listStaffAccounts(role, status, q));
    }

    @GetMapping("/staff-accounts/{id}")
    @Operation(summary = "Chi tiết một tài khoản nhân sự")
    public ApiResponse<StaffAccountView> getStaffAccount(@PathVariable Long id) {
        return ApiResponse.ok(adminStaffService.getStaffAccount(id));
    }

    @PostMapping("/staff-accounts")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Tạo tài khoản nhân sự mới (băm mật khẩu BCrypt, tự động ghi Audit Log)")
    public ApiResponse<StaffAccountView> createStaffAccount(@Valid @RequestBody CreateStaffRequest req) {
        return ApiResponse.ok("Đã tạo tài khoản nhân sự thành công", adminStaffService.createStaffAccount(req));
    }

    @PutMapping("/staff-accounts/{id}")
    @Operation(summary = "Cập nhật thông tin, vai trò hoặc đặt lại mật khẩu tài khoản nhân sự")
    public ApiResponse<StaffAccountView> updateStaffAccount(
            @PathVariable Long id,
            @AuthenticationPrincipal UserPrincipal actor,
            @Valid @RequestBody UpdateStaffRequest req) {
        return ApiResponse.ok("Đã cập nhật tài khoản nhân sự", adminStaffService.updateStaffAccount(id, actor, req));
    }

    @PatchMapping("/staff-accounts/{id}/status")
    @Operation(summary = "Khóa hoặc mở khóa tài khoản nhân sự (chặn tự khóa bản thân và khóa Quản lý cuối cùng)")
    public ApiResponse<StaffAccountView> updateStaffStatus(
            @PathVariable Long id,
            @AuthenticationPrincipal UserPrincipal actor,
            @Valid @RequestBody UpdateStaffStatusRequest req) {
        String msg = Boolean.TRUE.equals(req.getStatus()) ? "Đã mở khóa tài khoản nhân sự" : "Đã khóa tài khoản nhân sự";
        return ApiResponse.ok(msg, adminStaffService.updateStaffStatus(id, actor, req));
    }

    @GetMapping("/roles")
    @Operation(summary = "Xem ma trận phân quyền RBAC theo 3 vai trò nhân sự và danh mục mã quyền hỗ trợ")
    public ApiResponse<RoleMatrixResponse> getRoleMatrix() {
        return ApiResponse.ok(adminStaffService.getRoleMatrix());
    }

    @PutMapping("/roles/{roleName}/permissions")
    @Operation(summary = "Cập nhật ma trận quyền JSONB cho một vai trò (VD: bật/tắt leave.approve cho RECEPTIONIST)")
    public ApiResponse<RolePermissionView> updateRolePermissions(
            @PathVariable String roleName,
            @Valid @RequestBody UpdateRolePermissionsRequest req) {
        return ApiResponse.ok("Đã cập nhật ma trận phân quyền cho vai trò " + roleName.toUpperCase(),
                adminStaffService.updateRolePermissions(roleName, req));
    }
}

