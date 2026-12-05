package com.chia.dental.auth;

import com.chia.dental.auth.AuthDtos.*;
import com.chia.dental.care.notification.TransactionalNotificationService;
import com.chia.dental.common.audit.AuditContext;
import com.chia.dental.common.audit.AuditLogService;
import com.chia.dental.common.audit.Auditable;
import com.chia.dental.common.exception.BusinessException;
import com.chia.dental.entity.*;
import com.chia.dental.repository.*;
import com.chia.dental.security.JwtService;
import com.chia.dental.security.RolePermissionService;
import com.chia.dental.security.UserPrincipal;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Slf4j
@Service
@RequiredArgsConstructor
public class AuthService {

    private static final ZoneId CLINIC_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final SecureRandom RANDOM = new SecureRandom();

    private final CustomerRepository customerRepository;
    private final PatientProfileRepository patientProfileRepository;
    private final AppointmentRepository appointmentRepository;
    private final ConsentRepository consentRepository;
    private final OtpRequestRepository otpRequestRepository;
    private final StaffAccountRepository staffAccountRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final RolePermissionService rolePermissionService;
    private final AuditLogService auditLogService;
    private final TransactionalNotificationService notificationService;

    @Value("${app.clinic.hotline:1900 1234}")
    private String clinicHotline;

    @Value("${app.jwt.expiration-ms:86400000}")
    private long jwtExpirationMs;

    @Value("${app.otp.expire-minutes:5}")
    private int otpExpireMinutes;

    @Value("${app.otp.max-retries:5}")
    private int otpMaxRetries;

    @Value("${app.otp.lock-minutes:30}")
    private int otpLockMinutes;

    @Value("${app.otp.resend-cooldown-seconds:60}")
    private int otpResendCooldownSeconds;

    @Value("${app.otp.prototype-expose-code:true}")
    private boolean exposeOtpCode;

    /**
     * Kiểm tra SĐT tại màn K1: chuẩn hóa SĐT, kiểm tra Blacklist (không tiết lộ số lần vắng)
     * và gợi ý bác sĩ cũ. Tuyệt đối KHÔNG trả danh sách hồ sơ bệnh nhân trước khi xác thực OTP (5.2, NFR-01).
     */
    @Transactional(readOnly = true)
    public CheckPhoneResponse checkPhone(String phone) {
        String normalized = phone.trim();
        var existingOpt = customerRepository.findByPhone(normalized);
        if (existingOpt.isEmpty()) {
            return CheckPhoneResponse.builder()
                    .phone(normalized)
                    .existingCustomer(false)
                    .blacklisted(false)
                    .message("Số điện thoại hợp lệ (Khách hàng mới)")
                    .patients(List.of())
                    .build();
        }

        Customer customer = existingOpt.get();
        if (Boolean.TRUE.equals(customer.getIsBlacklisted())) {
            throw new BusinessException(
                    "CUSTOMER_BLACKLISTED",
                    "Số điện thoại này cần đặt lịch qua lễ tân. Vui lòng gọi " + clinicHotline + ".",
                    HttpStatus.FORBIDDEN,
                    Map.of("hotline", clinicHotline)
            );
        }

        Long suggestedDoctorId = null;
        String suggestedDoctorName = null;
        List<Appointment> recentAppts = appointmentRepository.findRecentAppointmentsForDoctorSuggestion(customer.getCustomerId());
        if (!recentAppts.isEmpty()) {
            StaffAccount prevDoctor = recentAppts.get(0).getStaff();
            suggestedDoctorId = prevDoctor.getStaffId();
            suggestedDoctorName = prevDoctor.getFullName();
        }

        return CheckPhoneResponse.builder()
                .phone(normalized)
                .existingCustomer(true)
                .blacklisted(false)
                .message("Số điện thoại hợp lệ")
                .suggestedDoctorId(suggestedDoctorId)
                .suggestedDoctorName(suggestedDoctorName)
                .patients(List.of()) // Bảo mật NFR-01: không lộ hồ sơ bệnh nhân trước khi xác thực OTP
                .build();
    }

