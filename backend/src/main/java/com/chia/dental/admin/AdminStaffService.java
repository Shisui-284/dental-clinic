package com.chia.dental.admin;

import com.chia.dental.admin.AdminDtos.*;
import com.chia.dental.common.audit.AuditContext;
import com.chia.dental.common.audit.Auditable;
import com.chia.dental.common.exception.BusinessException;
import com.chia.dental.entity.RolePermission;
import com.chia.dental.entity.StaffAccount;
import com.chia.dental.repository.RolePermissionRepository;
import com.chia.dental.repository.StaffAccountRepository;
import com.chia.dental.security.RolePermissionService;
import com.chia.dental.security.UserPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * Nghiệp vụ Quản lý tài khoản nhân sự và ma trận phân quyền RBAC (Màn Q3 — UC-02, FR-03, FR-04, FR-05).
 */
@Service
@RequiredArgsConstructor
public class AdminStaffService {

    private final StaffAccountRepository staffAccountRepository;
    private final RolePermissionRepository rolePermissionRepository;
    private final RolePermissionService rolePermissionService;
    private final PasswordEncoder passwordEncoder;

    @Transactional(readOnly = true)
    public List<StaffAccountView> listStaffAccounts(String role, Boolean status, String q) {
        String roleFilter = role != null && !role.isBlank() ? role.trim().toUpperCase(Locale.ROOT) : null;
        String query = q != null && !q.isBlank() ? q.trim().toLowerCase(Locale.ROOT) : null;

        return staffAccountRepository.findAllByOrderByStaffIdAsc().stream()
                .filter(s -> roleFilter == null || roleFilter.equals(s.getRole().getRoleName()))
                .filter(s -> status == null || status.equals(s.getStatus()))
                .filter(s -> query == null
                        || s.getUsername().toLowerCase(Locale.ROOT).contains(query)
                        || s.getFullName().toLowerCase(Locale.ROOT).contains(query)
                        || s.getEmail().toLowerCase(Locale.ROOT).contains(query)
                        || s.getPhone().contains(query))
                .map(this::toStaffView)
                .toList();
    }

    @Transactional(readOnly = true)
    public StaffAccountView getStaffAccount(Long staffId) {
        StaffAccount staff = staffAccountRepository.findById(staffId)
                .orElseThrow(() -> new BusinessException("STAFF_NOT_FOUND", "Không tìm thấy tài khoản nhân sự #" + staffId, HttpStatus.NOT_FOUND));
        return toStaffView(staff);
    }

    @Transactional
    @Auditable(action = "STAFF_ACCOUNT_CREATE", entity = "staff_account")
    public StaffAccountView createStaffAccount(CreateStaffRequest req) {
        String username = req.getUsername().trim();
        String email = req.getEmail().trim().toLowerCase(Locale.ROOT);
        String phone = req.getPhone().trim();

        if (staffAccountRepository.existsByUsernameIgnoreCase(username)) {
            throw new BusinessException("STAFF_DUPLICATE_FIELD", "Tên đăng nhập '" + username + "' đã tồn tại.", HttpStatus.CONFLICT);
        }
        if (staffAccountRepository.existsByEmailIgnoreCase(email)) {
            throw new BusinessException("STAFF_DUPLICATE_FIELD", "Email '" + email + "' đã tồn tại.", HttpStatus.CONFLICT);
        }
        if (staffAccountRepository.existsByPhone(phone)) {
            throw new BusinessException("STAFF_DUPLICATE_FIELD", "Số điện thoại '" + phone + "' đã tồn tại.", HttpStatus.CONFLICT);
        }

        RolePermission role = rolePermissionRepository.findByRoleName(req.getRoleName().trim().toUpperCase(Locale.ROOT))
                .orElseThrow(() -> new BusinessException("ROLE_NOT_FOUND", "Không tìm thấy vai trò " + req.getRoleName(), HttpStatus.BAD_REQUEST));

        StaffAccount saved = staffAccountRepository.saveAndFlush(StaffAccount.builder()
                .username(username)
                .fullName(req.getFullName().trim())
                .email(email)
                .phone(phone)
                .passwordHash(passwordEncoder.encode(req.getPassword()))
                .status(true)
                .role(role)
                .build());

        AuditContext.setTargetId(saved.getStaffId());
        return toStaffView(saved);
    }

