package com.chia.dental.admin;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.*;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public class AdminDtos {

    // ==================== Q3: Tài khoản nhân sự & phân quyền RBAC ====================

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class StaffAccountView {
        private Long staffId;
        private String username;
        private String fullName;
        private String email;
        private String phone;
        private String roleName;
        private Boolean status;
        private List<String> permissions;
    }

    @Data
    public static class CreateStaffRequest {
        @NotBlank(message = "Tên đăng nhập không được để trống")
        @Pattern(regexp = "^[a-zA-Z0-9._-]{3,50}$", message = "Tên đăng nhập từ 3–50 ký tự (chữ, số, ., _, -)")
        private String username;

        @NotBlank(message = "Họ tên không được để trống")
        @Size(min = 2, max = 100, message = "Họ tên phải từ 2 đến 100 ký tự")
        private String fullName;

        @NotBlank(message = "Email không được để trống")
        @Email(message = "Email không hợp lệ")
        @Size(max = 254, message = "Email tối đa 254 ký tự")
        private String email;

        @NotBlank(message = "Số điện thoại không được để trống")
        @Pattern(regexp = "^\\+?[0-9]{9,15}$", message = "Số điện thoại không hợp lệ (9-15 chữ số)")
        private String phone;

        @NotBlank(message = "Vai trò không được để trống")
        @Pattern(regexp = "^(MANAGER|RECEPTIONIST|DOCTOR)$", message = "Vai trò phải là MANAGER, RECEPTIONIST hoặc DOCTOR")
        private String roleName;

        @NotBlank(message = "Mật khẩu không được để trống")
        @Size(min = 8, max = 100, message = "Mật khẩu phải có tối thiểu 8 ký tự")
        private String password;
    }

    @Data
    public static class UpdateStaffRequest {
        @NotBlank(message = "Họ tên không được để trống")
        @Size(min = 2, max = 100, message = "Họ tên phải từ 2 đến 100 ký tự")
        private String fullName;

        @NotBlank(message = "Email không được để trống")
        @Email(message = "Email không hợp lệ")
        @Size(max = 254, message = "Email tối đa 254 ký tự")
        private String email;

        @NotBlank(message = "Số điện thoại không được để trống")
        @Pattern(regexp = "^\\+?[0-9]{9,15}$", message = "Số điện thoại không hợp lệ (9-15 chữ số)")
        private String phone;

        @NotBlank(message = "Vai trò không được để trống")
        @Pattern(regexp = "^(MANAGER|RECEPTIONIST|DOCTOR)$", message = "Vai trò phải là MANAGER, RECEPTIONIST hoặc DOCTOR")
        private String roleName;

        @Size(min = 8, max = 100, message = "Mật khẩu đặt lại phải có tối thiểu 8 ký tự")
        private String resetPassword;
    }

    @Data
    public static class UpdateStaffStatusRequest {
        @NotNull(message = "Trạng thái khóa/mở khóa không được để trống")
        private Boolean status;

        @Size(max = 500, message = "Lý do tối đa 500 ký tự")
        private String reason;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RolePermissionView {
        private Short roleId;
        private String roleName;
        private Map<String, Object> permissions;
        private List<String> grantedPermissions;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RoleMatrixResponse {
        private List<RolePermissionView> roles;
        private Map<String, String> permissionCatalog;
    }

    @Data
    public static class UpdateRolePermissionsRequest {
        @NotNull(message = "Danh sách quyền không được để trống")
        private Map<String, Object> permissions;
    }

    // ==================== Q4: Dịch vụ, Cấu hình, Ngày lễ & Ghế nha ====================

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ServiceAdminView {
        private Long serviceId;
        private String name;
        private Short duration;
        private BigDecimal price;
        private Long careScenarioId;
        private Integer followupCycleDays;
        private Boolean isActive;
    }

    @Data
    public static class UpsertServiceRequest {
        @NotBlank(message = "Tên dịch vụ không được để trống")
        @Size(min = 2, max = 150, message = "Tên dịch vụ từ 2 đến 150 ký tự")
        private String name;

        @NotNull(message = "Thời lượng dự kiến không được để trống")
        @Min(value = 5, message = "Thời lượng dịch vụ phải lớn hơn hoặc bằng 5 phút")
        @Max(value = 480, message = "Thời lượng dịch vụ không vượt quá 480 phút")
        private Short duration;

        @DecimalMin(value = "0", message = "Giá tham khảo phải lớn hơn hoặc bằng 0")
        private BigDecimal price;

        private Long careScenarioId;

        @Min(value = 1, message = "Chu kỳ tái khám phải lớn hơn 0 ngày")
        @Max(value = 3650, message = "Chu kỳ tái khám không vượt quá 3650 ngày")
        private Integer followupCycleDays;

        private Boolean isActive = true;
    }

    @Data
    public static class ToggleActiveRequest {
        @NotNull(message = "Trạng thái isActive không được để trống")
        private Boolean isActive;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ClinicConfigView {
        private String configKey;
        private JsonNode configValue;
        private String configGroup;
        private Long updatedBy;
    }

    @Data
    public static class UpdateClinicConfigItem {
        @NotBlank(message = "Mã cấu hình (configKey) không được để trống")
        @Size(max = 100)
        private String configKey;

        @NotNull(message = "Giá trị cấu hình (configValue) không được để trống")
        private JsonNode configValue;

        @Size(max = 50)
        private String configGroup;
    }

    @Data
    public static class BatchUpdateClinicConfigRequest {
        @NotEmpty(message = "Danh sách cấu hình cập nhật không được rỗng")
        private List<@jakarta.validation.Valid UpdateClinicConfigItem> items;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class HolidayView {
        private Long holidayId;
        private LocalDate holidayDate;
        private String name;
    }

    @Data
    public static class UpsertHolidayRequest {
        @NotNull(message = "Ngày nghỉ lễ không được để trống")
        private LocalDate holidayDate;

        @NotBlank(message = "Tên ngày lễ không được để trống")
        @Size(min = 2, max = 150, message = "Tên ngày lễ từ 2 đến 150 ký tự")
        private String name;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ChairAdminView {
        private Long chairId;
        private String chairName;
        private String status;
    }

    @Data
    public static class UpsertChairRequest {
        @NotBlank(message = "Tên ghế nha không được để trống")
        @Size(min = 2, max = 50, message = "Tên ghế nha từ 2 đến 50 ký tự")
        private String chairName;

        @NotBlank(message = "Trạng thái ghế không được để trống")
        @Pattern(regexp = "^(ACTIVE|MAINTENANCE)$", message = "Trạng thái ghế phải là ACTIVE hoặc MAINTENANCE")
        private String status;
    }

    // ==================== N2: Dashboard tổng quan theo vai trò ====================

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class DashboardSummaryView {
        private String role;
        private LocalDate today;
        private long bellAlertCount;

        // Chỉ số Lễ tân & Quản lý
        private long pendingAppointments;
        private long confirmedToday;
        private long checkedInToday;
        private long completedToday;
        private long noShowToday;
        private long leaveConflictCount;
        private long overdueCareTasks;
        private long waitingCareTasks;
        private long openComplaints;
        private long redAlertFeedbacks;
        private long pendingLeaveRequests;
        private long blacklistedCustomers;

        // Chỉ số Bác sĩ (chỉ trong phạm vi ca của chính mình)
        private long myAppointmentsToday;
        private long myCheckedInWaiting;
        private long myCompletedToday;
        private long myMedicalSupportTasks;
        private long myPendingLeaveRequests;
        private long myAlertFeedbacks;
    }
}