    @Transactional
    public OtpRequestResponse requestOtp(OtpRequestDto req) {
        String phone = req.getPhone().trim();
        String purpose = req.getPurpose() != null ? req.getPurpose() : "BOOKING";
        OffsetDateTime now = OffsetDateTime.now(CLINIC_ZONE);

        // Cho phép khách bị Blacklist vẫn xác thực OTP để xem / đổi / hủy lịch đã có tại màn K7 (UC-DL-06, 5.3.5)
        Long existingCustomerId = customerRepository.findByPhone(phone)
                .map(Customer::getCustomerId)
                .orElse(null);

        var latestOpt = otpRequestRepository.findTopByPhoneAndPurposeOrderByCreatedAtDesc(phone, purpose);
        if (latestOpt.isPresent()) {
            OtpRequest latest = latestOpt.get();
            if (latest.getLockedUntil() != null && latest.getLockedUntil().isAfter(now)) {
                throw new BusinessException(
                        "OTP_LOCKED",
                        "Tạm khóa xác thực 30 phút. Gọi " + clinicHotline + " nếu cần.",
                        HttpStatus.TOO_MANY_REQUESTS,
                        Map.of("lockedUntil", latest.getLockedUntil().toString(), "hotline", clinicHotline)
                );
            }
            if (!Boolean.TRUE.equals(latest.getIsUsed())
                    && latest.getExpiredAt() != null
                    && latest.getExpiredAt().isAfter(now)
                    && latest.getCreatedAt() != null
                    && otpResendCooldownSeconds > 0) {
                OffsetDateTime nextAllowed = latest.getCreatedAt().plusSeconds(otpResendCooldownSeconds);
                if (nextAllowed.isAfter(now)) {
                    long waitSeconds = Math.max(1, Duration.between(now, nextAllowed).toSeconds());
                    throw new BusinessException(
                            "OTP_RESEND_COOLDOWN",
                            "Vui lòng chờ " + waitSeconds + " giây trước khi yêu cầu gửi lại mã OTP.",
                            HttpStatus.TOO_MANY_REQUESTS,
                            Map.of("retryAfterSeconds", waitSeconds)
                    );
                }
            }
        }

        String rawOtp = String.format("%06d", RANDOM.nextInt(1_000_000));
        OtpRequest entity = OtpRequest.builder()
                .phone(phone)
                .otpHash(passwordEncoder.encode(rawOtp))
                .purpose(purpose)
                .createdAt(now)
                .expiredAt(now.plusMinutes(otpExpireMinutes))
                .retryCount((short) 0)
                .isUsed(false)
                .build();
        otpRequestRepository.save(entity);

        notificationService.sendOtp(phone, existingCustomerId, rawOtp, otpExpireMinutes);

        return OtpRequestResponse.builder()
                .phone(phone)
                .purpose(purpose)
                .expireMinutes(otpExpireMinutes)
                .resendCooldownSeconds(otpResendCooldownSeconds)
                .prototypeOtp(exposeOtpCode ? rawOtp : null)
                .build();
    }

