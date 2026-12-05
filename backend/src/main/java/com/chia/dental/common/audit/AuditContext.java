package com.chia.dental.common.audit;

/**
 * Ngữ cảnh ThreadLocal gọn nhẹ giúp Service đính kèm old_value / targetId cho AuditLogAspect
 * mà không cần lặp lại lời gọi AuditLogService thủ công trong mã nghiệp vụ.
 */
public final class AuditContext {

    private static final ThreadLocal<Object> OLD_VALUE = new ThreadLocal<>();
    private static final ThreadLocal<Object> TARGET_ID = new ThreadLocal<>();

    private AuditContext() {
    }

    public static void setOldValue(Object oldValue) {
        OLD_VALUE.set(oldValue);
    }

    public static Object getOldValue() {
        return OLD_VALUE.get();
    }

    public static void setTargetId(Object targetId) {
        TARGET_ID.set(targetId);
    }

    public static Object getTargetId() {
        return TARGET_ID.get();
    }

    public static void clear() {
        OLD_VALUE.remove();
        TARGET_ID.remove();
    }
}

