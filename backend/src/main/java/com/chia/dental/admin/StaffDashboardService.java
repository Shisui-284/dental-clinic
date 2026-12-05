package com.chia.dental.admin;

import com.chia.dental.admin.AdminDtos.DashboardSummaryView;
import com.chia.dental.security.UserPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;

/**
 * Tổng hợp KPI nhanh cho màn Dashboard theo vai trò N2 và chuông cảnh báo Topbar (5.3.4 Nhóm 6, FR-36, FR-37).
 * Đảm bảo nguyên tắc quyền hạn tối thiểu: Bác sĩ chỉ nhận chỉ số thuộc ca khám của chính mình,
 * không bao giờ lộ dữ liệu y tế nhạy cảm trên Dashboard.
 */
@Service
@RequiredArgsConstructor
public class StaffDashboardService {

    private static final ZoneId CLINIC_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final NamedParameterJdbcTemplate jdbc;

    @Transactional(readOnly = true)
    public DashboardSummaryView getSummary(UserPrincipal actor) {
        LocalDate today = LocalDate.now(CLINIC_ZONE);
        OffsetDateTime dayStart = today.atStartOfDay(CLINIC_ZONE).toOffsetDateTime();
        OffsetDateTime dayEnd = today.plusDays(1).atStartOfDay(CLINIC_ZONE).toOffsetDateTime();

        String role = actor.getRole();
        MapSqlParameterSource dayParams = new MapSqlParameterSource()
                .addValue("start", dayStart)
                .addValue("end", dayEnd)
                .addValue("staffId", actor.getId());

        if ("DOCTOR".equals(role)) {
            long myApptsToday = queryLong("""
                    SELECT COUNT(*) FROM appointment
                     WHERE staff_id = :staffId
                       AND date_time >= :start AND date_time < :end
                       AND status <> 'CANCELLED'
                    """, dayParams);
            long myCheckedInWaiting = queryLong("""
                    SELECT COUNT(*) FROM appointment
                     WHERE staff_id = :staffId
                       AND status = 'CHECKED_IN'
                    """, dayParams);
            long myCompletedToday = queryLong("""
                    SELECT COUNT(*) FROM appointment
                     WHERE staff_id = :staffId
                       AND date_time >= :start AND date_time < :end
                       AND status = 'COMPLETED'
                    """, dayParams);
            long myMedicalSupportTasks = queryLong("""
                    SELECT COUNT(*) FROM care_task ct
                      JOIN appointment a ON a.appointment_id = ct.appointment_id
                     WHERE a.staff_id = :staffId
                       AND ct.status = 'NEED_SPECIALIST'
                    """, dayParams);
            long myPendingLeaveRequests = queryLong("""
                    SELECT COUNT(*) FROM doctor_leave
                     WHERE staff_id = :staffId AND status = 'PENDING'
                    """, dayParams);
            long myAlertFeedbacks = queryLong("""
                    SELECT COUNT(*) FROM feedback
                     WHERE staff_id = :staffId AND alert_flag = TRUE AND is_hidden = FALSE
                    """, dayParams);

            return DashboardSummaryView.builder()
                    .role(role)
                    .today(today)
                    .bellAlertCount(myMedicalSupportTasks + myCheckedInWaiting)
                    .myAppointmentsToday(myApptsToday)
                    .myCheckedInWaiting(myCheckedInWaiting)
                    .myCompletedToday(myCompletedToday)
                    .myMedicalSupportTasks(myMedicalSupportTasks)
                    .myPendingLeaveRequests(myPendingLeaveRequests)
                    .myAlertFeedbacks(myAlertFeedbacks)
                    .build();
        }

        // RECEPTIONIST & MANAGER
        long pendingAppointments = queryLong("SELECT COUNT(*) FROM appointment WHERE status = 'PENDING'", dayParams);
        long confirmedToday = queryLong("""
                SELECT COUNT(*) FROM appointment
                 WHERE date_time >= :start AND date_time < :end AND status = 'CONFIRMED'
                """, dayParams);
        long checkedInToday = queryLong("""
                SELECT COUNT(*) FROM appointment
                 WHERE date_time >= :start AND date_time < :end AND status = 'CHECKED_IN'
                """, dayParams);
        long completedToday = queryLong("""
                SELECT COUNT(*) FROM appointment
                 WHERE date_time >= :start AND date_time < :end AND status = 'COMPLETED'
                """, dayParams);
        long noShowToday = queryLong("""
                SELECT COUNT(*) FROM appointment
                 WHERE date_time >= :start AND date_time < :end AND status = 'NO_SHOW'
                """, dayParams);
        long leaveConflictCount = queryLong("SELECT COUNT(*) FROM v_appointment_leave_conflict", dayParams);
        long overdueCareTasks = queryLong("""
                SELECT COUNT(*) FROM care_task
                 WHERE status <> 'CLOSED' AND is_overdue = TRUE
                """, dayParams);
        long waitingCareTasks = queryLong("""
                SELECT COUNT(*) FROM care_task
                 WHERE status = 'WAITING' AND scheduled_at <= now()
                """, dayParams);
        long openComplaints = queryLong("""
                SELECT COUNT(*) FROM complaint
                 WHERE status <> 'CLOSED' AND is_hidden = FALSE
                """, dayParams);
        long redAlertFeedbacks = queryLong("""
                SELECT COUNT(*) FROM feedback
                 WHERE alert_flag = TRUE AND is_hidden = FALSE
                """, dayParams);

        long pendingLeaveRequests = "MANAGER".equals(role)
                ? queryLong("SELECT COUNT(*) FROM doctor_leave WHERE status = 'PENDING'", dayParams)
                : 0L;
        long blacklistedCustomers = "MANAGER".equals(role)
                ? queryLong("SELECT COUNT(*) FROM customer WHERE is_blacklisted = TRUE", dayParams)
                : 0L;

        long bellAlerts = overdueCareTasks + leaveConflictCount + openComplaints + pendingLeaveRequests;

        return DashboardSummaryView.builder()
                .role(role)
                .today(today)
                .bellAlertCount(bellAlerts)
                .pendingAppointments(pendingAppointments)
                .confirmedToday(confirmedToday)
                .checkedInToday(checkedInToday)
                .completedToday(completedToday)
                .noShowToday(noShowToday)
                .leaveConflictCount(leaveConflictCount)
                .overdueCareTasks(overdueCareTasks)
                .waitingCareTasks(waitingCareTasks)
                .openComplaints(openComplaints)
                .redAlertFeedbacks(redAlertFeedbacks)
                .pendingLeaveRequests(pendingLeaveRequests)
                .blacklistedCustomers(blacklistedCustomers)
                .build();
    }

    private long queryLong(String sql, MapSqlParameterSource params) {
        Long val = jdbc.queryForObject(sql, params, Long.class);
        return val == null ? 0L : val;
    }
}