    @Transactional
    public AuthTokenResponse verifyOtp(OtpVerifyDto req) {
        String phone = req.getPhone().trim();
        String purpose = req.getPurpose() != null ? req.getPurpose() : "BOOKING";
        OffsetDateTime now = OffsetDateTime.now(CLINIC_ZONE);

        if (req.getConsent() != null && Boolean.FALSE.equals(req.getConsent().getAccepted())) {
            throw new BusinessException(
                    "CONSENT_REQUIRED",
                    "Quý khách cần đồng ý chính sách xử lý dữ liệu cá nhân để tiếp tục.",
                    HttpStatus.BAD_REQUEST,
                    Map.of("hotline", clinicHotline)
            );
        }

        OtpRequest otpReq = otpRequestRepository
                .findTopByPhoneAndPurposeOrderByCreatedAtDesc(phone, purpose)
                .orElseThrow(() -> new BusinessException(
                        "OTP_INVALID",
                        "Chưa có yêu cầu OTP cho số điện thoại này.",
                        HttpStatus.BAD_REQUEST,
                        Map.of("remainingRetries", 0)
                ));

        if (otpReq.getLockedUntil() != null && otpReq.getLockedUntil().isAfter(now)) {
            throw new BusinessException(
                    "OTP_LOCKED",
                    "Tạm khóa xác thực 30 phút. Gọi " + clinicHotline + " nếu cần.",
                    HttpStatus.TOO_MANY_REQUESTS,
                    Map.of("lockedUntil", otpReq.getLockedUntil().toString(), "hotline", clinicHotline)
            );
        }
        if (Boolean.TRUE.equals(otpReq.getIsUsed())) {
            throw new BusinessException(
                    "OTP_INVALID",
                    "Mã OTP đã được sử dụng. Vui lòng yêu cầu mã mới.",
                    HttpStatus.BAD_REQUEST,
                    Map.of("remainingRetries", 0)
            );
        }
        if (otpReq.getExpiredAt().isBefore(now)) {
            throw new BusinessException(
                    "OTP_EXPIRED",
                    "Mã OTP đã hết hạn (quá " + otpExpireMinutes + " phút). Vui lòng gửi lại mã.",
                    HttpStatus.BAD_REQUEST
            );
        }

        if (!passwordEncoder.matches(req.getOtp(), otpReq.getOtpHash())) {
            short nextRetry = (short) (otpReq.getRetryCount() + 1);
            otpReq.setRetryCount(nextRetry);
            if (nextRetry >= otpMaxRetries) {
                OffsetDateTime lockedUntil = now.plusMinutes(otpLockMinutes);
                otpReq.setLockedUntil(lockedUntil);
                otpRequestRepository.save(otpReq);
                throw new BusinessException(
                        "OTP_LOCKED",
                        "Tạm khóa xác thực " + otpLockMinutes + " phút do nhập sai quá " + otpMaxRetries + " lần. Gọi " + clinicHotline + " nếu cần.",
                        HttpStatus.TOO_MANY_REQUESTS,
                        Map.of("lockedUntil", lockedUntil.toString(), "remainingRetries", 0, "hotline", clinicHotline)
                );
            }
            otpRequestRepository.save(otpReq);
            int remaining = otpMaxRetries - nextRetry;
            throw new BusinessException(
                    "OTP_INVALID",
                    "Mã OTP không đúng. Bạn còn " + remaining + " lần thử.",
                    HttpStatus.BAD_REQUEST,
                    Map.of("remainingRetries", remaining)
            );
        }

        otpReq.setIsUsed(true);
        otpRequestRepository.save(otpReq);

        boolean isNewCustomer = false;
        var existingCustomerOpt = customerRepository.findByPhone(phone);
        Customer customer;
        if (existingCustomerOpt.isPresent()) {
            customer = existingCustomerOpt.get();
            if (customer.getFirstConsentAt() == null) {
                customer.setFirstConsentAt(now);
                customer = customerRepository.save(customer);
            }
        } else {
            isNewCustomer = true;
            customer = customerRepository.save(Customer.builder()
                    .phone(phone)
                    .isBlacklisted(false)
                    .firstConsentAt(now)
                    .createdAt(now)
                    .build());
        }

        // Ghi nhận nhật ký đồng ý xử lý dữ liệu cá nhân (bảng consent - Màn K5 / NFR-03)
        if (req.getConsent() != null || isNewCustomer) {
            ConsentInputDto c = req.getConsent() != null ? req.getConsent() : new ConsentInputDto();
            final Long currentCustomerId = customer.getCustomerId();
            PatientProfile forPatient = null;
            if (c.getForPatientId() != null) {
                forPatient = patientProfileRepository.findById(c.getForPatientId())
                        .filter(p -> p.getCustomer().getCustomerId().equals(currentCustomerId))
                        .orElse(null);
            }
            consentRepository.save(Consent.builder()
                    .phone(customer.getPhone())
                    .customer(customer)
                    .consentTime(now)
                    .channel(c.getChannel() != null && !c.getChannel().isBlank() ? c.getChannel() : "WEB_PORTAL")
                    .action("GIVEN")
                    .policyVersion(c.getPolicyVersion() != null && !c.getPolicyVersion().isBlank() ? c.getPolicyVersion() : "v1.0-2026")
                    .consentedBy(c.getConsentedBy() != null && !c.getConsentedBy().isBlank() ? c.getConsentedBy() : "Chính chủ")
                    .forPatient(forPatient)
                    .relation(c.getRelation())
                    .isGuardian(Boolean.TRUE.equals(c.getIsGuardian()))
                    .build());
        }

        String token = jwtService.generateCustomerToken(customer.getCustomerId(), customer.getPhone());
        return AuthTokenResponse.builder()
                .accessToken(token)
                .tokenType("Bearer")
                .expiresInSeconds(jwtExpirationMs / 1000)
                .userId(customer.getCustomerId())
                .customerId(customer.getCustomerId())
                .username(customer.getPhone())
                .phone(customer.getPhone())
                .fullName("Khách hàng " + customer.getPhone())
                .role("CUSTOMER")
                .permissions(List.of())
                .isBlacklisted(Boolean.TRUE.equals(customer.getIsBlacklisted()))
                .build();
    }