    @Transactional
    @Auditable(action = "STAFF_ACCOUNT_UPDATE", entity = "staff_account", targetIdParam = "staffId")
    public StaffAccountView updateStaffAccount(Long staffId, UserPrincipal actor, UpdateStaffRequest req) {
        StaffAccount staff = staffAccountRepository.findById(staffId)
                .orElseThrow(() -> new BusinessException("STAFF_NOT_FOUND", "Không tìm thấy tài khoản nhân sự #" + staffId, HttpStatus.NOT_FOUND));

        String email = req.getEmail().trim().toLowerCase(Locale.ROOT);
        String phone = req.getPhone().trim();
        String targetRoleName = req.getRoleName().trim().toUpperCase(Locale.ROOT);

        staffAccountRepository.findByEmail(email)
                .filter(other -> !other.getStaffId().equals(staffId))
                .ifPresent(other -> {
                    throw new BusinessException("STAFF_DUPLICATE_FIELD", "Email đã được sử dụng bởi tài khoản khác.", HttpStatus.CONFLICT);
                });
        staffAccountRepository.findByPhone(phone)
                .filter(other -> !other.getStaffId().equals(staffId))
                .ifPresent(other -> {
                    throw new BusinessException("STAFF_DUPLICATE_FIELD", "Số điện thoại đã được sử dụng bởi tài khoản khác.", HttpStatus.CONFLICT);
                });

        String currentRoleName = staff.getRole().getRoleName();
        if ("MANAGER".equals(currentRoleName) && !"MANAGER".equals(targetRoleName)) {
            if (actor.getId().equals(staffId)) {
                throw new BusinessException(
                        "CANNOT_DEMOTE_SELF",
                        "Không thể tự hạ vai trò Quản lý của chính mình.",
                        HttpStatus.UNPROCESSABLE_ENTITY
                );
            }
            if (Boolean.TRUE.equals(staff.getStatus()) && staffAccountRepository.countByRoleRoleNameAndStatusTrue("MANAGER") <= 1) {
                throw new BusinessException(
                        "LAST_MANAGER_PROTECTED",
                        "Không thể thay đổi vai trò của tài khoản Quản lý đang hoạt động cuối cùng.",
                        HttpStatus.UNPROCESSABLE_ENTITY
                );
            }
        }

        RolePermission newRole = rolePermissionRepository.findByRoleName(targetRoleName)
                .orElseThrow(() -> new BusinessException("ROLE_NOT_FOUND", "Vai trò không hợp lệ: " + targetRoleName, HttpStatus.BAD_REQUEST));

        AuditContext.setOldValue(toStaffSnapshot(staff));
        AuditContext.setTargetId(staffId);

        staff.setFullName(req.getFullName().trim());
        staff.setEmail(email);
        staff.setPhone(phone);
        staff.setRole(newRole);
        if (req.getResetPassword() != null && !req.getResetPassword().isBlank()) {
            staff.setPasswordHash(passwordEncoder.encode(req.getResetPassword()));
        }

        staff = staffAccountRepository.saveAndFlush(staff);
        return toStaffView(staff);
    }

    @Transactional
    @Auditable(action = "STAFF_ACCOUNT_STATUS_CHANGE", entity = "staff_account", targetIdParam = "staffId")
    public StaffAccountView updateStaffStatus(Long staffId, UserPrincipal actor, UpdateStaffStatusRequest req) {
        StaffAccount staff = staffAccountRepository.findById(staffId)
                .orElseThrow(() -> new BusinessException("STAFF_NOT_FOUND", "Không tìm thấy tài khoản nhân sự #" + staffId, HttpStatus.NOT_FOUND));

        boolean targetStatus = Boolean.TRUE.equals(req.getStatus());
        if (!targetStatus) {
            if (actor.getId().equals(staffId)) {
                throw new BusinessException(
                        "CANNOT_LOCK_SELF",
                        "Không thể tự khóa tài khoản của chính mình.",
                        HttpStatus.UNPROCESSABLE_ENTITY
                );
            }
            if ("MANAGER".equals(staff.getRole().getRoleName())
                    && Boolean.TRUE.equals(staff.getStatus())
                    && staffAccountRepository.countByRoleRoleNameAndStatusTrue("MANAGER") <= 1) {
                throw new BusinessException(
                        "LAST_MANAGER_PROTECTED",
                        "Không thể khóa tài khoản Quản lý đang hoạt động cuối cùng trong hệ thống.",
                        HttpStatus.UNPROCESSABLE_ENTITY
                );
            }
        }

        Map<String, Object> oldSnapshot = toStaffSnapshot(staff);
        if (req.getReason() != null && !req.getReason().isBlank()) {
            oldSnapshot.put("actionReason", req.getReason().trim());
        }
        AuditContext.setOldValue(oldSnapshot);
        AuditContext.setTargetId(staffId);

        staff.setStatus(targetStatus);
        staff = staffAccountRepository.saveAndFlush(staff);
        return toStaffView(staff);
    }

