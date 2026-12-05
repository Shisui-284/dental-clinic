package com.chia.dental.admin;

import com.chia.dental.admin.AdminDtos.*;
import com.chia.dental.common.audit.AuditContext;
import com.chia.dental.common.audit.Auditable;
import com.chia.dental.common.config.ClinicConfigService;
import com.chia.dental.common.exception.BusinessException;
import com.chia.dental.entity.*;
import com.chia.dental.repository.*;
import com.chia.dental.security.UserPrincipal;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalTime;
import java.util.*;

/**
 * Nghiệp vụ Quản trị Dịch vụ, Cấu hình hệ thống, Ngày nghỉ lễ & Ghế nha (Màn Q4 — UC-03, FR-34, FR-35, FR-05).
 */
@Service
@RequiredArgsConstructor
public class AdminConfigService {

    private static final List<String> FORBIDDEN_SECRET_PATTERNS = List.of(
            "secret", "token", "password", "api_key", "apikey", "private_key", "privatekey"
    );

    private final ServiceRepository serviceRepository;
    private final ClinicConfigRepository clinicConfigRepository;
    private final ClinicConfigService clinicConfigService;
    private final ClinicHolidayRepository clinicHolidayRepository;
    private final DentalChairRepository dentalChairRepository;
    private final StaffAccountRepository staffAccountRepository;
    private final JdbcTemplate jdbcTemplate;

    // ==================== 1. Danh mục dịch vụ (FR-34) ====================

    @Transactional(readOnly = true)
    public List<ServiceAdminView> listServices() {
        return serviceRepository.findAllByOrderByServiceIdAsc().stream()
                .map(this::toServiceView)
                .toList();
    }

    @Transactional
    @Auditable(action = "SERVICE_CREATE", entity = "service")
    public ServiceAdminView createService(UpsertServiceRequest req) {
        String name = req.getName().trim();
        if (serviceRepository.findByNameIgnoreCase(name).isPresent()) {
            throw new BusinessException("SERVICE_DUPLICATE_NAME", "Tên dịch vụ '" + name + "' đã tồn tại.", HttpStatus.CONFLICT);
        }
        validateCareScenarioExists(req.getCareScenarioId());

        ServiceEntity saved = serviceRepository.saveAndFlush(ServiceEntity.builder()
                .name(name)
                .duration(req.getDuration())
                .price(req.getPrice())
                .careScenarioId(req.getCareScenarioId())
                .followupCycleDays(req.getFollowupCycleDays())
                .isActive(req.getIsActive() == null || req.getIsActive())
                .build());

        AuditContext.setTargetId(saved.getServiceId());
        return toServiceView(saved);
    }

    @Transactional
    @Auditable(action = "SERVICE_UPDATE", entity = "service", targetIdParam = "serviceId")
    public ServiceAdminView updateService(Long serviceId, UpsertServiceRequest req) {
        ServiceEntity svc = serviceRepository.findById(serviceId)
                .orElseThrow(() -> new BusinessException("SERVICE_NOT_FOUND", "Không tìm thấy dịch vụ #" + serviceId, HttpStatus.NOT_FOUND));

        String name = req.getName().trim();
        serviceRepository.findByNameIgnoreCase(name)
                .filter(other -> !other.getServiceId().equals(serviceId))
                .ifPresent(other -> {
                    throw new BusinessException("SERVICE_DUPLICATE_NAME", "Tên dịch vụ '" + name + "' đã tồn tại.", HttpStatus.CONFLICT);
                });
        validateCareScenarioExists(req.getCareScenarioId());

        AuditContext.setOldValue(toServiceView(svc));
        AuditContext.setTargetId(serviceId);

        svc.setName(name);
        svc.setDuration(req.getDuration());
        svc.setPrice(req.getPrice());
        svc.setCareScenarioId(req.getCareScenarioId());
        svc.setFollowupCycleDays(req.getFollowupCycleDays());
        if (req.getIsActive() != null) {
            svc.setIsActive(req.getIsActive());
        }

        svc = serviceRepository.saveAndFlush(svc);
        return toServiceView(svc);
    }

    @Transactional
    @Auditable(action = "SERVICE_STATUS_TOGGLE", entity = "service", targetIdParam = "serviceId")
    public ServiceAdminView toggleServiceActive(Long serviceId, ToggleActiveRequest req) {
        ServiceEntity svc = serviceRepository.findById(serviceId)
                .orElseThrow(() -> new BusinessException("SERVICE_NOT_FOUND", "Không tìm thấy dịch vụ #" + serviceId, HttpStatus.NOT_FOUND));

        AuditContext.setOldValue(Map.of("serviceId", svc.getServiceId(), "isActive", svc.getIsActive()));
        AuditContext.setTargetId(serviceId);

        svc.setIsActive(Boolean.TRUE.equals(req.getIsActive()));
        svc = serviceRepository.saveAndFlush(svc);
        return toServiceView(svc);
    }