    /**
     * Đăng nhập nhân sự (Màn N1): xác thực hoàn toàn bằng BCrypt, không tiết lộ tài khoản tồn tại khi 401.
     */
    @Transactional(readOnly = true)
    public AuthTokenResponse staffLogin(StaffLoginRequest req) {
        String username = req.getUsername().trim();
        StaffAccount staff = staffAccountRepository.findByUsername(username)
                .orElseThrow(() -> new BusinessException(
                        "AUTH_INVALID_CREDENTIALS",
                        "Tên đăng nhập hoặc mật khẩu không chính xác.",
                        HttpStatus.UNAUTHORIZED
                ));

        String storedHash = staff.getPasswordHash();
        boolean matched = storedHash != null && storedHash.startsWith("$2")
                && passwordEncoder.matches(req.getPassword(), storedHash);

        if (!matched) {
            throw new BusinessException(
                    "AUTH_INVALID_CREDENTIALS",
                    "Tên đăng nhập hoặc mật khẩu không chính xác.",
                    HttpStatus.UNAUTHORIZED
            );
        }

        if (!Boolean.TRUE.equals(staff.getStatus())) {
            throw new BusinessException(
                    "AUTH_ACCOUNT_LOCKED",
                    "Tài khoản nhân sự đã bị khóa. Vui lòng liên hệ Quản lý phòng khám.",
                    HttpStatus.FORBIDDEN
            );
        }

        String roleName = staff.getRole().getRoleName();
        List<String> permissions = rolePermissionService.extractGrantedPermissions(staff.getRole());
        String token = jwtService.generateStaffToken(staff.getStaffId(), staff.getUsername(), roleName, permissions);

        return AuthTokenResponse.builder()
                .accessToken(token)
                .tokenType("Bearer")
                .expiresInSeconds(jwtExpirationMs / 1000)
                .userId(staff.getStaffId())
                .username(staff.getUsername())
                .email(staff.getEmail())
                .phone(staff.getPhone())
                .fullName(staff.getFullName())
                .role(roleName)
                .permissions(permissions)
                .build();
    }

    public void staffLogout(UserPrincipal principal) {
        if (principal != null && "STAFF".equals(principal.getType())) {
            auditLogService.logStaff(
                    principal.getId(),
                    "STAFF_LOGOUT",
                    "staff_account",
                    principal.getId(),
                    null,
                    Map.of("username", principal.getUsername(), "role", principal.getRole())
            );
        }
    }

    public UserPrincipal getCurrentUser(UserPrincipal principal) {
        return principal;
    }

