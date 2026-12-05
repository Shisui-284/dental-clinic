package com.chia.dental.common.audit;

import com.chia.dental.security.UserPrincipal;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.reflect.MethodSignature;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.util.*;

/**
 * Spring AOP Aspect tự động ghi nhật ký truy vết bất biến vào bảng audit_log
 * cho mọi phương thức gắn @Auditable (5.3.2 mục c, NFR-04).
 */
@Slf4j
@Aspect
@Component
@RequiredArgsConstructor
public class AuditLogAspect {

    private static final List<String> ID_KEYS = List.of(
            "staffId", "roleId", "roleName", "serviceId", "configKey", "holidayId", "chairId", "id"
    );

    private final AuditLogService auditLogService;
    private final ObjectMapper objectMapper;

    @Around("@annotation(auditable)")
    public Object aroundAuditable(ProceedingJoinPoint pjp, Auditable auditable) throws Throwable {
        AuditContext.clear();
        try {
            Object result = pjp.proceed();

            UserPrincipal principal = resolvePrincipal(pjp.getArgs());
            Object oldValue = sanitize(AuditContext.getOldValue());
            Object newValue = sanitize(result);
            Object targetId = resolveTargetId(pjp, auditable, result);

            auditLogService.logByPrincipal(
                    principal,
                    auditable.action(),
                    auditable.entity(),
                    targetId != null ? targetId : "N/A",
                    oldValue,
                    newValue
            );
            return result;
        } finally {
            AuditContext.clear();
        }
    }

    private UserPrincipal resolvePrincipal(Object[] args) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof UserPrincipal up) {
            return up;
        }
        if (args != null) {
            for (Object arg : args) {
                if (arg instanceof UserPrincipal up) {
                    return up;
                }
            }
        }
        return null;
    }

    private Object resolveTargetId(ProceedingJoinPoint pjp, Auditable auditable, Object result) {
        if (AuditContext.getTargetId() != null) {
            return AuditContext.getTargetId();
        }
        MethodSignature sig = (MethodSignature) pjp.getSignature();
        String[] paramNames = sig.getParameterNames();
        Object[] args = pjp.getArgs();

        if (!auditable.targetIdParam().isBlank() && paramNames != null) {
            for (int i = 0; i < paramNames.length; i++) {
                if (auditable.targetIdParam().equals(paramNames[i]) && i < args.length && args[i] != null) {
                    return args[i];
                }
            }
        }

        if (result != null) {
            Object extracted = extractIdFromObject(result);
            if (extracted != null) {
                return extracted;
            }
        }

        if (args != null) {
            for (Object arg : args) {
                if (arg instanceof Long || arg instanceof Integer || arg instanceof Short || arg instanceof String) {
                    return arg;
                }
            }
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private Object extractIdFromObject(Object obj) {
        try {
            if (obj instanceof Map<?, ?> map) {
                for (String key : ID_KEYS) {
                    if (map.containsKey(key) && map.get(key) != null) {
                        return map.get(key);
                    }
                }
                return null;
            }
            Map<String, Object> asMap = objectMapper.convertValue(obj, Map.class);
            for (String key : ID_KEYS) {
                if (asMap.containsKey(key) && asMap.get(key) != null) {
                    return asMap.get(key);
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    /** Che/loại bỏ các trường nhạy cảm (password, secret, token, medicalHistory) trước khi lưu audit_log JSONB. */
    @SuppressWarnings("unchecked")
    private Object sanitize(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof Number || value instanceof Boolean || value instanceof String) {
            return value;
        }
        try {
            Object raw = objectMapper.convertValue(value, Object.class);
            return stripSensitive(raw);
        } catch (Exception ex) {
            log.debug("Không thể chuẩn hóa đối tượng audit: {}", ex.getMessage());
            return Map.of("summary", value.getClass().getSimpleName());
        }
    }

    @SuppressWarnings("unchecked")
    private Object stripSensitive(Object node) {
        if (node instanceof Map<?, ?> map) {
            Map<String, Object> clean = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                String key = String.valueOf(entry.getKey());
                String lower = key.toLowerCase(Locale.ROOT);
                if (lower.contains("password") || lower.contains("secret") || lower.contains("token")
                        || lower.contains("apikey") || lower.contains("api_key") || lower.contains("medicalhistory")) {
                    clean.put(key, "***REDACTED***");
                } else {
                    clean.put(key, stripSensitive(entry.getValue()));
                }
            }
            return clean;
        }
        if (node instanceof Collection<?> col) {
            List<Object> list = new ArrayList<>(col.size());
            for (Object item : col) {
                list.add(stripSensitive(item));
            }
            return list;
        }
        return node;
    }
}

