package com.chia.dental.care.web;

import com.chia.dental.care.CareDtos.*;
import com.chia.dental.care.CareQueryRepository;
import com.chia.dental.care.complaint.ComplaintService;
import com.chia.dental.care.feedback.FeedbackService;
import com.chia.dental.common.response.ApiResponse;
import com.chia.dental.security.UserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;

@RestController
@RequestMapping("/api/v1/manager")
@RequiredArgsConstructor
@Tag(name = "11. CSKH & Báo cáo Quản lý (Q5)",
        description = "Chỉ Quản lý: ẩn/hiện phản hồi và khiếu nại (bắt buộc lý do, không xóa vật lý, ghi audit), báo cáo tổng hợp & xuất CSV, nhật ký kiểm toán")
public class ManagerCareController {

    private final FeedbackService feedbackService;
    private final ComplaintService complaintService;
    private final CareQueryRepository queries;

    @GetMapping({"/care/reports/summary", "/reports/overview"})
    @PreAuthorize("hasRole('MANAGER')")
    @Operation(summary = "Báo cáo tổng hợp Đặt lịch & CSKH: lịch hẹn theo trạng thái, No-show, việc theo trạng thái/loại, quá hạn SLA, tỷ lệ gửi tin, đánh giá, khiếu nại")
    public ApiResponse<CareReportSummary> report(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime to) {
        return ApiResponse.ok(queries.report(from, to));
    }

    @GetMapping(value = {"/care/reports/export.csv", "/reports/overview/export.csv"}, produces = "text/csv; charset=UTF-8")
    @PreAuthorize("hasRole('MANAGER')")
    @Operation(summary = "Xuất báo cáo tổng hợp Đặt lịch & CSKH ra tệp CSV UTF-8 BOM (FR-36, FR-37)")
    public ResponseEntity<byte[]> exportReportCsv(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime to) {
        String csv = queries.exportReportCsv(from, to);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(new MediaType("text", "csv", StandardCharsets.UTF_8));
        headers.setContentDisposition(ContentDisposition.attachment().filename("care-report.csv").build());
        return ResponseEntity.ok()
                .headers(headers)
                .body(csv.getBytes(StandardCharsets.UTF_8));
    }

    @GetMapping({"/care/audit-logs", "/audit-logs"})
    @PreAuthorize("hasRole('MANAGER')")
    @Operation(summary = "Tra cứu nhật ký kiểm toán bất biến audit_log theo người thực hiện, hành động, đối tượng và khoảng thời gian (NFR-04)")
    public ApiResponse<PageResult<AuditLogView>> auditLogs(
            @RequestParam(required = false) String actorType,
            @RequestParam(required = false) String actionType,
            @RequestParam(required = false) String targetEntity,
            @RequestParam(required = false) String targetId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(queries.auditLogs(actorType, actionType, targetEntity, targetId, from, to, page, size));
    }

    @PatchMapping("/care/feedback/{feedbackId}/hide")
    @PreAuthorize("hasRole('MANAGER')")
    @Operation(summary = "Ẩn phản hồi (bắt buộc lý do, ghi audit, không xóa)")
    public ApiResponse<Void> hideFeedback(@PathVariable long feedbackId, @AuthenticationPrincipal UserPrincipal actor,
                                          @Valid @RequestBody HideRequest req) {
        feedbackService.hide(feedbackId, actor, req.reason(), true);
        return ApiResponse.ok("Đã ẩn phản hồi", null);
    }

    @PatchMapping("/care/feedback/{feedbackId}/unhide")
    @PreAuthorize("hasRole('MANAGER')")
    @Operation(summary = "Hiển thị lại phản hồi đã ẩn (bắt buộc lý do, ghi audit)")
    public ApiResponse<Void> unhideFeedback(@PathVariable long feedbackId, @AuthenticationPrincipal UserPrincipal actor,
                                            @Valid @RequestBody HideRequest req) {
        feedbackService.hide(feedbackId, actor, req.reason(), false);
        return ApiResponse.ok("Đã hiển thị lại phản hồi", null);
    }

    @PatchMapping("/care/complaints/{id}/hide")
    @PreAuthorize("hasRole('MANAGER')")
    @Operation(summary = "Ẩn khiếu nại (bắt buộc lý do, ghi audit, không xóa)")
    public ApiResponse<Void> hideComplaint(@AuthenticationPrincipal UserPrincipal actor, @PathVariable long id,
                                           @Valid @RequestBody HideRequest req) {
        complaintService.hide(actor, id, req.reason(), true);
        return ApiResponse.ok("Đã ẩn khiếu nại", null);
    }

    @PatchMapping("/care/complaints/{id}/unhide")
    @PreAuthorize("hasRole('MANAGER')")
    @Operation(summary = "Hiển thị lại khiếu nại đã ẩn (bắt buộc lý do, ghi audit)")
    public ApiResponse<Void> unhideComplaint(@AuthenticationPrincipal UserPrincipal actor, @PathVariable long id,
                                             @Valid @RequestBody HideRequest req) {
        complaintService.hide(actor, id, req.reason(), false);
        return ApiResponse.ok("Đã hiển thị lại khiếu nại", null);
    }
}
