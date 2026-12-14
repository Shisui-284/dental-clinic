
package com.chia.dental.care.notification;

import com.chia.dental.care.CareConstants;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * Zalo ZNS GIẢ LẬP để demo khi chưa có Zalo OA đã xác thực.
 * Chỉ được tạo khi app.zalo.mock.enabled=true (khi đó ZaloZnsSender thật bị tắt, tránh trùng channel).
 *
 * Mặc định mọi tin đều "gửi thành công" và trả về mã tin giả. Để demo luồng dự phòng, giả lập lỗi theo 2 chữ số cuối SĐT:
 *  - đuôi app.zalo.mock.reject-suffix  (mặc định 99): Zalo từ chối (SĐT không dùng Zalo)  -> chuyển ngay sang SMS.
 *  - đuôi app.zalo.mock.timeout-suffix (mặc định 98): Zalo timeout (không rõ tin đã đi chưa) -> thử lại, hết lượt mới sang SMS.
 */
@Component
@ConditionalOnProperty(prefix = "app.zalo.mock", name = "enabled", havingValue = "true")
    public class MockZaloSender implements NotificationSender {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(MockZaloSender.class);

    private final String rejectSuffix;
    private final String timeoutSuffix;

    public MockZaloSender(@Value("${app.zalo.mock.reject-suffix:99}") String rejectSuffix,
                          @Value("${app.zalo.mock.timeout-suffix:98}") String timeoutSuffix) {
        this.rejectSuffix = rejectSuffix;
        this.timeoutSuffix = timeoutSuffix;
    }

    @Override
    public String channel() {
        return CareConstants.CH_ZALO;
    }

    @Override
    public SendResult send(OutboundMessage message) {
        String digits = message.phone() == null ? "" : message.phone().replaceAll("[^0-9]", "");

        if (!rejectSuffix.isBlank() && digits.endsWith(rejectSuffix)) {
            log.info("[MOCK ZALO ZNS] TỪ CHỐI -> {} | loại {}", message.phone(), message.type());
            return SendResult.rejected("MOCK_ZALO_NOT_USER", "Giả lập: SĐT không dùng Zalo");
        }
        if (!timeoutSuffix.isBlank() && digits.endsWith(timeoutSuffix)) {
            log.info("[MOCK ZALO ZNS] TIMEOUT -> {} | loại {}", message.phone(), message.type());
            return SendResult.unknown("MOCK_ZALO_TIMEOUT", "Giả lập: Zalo không phản hồi");
        }

        log.info("[MOCK ZALO ZNS] -> {} | loại {} | params {} | {}",
                message.phone(), message.type(), message.params(), message.text());
        return SendResult.success("MOCK-ZNS-" + UUID.randomUUID());
    }
}