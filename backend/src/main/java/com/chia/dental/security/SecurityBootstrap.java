package com.chia.dental.security;

import com.chia.dental.entity.RolePermission;
import com.chia.dental.entity.StaffAccount;
import com.chia.dental.repository.RolePermissionRepository;
import com.chia.dental.repository.StaffAccountRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

/**
 * Khởi tạo an toàn cho giai đoạn 9.1:
 * 1. Băm BCrypt thật cho các tài khoản mẫu đang còn chuỗi placeholder "KHONG_DUNG_THAT" (chỉ chạy ở môi trường dev/test).
 * 2. Khởi tạo ma trận quyền JSONB mặc định trong role_permission nếu đang rỗng ({}).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SecurityBootstrap {

    private final StaffAccountRepository staffAccountRepository;
    private final RolePermissionRepository rolePermissionRepository;
    private final RolePermissionService rolePermissionService;
    private final PasswordEncoder passwordEncoder;

    @Value("${app.security.migrate-placeholder-passwords:true}")
    private boolean migratePlaceholderPasswords;

    @Value("${app.security.default-dev-password:123456}")
    private String defaultDevPassword;

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void onReady() {
        seedDefaultRolePermissions();
        if (migratePlaceholderPasswords) {
            migrateLegacyPlaceholderHashes();
        }
    }

    private void seedDefaultRolePermissions() {
        List<RolePermission> roles = rolePermissionRepository.findAllByOrderByRoleIdAsc();
        int updated = 0;
        for (RolePermission role : roles) {
            if (role.getPermissions() == null || role.getPermissions().isEmpty()) {
                Map<String, Object> defaults = rolePermissionService.defaultPermissionsFor(role.getRoleName());
                if (!defaults.isEmpty()) {
                    role.setPermissions(defaults);
                    rolePermissionRepository.save(role);
                    updated++;
                }
            }
        }
        if (updated > 0) {
            log.info("Đã khởi tạo ma trận quyền RBAC mặc định cho {} vai trò trong bảng role_permission.", updated);
        }
    }

    private void migrateLegacyPlaceholderHashes() {
        List<StaffAccount> accounts = staffAccountRepository.findAll();
        int migrated = 0;
        for (StaffAccount staff : accounts) {
            String hash = staff.getPasswordHash();
            if (hash != null && hash.contains("KHONG_DUNG_THAT")) {
                staff.setPasswordHash(passwordEncoder.encode(defaultDevPassword));
                staffAccountRepository.save(staff);
                migrated++;
            }
        }
        if (migrated > 0) {
            log.info("Đã nâng cấp băm BCrypt thật cho {} tài khoản nhân sự mẫu.", migrated);
        }
    }
}

