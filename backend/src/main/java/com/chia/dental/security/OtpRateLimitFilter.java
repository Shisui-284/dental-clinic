package com.chia.dental.security;

import com.chia.dental.common.response.ApiResponse;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Bộ lọc chống spam / vét cạn OTP & kiểm tra số điện thoại theo IP (NFR-03, 5.3.2 mục b).
 * Áp dụng cửa sổ trượt (sliding window) cho các endpoint công khai nhạy cảm:
 * - POST /api/v1/auth/otp/request
 * - POST /api/v1/auth/otp/verify
 * - POST /api/v1/auth/customer/check-phone
 */
@Component
@RequiredArgsConstructor
public class OtpRateLimitFilter extends OncePerRequestFilter {

    private static final Set<String> PROTECTED_PATHS = Set.of(
            "/api/v1/auth/otp/request",
            "/api/v1/auth/otp/verify",
            "/api/v1/auth/customer/check-phone"
    );

    private final ObjectMapper objectMapper;
    private final ConcurrentHashMap<String, Deque<Long>> requestBuckets = new ConcurrentHashMap<>();

    @Value("${app.security.otp-rate-limit.enabled:true}")
    private boolean enabled;

    @Value("${app.security.otp-rate-limit.window-seconds:60}")
    private int windowSeconds;

    @Value("${app.security.otp-rate-limit.max-requests:30}")
    private int maxRequests;

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        if (!enabled || !"POST".equalsIgnoreCase(request.getMethod()) || !PROTECTED_PATHS.contains(request.getRequestURI())) {
            filterChain.doFilter(request, response);
            return;
        }

        String clientKey = resolveClientIp(request) + "|" + request.getRequestURI();
        long now = System.currentTimeMillis();
        long windowMs = Math.max(1, windowSeconds) * 1000L;

        Deque<Long> timestamps = requestBuckets.computeIfAbsent(clientKey, k -> new ArrayDeque<>());
        long retryAfterSeconds = 0;
        boolean allowed;
        synchronized (timestamps) {
            while (!timestamps.isEmpty() && (now - timestamps.peekFirst()) >= windowMs) {
                timestamps.pollFirst();
            }
            if (timestamps.size() >= Math.max(1, maxRequests)) {
                allowed = false;
                long oldest = timestamps.peekFirst();
                retryAfterSeconds = Math.max(1, (windowMs - (now - oldest) + 999) / 1000);
            } else {
                timestamps.addLast(now);
                allowed = true;
            }
        }

        if (!allowed) {
            response.setStatus(429);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            response.setHeader("Retry-After", String.valueOf(retryAfterSeconds));
            response.getWriter().write(objectMapper.writeValueAsString(
                    ApiResponse.errorWithData(
                            "OTP_RATE_LIMITED",
                            "Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau " + retryAfterSeconds + " giây.",
                            Map.of("retryAfterSeconds", retryAfterSeconds)
                    )
            ));
            return;
        }

        filterChain.doFilter(request, response);
    }

    public void reset() {
        requestBuckets.clear();
    }

    private String resolveClientIp(HttpServletRequest req) {
        String forwarded = req.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return req.getRemoteAddr() != null ? req.getRemoteAddr() : "unknown";
    }
}

