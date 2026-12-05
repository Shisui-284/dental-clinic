package com.chia.dental.common.audit;

import java.lang.annotation.*;

/**
 * Chú thích đánh dấu ghi nhật ký truy vết tự động qua Spring AOP (AuditLogAspect — 5.3.2 mục c, NFR-04).
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@Documented
public @interface Auditable {

    /** Mã hành động lưu vào audit_log.action_type (VD: STAFF_CREATE, ROLE_PERMISSION_UPDATE). */
    String action();

    /** Tên thực thể lưu vào audit_log.target_entity (VD: staff_account, role_permission, clinic_config). */
    String entity();

    /** Tên tham số method chứa targetId (tùy chọn; nếu bỏ trống sẽ tự tìm từ kết quả trả về hoặc tham số đầu tiên). */
    String targetIdParam() default "";
}

