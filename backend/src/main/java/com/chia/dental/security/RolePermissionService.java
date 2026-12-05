package com.chia.dental.security;

import com.chia.dental.entity.RolePermission;
import org.springframework.stereotype.Service;

import java.util.*;

/**
 * Chuẩn hóa và trích xuất danh sách quyền chi tiết (RBAC permissions) từ cột JSONB role_permission.permissions
 * phục vụ JWT claims, Spring Security GrantedAuthority (@PreAuthorize) và màn hình quản trị Q3.
 */
@Service
public class RolePermissionService {

    /** Các quyền quản trị cốt lõi không được phép gỡ khỏi vai trò MANAGER để tránh tự khóa quản trị. */
    public static final Set<String> CORE_MANAGER_PERMISSIONS = Set.of(
            "staff.manage",
            "role.manage"
    );

    /** Danh mục toàn bộ mã quyền chuẩn trong hệ thống kèm mô tả hiển thị cho màn Q3. */
    public static final Map<String, String> PERMISSION_CATALOG = buildCatalog();

    private static Map<String, String> buildCatalog() {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("appointment.manage", "Tạo/đổi/hủy lịch hẹn cho khách hàng (L2, L3)");
        m.put("appointment.confirm", "Duyệt lịch hẹn chờ xác nhận (L1)");
        m.put("appointment.checkin", "Ghi nhận khách đã đến (L3)");
        m.put("appointment.noshow", "Đánh dấu không đến & hoàn tác trong ngày (L3)");
        m.put("appointment.view_all", "Xem toàn bộ lịch hẹn phòng khám");
        m.put("appointment.view_own", "Xem lịch hẹn được phân công cho bản thân");
        m.put("patient.manage", "Tạo/cập nhật hồ sơ bệnh nhân & tiền sử ban đầu (L4)");
        m.put("patient.view_all", "Tra cứu toàn bộ hồ sơ bệnh nhân");
        m.put("patient.view_assigned", "Xem hồ sơ bệnh nhân thuộc ca mình phụ trách (B2)");
        m.put("treatment.complete", "Cập nhật kết quả khám, tiến trình X/Y & hoàn tất ca (B2)");
        m.put("care.manage", "Xử lý công việc CSKH, nhắc tái khám, gọi xác nhận (L5)");
        m.put("care.view_all", "Giám sát toàn bộ công việc CSKH & SLA");
        m.put("care.medical_support", "Phản hồi yêu cầu hỗ trợ chuyên môn CSKH (B2)");
        m.put("optout.manage", "Cập nhật từ chối nhận tin CSKH (L4)");
        m.put("complaint.manage", "Tiếp nhận và cập nhật trạng thái khiếu nại (L6)");
        m.put("feedback.view_own", "Xem phản hồi các ca khám do mình trực tiếp thực hiện");
        m.put("feedback.hide", "Ẩn/hiện phản hồi khách hàng kèm lý do (L6)");
        m.put("complaint.hide", "Ẩn/hiện khiếu nại kèm lý do (L6)");
        m.put("schedule.manage", "Tạo/cập nhật ca làm việc bác sĩ");
        m.put("schedule.view_own", "Xem lịch ca làm việc cá nhân (B1)");
        m.put("leave.request", "Gửi yêu cầu xin nghỉ phép/nghỉ đột xuất (B1)");
        m.put("leave.approve", "Duyệt hoặc từ chối đơn xin nghỉ của bác sĩ (Q1)");
        m.put("blacklist.manage", "Xem danh sách Blacklist và gỡ khóa thủ công (Q2)");
        m.put("staff.manage", "Quản lý tài khoản nhân sự: tạo, sửa, khóa/mở khóa (Q3)");
        m.put("role.manage", "Quản lý ma trận phân quyền RBAC theo vai trò (Q3)");
        m.put("service.manage", "Quản lý danh mục dịch vụ nha khoa (Q4)");
        m.put("config.manage", "Quản lý cấu hình hệ thống phòng khám (Q4)");
        m.put("holiday.manage", "Quản lý ngày nghỉ lễ phòng khám (Q4)");
        m.put("chair.manage", "Quản lý danh mục & trạng thái ghế nha (Q4)");
        m.put("report.view", "Xem báo cáo thống kê KPI & xuất CSV (Q5)");
        m.put("audit.view", "Tra cứu nhật ký thao tác hệ thống audit_log (Q5)");
        return Collections.unmodifiableMap(m);
    }

    /** Bộ quyền mặc định theo đúng Ma trận phân quyền SRS 1.2.4 và mục 5.2. */
    public Map<String, Object> defaultPermissionsFor(String roleName) {
        Map<String, Object> map = new LinkedHashMap<>();
        switch (roleName) {
            case "MANAGER" -> {
                map.put("appointment.view_all", true);
                map.put("patient.view_all", true);
                map.put("care.view_all", true);
                map.put("feedback.hide", true);
                map.put("complaint.hide", true);
                map.put("schedule.manage", true);
                map.put("leave.approve", true);
                map.put("blacklist.manage", true);
                map.put("staff.manage", true);
                map.put("role.manage", true);
                map.put("service.manage", true);
                map.put("config.manage", true);
                map.put("holiday.manage", true);
                map.put("chair.manage", true);
                map.put("report.view", true);
                map.put("audit.view", true);
            }
            case "RECEPTIONIST" -> {
                map.put("appointment.manage", true);
                map.put("appointment.confirm", true);
                map.put("appointment.checkin", true);
                map.put("appointment.noshow", true);
                map.put("appointment.view_all", true);
                map.put("patient.manage", true);
                map.put("patient.view_all", true);
                map.put("care.manage", true);
                map.put("care.view_all", true);
                map.put("optout.manage", true);
                map.put("complaint.manage", true);
                map.put("schedule.manage", true);
                map.put("leave.approve", false); // Mặc định tắt; Quản lý có thể bật tại màn Q3 (5.2 mục 1.3)
            }
            case "DOCTOR" -> {
                map.put("schedule.view_own", true);
                map.put("leave.request", true);
                map.put("appointment.view_own", true);
                map.put("patient.view_assigned", true);
                map.put("treatment.complete", true);
                map.put("care.medical_support", true);
                map.put("feedback.view_own", true);
            }
            default -> {
                // no-op
            }
        }
        return map;
    }

    /** Trích xuất danh sách mã quyền đang được bật (= true) từ cột JSONB role_permission.permissions. */
    public List<String> extractGrantedPermissions(RolePermission role) {
        if (role == null) {
            return List.of();
        }
        return extractGrantedPermissions(role.getPermissions());
    }

    public List<String> extractGrantedPermissions(Map<String, Object> permissionsMap) {
        if (permissionsMap == null || permissionsMap.isEmpty()) {
            return List.of();
        }
        Set<String> granted = new LinkedHashSet<>();
        collect("", permissionsMap, granted);
        return List.copyOf(granted);
    }

    @SuppressWarnings("unchecked")
    private void collect(String prefix, Map<String, Object> map, Set<String> out) {
        for (Map.Entry<String, Object> entry : map.entrySet()) {
            String key = prefix.isEmpty() ? entry.getKey() : prefix + "." + entry.getKey();
            Object val = entry.getValue();
            if (val instanceof Boolean b && b) {
                out.add(key);
            } else if (val instanceof Map<?, ?> nested) {
                collect(key, (Map<String, Object>) nested, out);
            } else if (val instanceof Collection<?> col) {
                for (Object item : col) {
                    if (item != null && !item.toString().isBlank()) {
                        out.add(item.toString().trim());
                    }
                }
            }
        }
    }
}

