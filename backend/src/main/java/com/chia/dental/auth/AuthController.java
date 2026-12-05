package com.chia.dental.auth;

import com.chia.dental.auth.AuthDtos.*;
import com.chia.dental.common.response.ApiResponse;
import com.chia.dental.security.UserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
@Tag(name = "1. Authentication & OTP", description = "Xác thực nhân sự (JWT + RBAC), tài khoản cá nhân (FR-02) và xác thực OTP khách hàng")
public class AuthController {

    private final AuthService authService;

    @PostMapping("/customer/check-phone")
    @Operation(summary = "Kiểm tra SĐT và trạng thái Blacklist trước khi đặt lịch (không tiết lộ hồ sơ bệnh nhân trước OTP)")
    public ApiResponse<CheckPhoneResponse> checkPhone(@Valid @RequestBody CheckPhoneRequest req) {
        return ApiResponse.ok(authService.checkPhone(req.getPhone()));
    }

    @PostMapping("/otp/request")
    @Operation(summary = "Yêu cầu gửi mã OTP 6 chữ số (hiệu lực 5 phút, chờ gửi lại 60 giây, có Rate Limiting)")
    public ApiResponse<OtpRequestResponse> requestOtp(@Valid @RequestBody OtpRequestDto req) {
        return ApiResponse.ok("Đã gửi mã OTP xác thực", authService.requestOtp(req));
    }

    @PostMapping("/otp/verify")
    @Operation(summary = "Xác thực mã OTP (tối đa 5 lần thử, sai quá 5 lần khóa 30 phút), ghi nhận consent và cấp Customer JWT")
    public ApiResponse<AuthTokenResponse> verifyOtp(@Valid @RequestBody OtpVerifyDto req) {
        return ApiResponse.ok("Xác thực OTP thành công", authService.verifyOtp(req));
    }

    @PostMapping("/staff/login")
    @Operation(summary = "Đăng nhập nội bộ (Lễ tân, Bác sĩ, Quản lý) bằng BCrypt, trả Staff JWT kèm danh sách quyền RBAC")
    public ApiResponse<AuthTokenResponse> staffLogin(@Valid @RequestBody StaffLoginRequest req) {
        return ApiResponse.ok("Đăng nhập thành công", authService.staffLogin(req));
    }

    @PostMapping("/staff/logout")
    @PreAuthorize("hasAnyRole('RECEPTIONIST','MANAGER','DOCTOR')")
    @Operation(summary = "Đăng xuất nhân sự và ghi nhận nhật ký hệ thống")
    public ApiResponse<Void> staffLogout(@AuthenticationPrincipal UserPrincipal principal) {
        authService.staffLogout(principal);
        return ApiResponse.ok("Đăng xuất thành công", null);
    }

    @GetMapping("/me")
    @Operation(summary = "Lấy thông tin phiên đăng nhập và danh sách quyền RBAC hiện tại từ JWT")
    public ApiResponse<UserPrincipal> me(@AuthenticationPrincipal UserPrincipal principal) {
        return ApiResponse.ok(authService.getCurrentUser(principal));
    }

    @PutMapping("/staff/profile")
    @PreAuthorize("hasAnyRole('RECEPTIONIST','MANAGER','DOCTOR')")
    @Operation(summary = "Nhân sự cập nhật thông tin tài khoản cá nhân (họ tên, email, SĐT — FR-02)")
    public ApiResponse<StaffProfileResponse> updateProfile(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody UpdateStaffProfileRequest req) {
        return ApiResponse.ok("Đã cập nhật thông tin cá nhân", authService.updateOwnStaffProfile(principal, req));
    }

    @PostMapping("/staff/change-password")
    @PreAuthorize("hasAnyRole('RECEPTIONIST','MANAGER','DOCTOR')")
    @Operation(summary = "Nhân sự đổi mật khẩu cá nhân (bắt buộc nhập mật khẩu hiện tại, mật khẩu mới >= 8 ký tự — FR-02)")
    public ApiResponse<Void> changePassword(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody ChangePasswordRequest req) {
        authService.changeOwnStaffPassword(principal, req);
        return ApiResponse.ok("Đổi mật khẩu thành công", null);
    }
}
