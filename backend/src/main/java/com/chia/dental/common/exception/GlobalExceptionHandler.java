package com.chia.dental.common.exception;

import com.chia.dental.common.response.ApiResponse;
import com.chia.dental.common.response.FieldErrorDetail;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.List;
import java.util.Map;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(BusinessException.class)
    public ResponseEntity<ApiResponse<Map<String, Object>>> handleBusinessException(BusinessException ex) {
        ApiResponse<Map<String, Object>> body = ex.getDetails() != null && !ex.getDetails().isEmpty()
                ? ApiResponse.errorWithData(ex.getCode(), ex.getMessage(), ex.getDetails())
                : ApiResponse.error(ex.getCode(), ex.getMessage());
        return ResponseEntity.status(ex.getStatus()).body(body);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Void>> handleValidation(MethodArgumentNotValidException ex) {
        List<FieldErrorDetail> errors = ex.getBindingResult().getAllErrors().stream()
                .map(err -> new FieldErrorDetail(
                        err instanceof FieldError fe ? fe.getField() : err.getObjectName(),
                        err.getDefaultMessage()))
                .toList();
        return ResponseEntity.badRequest()
                .body(ApiResponse.error("VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ", errors));
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiResponse<Void>> handleNotReadable(HttpMessageNotReadableException ex) {
        log.debug("Invalid request body: {}", ex.getMessage());
        return ResponseEntity.badRequest()
                .body(ApiResponse.error("INVALID_REQUEST_BODY", "Định dạng dữ liệu JSON không hợp lệ."));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ApiResponse<Void>> handleDataIntegrity(DataIntegrityViolationException ex) {
        String msg = ex.getMostSpecificCause() != null ? ex.getMostSpecificCause().getMessage() : ex.getMessage();
        if (msg != null && (msg.contains("ex_appt_staff_no_overlap") || msg.contains("ex_appt_chair_no_overlap"))) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(ApiResponse.error("APPT_SLOT_CONFLICT", "Khung giờ vừa được người khác giữ. Vui lòng chọn giờ khác."));
        }
        if (msg != null && msg.contains("uq_staff_account_")) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(ApiResponse.error("STAFF_DUPLICATE_FIELD", "Tên đăng nhập, email hoặc số điện thoại nhân sự đã tồn tại."));
        }
        if (msg != null && msg.contains("uq_service_name")) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(ApiResponse.error("SERVICE_DUPLICATE_NAME", "Tên dịch vụ đã tồn tại."));
        }
        if (msg != null && msg.contains("uq_clinic_holiday_holiday_date")) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(ApiResponse.error("HOLIDAY_DUPLICATE_DATE", "Ngày nghỉ lễ này đã được cấu hình."));
        }
        if (msg != null && msg.contains("uq_dental_chair_name")) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(ApiResponse.error("CHAIR_DUPLICATE_NAME", "Tên ghế nha đã tồn tại."));
        }
        if (msg != null && msg.contains("trg_treatment_record_lock")) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(ApiResponse.error("TREATMENT_RECORD_LOCKED", "Không thể chỉnh sửa hồ sơ điều trị sau khi lịch hẹn đã hoàn tất."));
        }
        log.error("DataIntegrityViolationException: {}", msg, ex);
        // Không tiết lộ chi tiết SQL/schema nội bộ ra response (9.1 Bảo mật)
        return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(ApiResponse.error("DATA_INTEGRITY_ERROR", "Dữ liệu không hợp lệ hoặc vi phạm ràng buộc toàn vẹn."));
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ApiResponse<Void>> handleAccessDenied(AccessDeniedException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(ApiResponse.error("ACCESS_DENIED_SCOPE", "Bạn không có quyền thực hiện thao tác này."));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleGeneral(Exception ex) {
        log.error("Unhandled exception", ex);
        // Ẩn chi tiết exception/stack nội bộ khỏi người dùng cuối (9.1 Bảo mật)
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ApiResponse.error("INTERNAL_ERROR", "Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau."));
    }
}