    @Transactional(readOnly = true)
    public RoleMatrixResponse getRoleMatrix() {
        List<RolePermissionView> roles = rolePermissionRepository.findAllByOrderByRoleIdAsc().stream()
                .map(this::toRoleView)
                .toList();
        return RoleMatrixResponse.builder()
                .roles(roles)
                .permissionCatalog(RolePermissionService.PERMISSION_CATALOG)
                .build();
    }

    @Transactional
    @Auditable(action = "ROLE_PERMISSION_UPDATE", entity = "role_permission", targetIdParam = "roleName")
    public RolePermissionView updateRolePermissions(String roleName, UpdateRolePermissionsRequest req) {
        String normalizedRole = roleName.trim().toUpperCase(Locale.ROOT);
        RolePermission role = rolePermissionRepository.findByRoleName(normalizedRole)
                .orElseThrow(() -> new BusinessException("ROLE_NOT_FOUND", "Không tìm thấy vai trò " + normalizedRole, HttpStatus.NOT_FOUND));

        Map<String, Object> sanitized = new LinkedHashMap<>();
        for (Map.Entry<String, Object> entry : req.getPermissions().entrySet()) {
            String key = entry.getKey() != null ? entry.getKey().trim() : "";
            if (key.isEmpty() || !RolePermissionService.PERMISSION_CATALOG.containsKey(key)) {
                throw new BusinessException(
                        "INVALID_PERMISSION_KEY",
                        "Mã quyền không hợp lệ: '" + key + "'.",
                        HttpStatus.BAD_REQUEST
                );
            }
            if (!(entry.getValue() instanceof Boolean)) {
                throw new BusinessException(
                        "INVALID_PERMISSION_VALUE",
                        "Giá trị quyền '" + key + "' phải là kiểu boolean (true/false).",
                        HttpStatus.BAD_REQUEST
                );
            }
            sanitized.put(key, entry.getValue());
        }

        // Bảo vệ các quyền quản trị cốt lõi của MANAGER để không thể tự khóa quản trị RBAC
        if ("MANAGER".equals(normalizedRole)) {
            for (String corePerm : RolePermissionService.CORE_MANAGER_PERMISSIONS) {
                Object val = sanitized.get(corePerm);
                if (!Boolean.TRUE.equals(val)) {
                    throw new BusinessException(
                            "CORE_MANAGER_PERMISSION_PROTECTED",
                            "Không thể gỡ quyền quản trị cốt lõi '" + corePerm + "' khỏi vai trò MANAGER.",
                            HttpStatus.UNPROCESSABLE_ENTITY
                    );
                }
            }
        }

        AuditContext.setOldValue(Map.of(
                "roleId", role.getRoleId(),
                "roleName", role.getRoleName(),
                "permissions", role.getPermissions() != null ? role.getPermissions() : Map.of()
        ));
        AuditContext.setTargetId(role.getRoleId());

        role.setPermissions(sanitized);
        role = rolePermissionRepository.saveAndFlush(role);
        return toRoleView(role);
    }

    private StaffAccountView toStaffView(StaffAccount s) {
        return StaffAccountView.builder()
                .staffId(s.getStaffId())
                .username(s.getUsername())
                .fullName(s.getFullName())
                .email(s.getEmail())
                .phone(s.getPhone())
                .roleName(s.getRole().getRoleName())
                .status(s.getStatus())
                .permissions(rolePermissionService.extractGrantedPermissions(s.getRole()))
                .build();
    }

    private Map<String, Object> toStaffSnapshot(StaffAccount s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("staffId", s.getStaffId());
        m.put("username", s.getUsername());
        m.put("fullName", s.getFullName());
        m.put("email", s.getEmail());
        m.put("phone", s.getPhone());
        m.put("roleName", s.getRole().getRoleName());
        m.put("status", s.getStatus());
        return m;
    }

    private RolePermissionView toRoleView(RolePermission r) {
        return RolePermissionView.builder()
                .roleId(r.getRoleId())
                .roleName(r.getRoleName())
                .permissions(r.getPermissions() != null ? r.getPermissions() : Map.of())
                .grantedPermissions(rolePermissionService.extractGrantedPermissions(r))
                .build();
    }
}

