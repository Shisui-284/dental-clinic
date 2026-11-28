package com.chia.dental.patient;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;

/**
 * Mã hóa & giải mã tiền sử y tế nhạy cảm (patient_profile.medical_history — BYTEA)
 * theo chuẩn AES-256-GCM (5.3.6 mục c, FR-17, NFR-01).
 *
 * Định dạng mảng byte lưu DB: [4 byte magic "AES1"][12 byte IV ngẫu nhiên][ciphertext + 128-bit GCM auth tag].
 * Hỗ trợ đọc tương thích dữ liệu mẫu khởi tạo ("MOCK_CIPHERTEXT" trong 02_sample_data.sql) mà không gây lỗi giải mã.
 */
@Slf4j
@Component
public class MedicalHistoryCryptoService {

    private static final byte[] MAGIC = new byte[]{'A', 'E', 'S', '1'};
    private static final int IV_LEN = 12;
    private static final int TAG_BITS = 128;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final SecretKeySpec keySpec;

    public MedicalHistoryCryptoService(
            @Value("${app.security.medical-aes-key:chia-dental-clinic-aes-256-medical-secret-2026}") String rawSecret) {
        try {
            byte[] keyBytes = MessageDigest.getInstance("SHA-256")
                    .digest(rawSecret.getBytes(StandardCharsets.UTF_8));
            this.keySpec = new SecretKeySpec(keyBytes, "AES");
        } catch (Exception e) {
            throw new IllegalStateException("Không thể khởi tạo khóa AES-256 cho tiền sử y tế", e);
        }
    }

    public byte[] encrypt(String plainText) {
        if (plainText == null || plainText.isBlank()) {
            return null;
        }
        try {
            byte[] iv = new byte[IV_LEN];
            RANDOM.nextBytes(iv);

            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, keySpec, new GCMParameterSpec(TAG_BITS, iv));
            byte[] encrypted = cipher.doFinal(plainText.trim().getBytes(StandardCharsets.UTF_8));

            byte[] out = new byte[MAGIC.length + IV_LEN + encrypted.length];
            System.arraycopy(MAGIC, 0, out, 0, MAGIC.length);
            System.arraycopy(iv, 0, out, MAGIC.length, IV_LEN);
            System.arraycopy(encrypted, 0, out, MAGIC.length + IV_LEN, encrypted.length);
            return out;
        } catch (Exception e) {
            throw new IllegalStateException("Lỗi mã hóa AES-256 tiền sử y tế", e);
        }
    }

    public String decrypt(byte[] stored) {
        if (stored == null || stored.length == 0) {
            return null;
        }
        if (hasMagicHeader(stored) && stored.length > MAGIC.length + IV_LEN) {
            try {
                byte[] iv = Arrays.copyOfRange(stored, MAGIC.length, MAGIC.length + IV_LEN);
                byte[] cipherBytes = Arrays.copyOfRange(stored, MAGIC.length + IV_LEN, stored.length);

                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, keySpec, new GCMParameterSpec(TAG_BITS, iv));
                byte[] plain = cipher.doFinal(cipherBytes);
                return new String(plain, StandardCharsets.UTF_8);
            } catch (Exception e) {
                log.warn("Không thể giải mã AES-256 dữ liệu tiền sử y tế: {}", e.getMessage());
                return "[Dữ liệu tiền sử y tế không thể giải mã]";
            }
        }
        // Tương thích dữ liệu mẫu 02_sample_data.sql ("MOCK_CIPHERTEXT")
        String legacy = new String(stored, StandardCharsets.UTF_8).trim();
        if ("MOCK_CIPHERTEXT".equals(legacy)) {
            return "Tiền sử dị ứng thuốc / bệnh nền cần lưu ý (dữ liệu mẫu)";
        }
        return legacy.isEmpty() ? null : legacy;
    }

    public boolean hasMedicalHistory(byte[] stored) {
        return stored != null && stored.length > 0;
    }

    private static boolean hasMagicHeader(byte[] data) {
        if (data.length < MAGIC.length) return false;
        for (int i = 0; i < MAGIC.length; i++) {
            if (data[i] != MAGIC[i]) return false;
        }
        return true;
    }
}