    // ==================== 2. Cấu hình phòng khám (FR-35) ====================

    @Transactional(readOnly = true)
    public List<ClinicConfigView> listConfigs() {
        return clinicConfigRepository.findAllByOrderByConfigGroupAscConfigKeyAsc().stream()
                .filter(c -> !isSecretKey(c.getConfigKey())) // 5.3.8 mục 4: tuyệt đối không trả khóa bí mật qua API Q4
                .map(this::toConfigView)
                .toList();
    }

    @Transactional
    @Auditable(action = "CLINIC_CONFIG_UPDATE", entity = "clinic_config")
    public List<ClinicConfigView> updateConfigs(UserPrincipal actor, BatchUpdateClinicConfigRequest req) {
        StaffAccount updater = staffAccountRepository.findById(actor.getId()).orElse(null);

        // Kiểm tra trước toàn bộ ràng buộc logic (kể cả cặp clinic_open_time / clinic_close_time)
        Map<String, JsonNode> incoming = new LinkedHashMap<>();
        for (UpdateClinicConfigItem item : req.getItems()) {
            String key = item.getConfigKey().trim();
            if (isSecretKey(key)) {
                throw new BusinessException(
                        "SECRET_CONFIG_FORBIDDEN",
                        "Không được lưu khóa bí mật ('" + key + "') vào bảng clinic_config. Vui lòng cấu hình qua biến môi trường.",
                        HttpStatus.BAD_REQUEST
                );
            }
            validateConfigValue(key, item.getConfigValue());
            incoming.put(key, item.getConfigValue());
        }

        LocalTime openTime = incoming.containsKey("clinic_open_time")
                ? parseTime(incoming.get("clinic_open_time"), "clinic_open_time")
                : clinicConfigService.getClinicOpenTime();
        LocalTime closeTime = incoming.containsKey("clinic_close_time")
                ? parseTime(incoming.get("clinic_close_time"), "clinic_close_time")
                : clinicConfigService.getClinicCloseTime();
        if (!closeTime.isAfter(openTime)) {
            throw new BusinessException(
                    "INVALID_CONFIG_VALUE",
                    "Giờ đóng cửa (" + closeTime + ") phải muộn hơn giờ mở cửa (" + openTime + ").",
                    HttpStatus.BAD_REQUEST
            );
        }

        Map<String, Object> oldValues = new LinkedHashMap<>();
        List<ClinicConfigView> updatedViews = new ArrayList<>();
        for (UpdateClinicConfigItem item : req.getItems()) {
            String key = item.getConfigKey().trim();
            ClinicConfig existing = clinicConfigRepository.findById(key).orElse(null);
            if (existing != null) {
                oldValues.put(key, existing.getConfigValue());
                existing.setConfigValue(item.getConfigValue());
                if (item.getConfigGroup() != null && !item.getConfigGroup().isBlank()) {
                    existing.setConfigGroup(item.getConfigGroup().trim());
                }
                existing.setUpdatedBy(updater);
                existing = clinicConfigRepository.saveAndFlush(existing);
                updatedViews.add(toConfigView(existing));
            } else {
                String group = (item.getConfigGroup() != null && !item.getConfigGroup().isBlank())
                        ? item.getConfigGroup().trim()
                        : "general";
                ClinicConfig created = clinicConfigRepository.saveAndFlush(ClinicConfig.builder()
                        .configKey(key)
                        .configValue(item.getConfigValue())
                        .configGroup(group)
                        .updatedBy(updater)
                        .build());
                updatedViews.add(toConfigView(created));
            }
        }

        AuditContext.setOldValue(oldValues);
        AuditContext.setTargetId(String.join(",", incoming.keySet()));
        return updatedViews;
    }

    // ==================== 3. Ngày nghỉ lễ (FR-35) ====================

    @Transactional(readOnly = true)
    public List<HolidayView> listHolidays() {
        return clinicHolidayRepository.findAllByOrderByHolidayDateAsc().stream()
                .map(this::toHolidayView)
                .toList();
    }

