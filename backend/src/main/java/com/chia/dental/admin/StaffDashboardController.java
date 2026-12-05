package com.chia.dental.admin;

import com.chia.dental.admin.AdminDtos.DashboardSummaryView;
import com.chia.dental.common.response.ApiResponse;
import com.chia.dental.security.UserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/staff/dashboard")
@RequiredArgsConstructor
@Tag(name = "17. Dashboard theo vai trò (N2)",
        description = "Chỉ số KPI nhanh theo vai trò (Lễ tân, Bác sĩ, Quản lý) và số cảnh báo đỏ/SLA cho chuông Topbar — không lộ dữ liệu y tế nhạy cảm")
public class StaffDashboardController {

    private final StaffDashboardService dashboardService;

    @GetMapping("/summary")
    @PreAuthorize("hasAnyRole('RECEPTIONIST','DOCTOR','MANAGER')")
    @Operation(summary = "Lấy các chỉ số KPI nhanh trên Dashboard N2 và chuông thông báo theo đúng vai trò")
    public ApiResponse<DashboardSummaryView> summary(@AuthenticationPrincipal UserPrincipal actor) {
        return ApiResponse.ok(dashboardService.getSummary(actor));
    }
}