    /** Cập nhật thông tin cá nhân của nhân sự đang đăng nhập (FR-02). */
    @Transactional
    @Auditable(action = "STAFF_SELF_PROFILE_UPDATE", entity = "staff_account")
    public StaffProfileResponse updateOwnStaffProfile(UserPrincipal principal, UpdateStaffProfileRequest req) {
        StaffAccount staff = staffAccountRepository.findById(principal.getId())
                .orElseThrow(() -> new BusinessException("STAFF_NOT_FOUND", "Không tìm thấy tài khoản nhân sự.", HttpStatus.NOT_FOUND));

        String newEmail = req.getEmail().trim().toLowerCase();
        String newPhone = req.getPhone().trim();
        String newFullName = req.getFullName().trim();

        final Long currentStaffId = staff.getStaffId();
        staffAccountRepository.findByEmail(newEmail)
                .filter(other -> !other.getStaffId().equals(currentStaffId))
                .ifPresent(other -> {
                    throw new BusinessException("STAFF_DUPLICATE_FIELD", "Email đã được sử dụng bởi tài khoản khác.", HttpStatus.CONFLICT);
                });
        staffAccountRepository.findByPhone(newPhone)
                .filter(other -> !other.getStaffId().equals(currentStaffId))
                .ifPresent(other -> {
                    throw new BusinessException("STAFF_DUPLICATE_FIELD", "Số điện thoại đã được sử dụng bởi tài khoản khác.", HttpStatus.CONFLICT);
                });

        Map<String, Object> oldSnapshot = new LinkedHashMap<>();
        oldSnapshot.put("fullName", staff.getFullName());
        oldSnapshot.put("email", staff.getEmail());
        oldSnapshot.put("phone", staff.getPhone());
        AuditContext.setOldValue(oldSnapshot);
        AuditContext.setTargetId(staff.getStaffId());

        staff.setFullName(newFullName);
        staff.setEmail(newEmail);
        staff.setPhone(newPhone);
        staff = staffAccountRepository.saveAndFlush(staff);

        return StaffProfileResponse.builder()
                .staffId(staff.getStaffId())
                .username(staff.getUsername())
                .fullName(staff.getFullName())
                .email(staff.getEmail())
                .phone(staff.getPhone())
                .role(staff.getRole().getRoleName())
                .status(staff.getStatus())
                .permissions(rolePermissionService.extractGrantedPermissions(staff.getRole()))
                .build();
    }

    /** Nhân sự tự đổi mật khẩu (FR-02): xác thực mật khẩu hiện tại, băm BCrypt mới và ghi audit không lưu mật khẩu. */
    @Transactional
    @Auditable(action = "STAFF_PASSWORD_CHANGE", entity = "staff_account")
    public Map<String, Object> changeOwnStaffPassword(UserPrincipal principal, ChangePasswordRequest req) {
        StaffAccount staff = staffAccountRepository.findById(principal.getId())
                .orElseThrow(() -> new BusinessException("STAFF_NOT_FOUND", "Không tìm thấy tài khoản nhân sự.", HttpStatus.NOT_FOUND));

        if (!passwordEncoder.matches(req.getCurrentPassword(), staff.getPasswordHash())) {
            throw new BusinessException(
                    "AUTH_INVALID_CREDENTIALS",
                    "Mật khẩu hiện tại không chính xác.",
                    HttpStatus.BAD_REQUEST
            );
        }
        if (passwordEncoder.matches(req.getNewPassword(), staff.getPasswordHash())) {
            throw new BusinessException(
                    "PASSWORD_UNCHANGED",
                    "Mật khẩu mới phải khác mật khẩu hiện tại.",
                    HttpStatus.BAD_REQUEST
            );
        }

        AuditContext.setTargetId(staff.getStaffId());
        staff.setPasswordHash(passwordEncoder.encode(req.getNewPassword()));
        staffAccountRepository.saveAndFlush(staff);

        return Map.of("staffId", staff.getStaffId(), "username", staff.getUsername(), "passwordChanged", true);
    }
}