    @Transactional
    @Auditable(action = "HOLIDAY_CREATE", entity = "clinic_holiday")
    public HolidayView createHoliday(UpsertHolidayRequest req) {
        if (clinicHolidayRepository.existsByHolidayDate(req.getHolidayDate())) {
            throw new BusinessException("HOLIDAY_DUPLICATE_DATE", "Ngày nghỉ lễ " + req.getHolidayDate() + " đã tồn tại.", HttpStatus.CONFLICT);
        }
        ClinicHoliday saved = clinicHolidayRepository.saveAndFlush(ClinicHoliday.builder()
                .holidayDate(req.getHolidayDate())
                .name(req.getName().trim())
                .build());
        AuditContext.setTargetId(saved.getHolidayId());
        return toHolidayView(saved);
    }

    @Transactional
    @Auditable(action = "HOLIDAY_UPDATE", entity = "clinic_holiday", targetIdParam = "holidayId")
    public HolidayView updateHoliday(Long holidayId, UpsertHolidayRequest req) {
        ClinicHoliday holiday = clinicHolidayRepository.findById(holidayId)
                .orElseThrow(() -> new BusinessException("HOLIDAY_NOT_FOUND", "Không tìm thấy ngày nghỉ lễ #" + holidayId, HttpStatus.NOT_FOUND));

        clinicHolidayRepository.findByHolidayDate(req.getHolidayDate())
                .filter(other -> !other.getHolidayId().equals(holidayId))
                .ifPresent(other -> {
                    throw new BusinessException("HOLIDAY_DUPLICATE_DATE", "Ngày nghỉ lễ " + req.getHolidayDate() + " đã tồn tại.", HttpStatus.CONFLICT);
                });

        AuditContext.setOldValue(toHolidayView(holiday));
        AuditContext.setTargetId(holidayId);

        holiday.setHolidayDate(req.getHolidayDate());
        holiday.setName(req.getName().trim());
        holiday = clinicHolidayRepository.saveAndFlush(holiday);
        return toHolidayView(holiday);
    }

    @Transactional
    @Auditable(action = "HOLIDAY_DELETE", entity = "clinic_holiday", targetIdParam = "holidayId")
    public Map<String, Object> deleteHoliday(Long holidayId) {
        ClinicHoliday holiday = clinicHolidayRepository.findById(holidayId)
                .orElseThrow(() -> new BusinessException("HOLIDAY_NOT_FOUND", "Không tìm thấy ngày nghỉ lễ #" + holidayId, HttpStatus.NOT_FOUND));

        AuditContext.setOldValue(toHolidayView(holiday));
        AuditContext.setTargetId(holidayId);

        clinicHolidayRepository.delete(holiday);
        return Map.of("holidayId", holidayId, "deleted", true);
    }

    // ==================== 4. Ghế nha khoa (FR-12, FR-35) ====================

    @Transactional(readOnly = true)
    public List<ChairAdminView> listChairs() {
        return dentalChairRepository.findAllByOrderByChairIdAsc().stream()
                .map(this::toChairView)
                .toList();
    }

    @Transactional
    @Auditable(action = "CHAIR_CREATE", entity = "dental_chair")
    public ChairAdminView createChair(UpsertChairRequest req) {
        String name = req.getChairName().trim();
        if (dentalChairRepository.findByChairNameIgnoreCase(name).isPresent()) {
            throw new BusinessException("CHAIR_DUPLICATE_NAME", "Tên ghế nha '" + name + "' đã tồn tại.", HttpStatus.CONFLICT);
        }
        DentalChair saved = dentalChairRepository.saveAndFlush(DentalChair.builder()
                .chairName(name)
                .status(req.getStatus().trim().toUpperCase(Locale.ROOT))
                .build());
        AuditContext.setTargetId(saved.getChairId());
        return toChairView(saved);
    }

    @Transactional
    @Auditable(action = "CHAIR_UPDATE", entity = "dental_chair", targetIdParam = "chairId")
    public ChairAdminView updateChair(Long chairId, UpsertChairRequest req) {
        DentalChair chair = dentalChairRepository.findById(chairId)
                .orElseThrow(() -> new BusinessException("CHAIR_NOT_FOUND", "Không tìm thấy ghế nha #" + chairId, HttpStatus.NOT_FOUND));

        String name = req.getChairName().trim();
        dentalChairRepository.findByChairNameIgnoreCase(name)
                .filter(other -> !other.getChairId().equals(chairId))
                .ifPresent(other -> {
                    throw new BusinessException("CHAIR_DUPLICATE_NAME", "Tên ghế nha '" + name + "' đã tồn tại.", HttpStatus.CONFLICT);
                });

        AuditContext.setOldValue(toChairView(chair));
        AuditContext.setTargetId(chairId);

        chair.setChairName(name);
        chair.setStatus(req.getStatus().trim().toUpperCase(Locale.ROOT));
        chair = dentalChairRepository.saveAndFlush(chair);
        return toChairView(chair);
    }

    // ==================== Helpers ====================

    private void validateCareScenarioExists(Long scenarioId) {
        if (scenarioId == null) {
            return;
        }
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM care_scenario WHERE scenario_id = ?", Integer.class, scenarioId);
        if (count == null || count == 0) {
            throw new BusinessException("CARE_SCENARIO_NOT_FOUND", "Không tìm thấy kịch bản CSKH #" + scenarioId, HttpStatus.BAD_REQUEST);
        }
    }

    private boolean isSecretKey(String key) {
        if (key == null) return false;
        String lower = key.toLowerCase(Locale.ROOT);
        return FORBIDDEN_SECRET_PATTERNS.stream().anyMatch(lower::contains);
    }

    private void validateConfigValue(String key, JsonNode value) {
        switch (key) {
            case "clinic_open_time", "clinic_close_time" -> parseTime(value, key);
            case "chair_buffer_minutes" -> requirePositiveInt(value, key, 1, 60);
            case "new_patient_buffer_minutes" -> requirePositiveInt(value, key, 0, 120);
            case "booking_min_lead_hours" -> requirePositiveInt(value, key, 0, 72);
            case "booking_max_lead_days" -> requirePositiveInt(value, key, 1, 365);
            case "customer_change_min_hours" -> requirePositiveInt(value, key, 0, 72);
            case "late_noshow_minutes" -> requirePositiveInt(value, key, 1, 180);
            case "blacklist_threshold" -> requirePositiveInt(value, key, 1, 20);
            case "blacklist_window_months" -> requirePositiveInt(value, key, 1, 60);
            case "care_sla_hours", "sla_working_hours" -> requirePositiveInt(value, key, 1, 720);
            default -> {
                // Các tham số cấu hình chung khác (VD: template ID Zalo, brandname, hotline) chấp nhận giá trị JSON hợp lệ
            }
        }
    }

    private LocalTime parseTime(JsonNode node, String key) {
        if (node == null || !node.isTextual()) {
            throw new BusinessException("INVALID_CONFIG_VALUE", "Cấu hình '" + key + "' phải là chuỗi giờ HH:mm.", HttpStatus.BAD_REQUEST);
        }
        try {
            return LocalTime.parse(node.asText().trim());
        } catch (Exception ex) {
            throw new BusinessException("INVALID_CONFIG_VALUE", "Cấu hình '" + key + "' không đúng định dạng HH:mm.", HttpStatus.BAD_REQUEST);
        }
    }

    private void requirePositiveInt(JsonNode node, String key, int min, int max) {
        if (node == null || !node.isIntegralNumber()) {
            throw new BusinessException("INVALID_CONFIG_VALUE", "Cấu hình '" + key + "' phải là số nguyên.", HttpStatus.BAD_REQUEST);
        }
        int v = node.asInt();
        if (v < min || v > max) {
            throw new BusinessException(
                    "INVALID_CONFIG_VALUE",
                    "Cấu hình '" + key + "' phải nằm trong khoảng từ " + min + " đến " + max + ".",
                    HttpStatus.BAD_REQUEST
            );
        }
    }

    private ServiceAdminView toServiceView(ServiceEntity s) {
        return ServiceAdminView.builder()
                .serviceId(s.getServiceId())
                .name(s.getName())
                .duration(s.getDuration())
                .price(s.getPrice())
                .careScenarioId(s.getCareScenarioId())
                .followupCycleDays(s.getFollowupCycleDays())
                .isActive(s.getIsActive())
                .build();
    }

    private ClinicConfigView toConfigView(ClinicConfig c) {
        return ClinicConfigView.builder()
                .configKey(c.getConfigKey())
                .configValue(c.getConfigValue())
                .configGroup(c.getConfigGroup())
                .updatedBy(c.getUpdatedBy() != null ? c.getUpdatedBy().getStaffId() : null)
                .build();
    }

    private HolidayView toHolidayView(ClinicHoliday h) {
        return HolidayView.builder()
                .holidayId(h.getHolidayId())
                .holidayDate(h.getHolidayDate())
                .name(h.getName())
                .build();
    }

    private ChairAdminView toChairView(DentalChair c) {
        return ChairAdminView.builder()
                .chairId(c.getChairId())
                .chairName(c.getChairName())
                .status(c.getStatus())
                .build();
    }
}

