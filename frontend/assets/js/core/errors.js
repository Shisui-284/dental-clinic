/**
 * Ánh xạ tập trung toàn bộ mã lỗi nghiệp vụ từ Backend sang thông điệp tiếng Việt chuẩn
 * theo mục 5.2 (§12.3) và API Contract 5.3 (§5.3.3d).
 */
import { hotline } from "../config.js";

/**
 * Chuẩn hóa lỗi API -> { message, uiKind, action, details }
 * uiKind: "inline" | "warn" | "danger" | "page403" | "session401" | "network"
 */
export function mapApiError(status, code, serverMessage, payload = {}) {
  const hl = payload?.data?.hotline || hotline() || "1900 1234";
  const data = payload?.data && typeof payload.data === "object" ? payload.data : {};
  const c = String(code || "").toUpperCase();

  if (status === 0 || c === "NETWORK" || c === "TIMEOUT") {
    return {
      code: c || "NETWORK",
      message: "Không kết nối được. Dữ liệu bạn nhập vẫn được giữ. Thử lại.",
      uiKind: "network",
      action: "retry",
      details: data,
    };
  }

  switch (c) {
    case "AUTH_INVALID_CREDENTIALS":
      return {
        code: c,
        message: "Tên đăng nhập hoặc mật khẩu không chính xác.",
        uiKind: "danger",
        action: null,
        details: data,
      };
    case "AUTH_ACCOUNT_LOCKED":
      return {
        code: c,
        message: "Tài khoản nhân sự đã bị khóa. Vui lòng liên hệ Quản lý phòng khám.",
        uiKind: "danger",
        action: null,
        details: data,
      };
    case "UNAUTHORIZED":
      return {
        code: c,
        message: "Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại để tiếp tục (dữ liệu đang nhập vẫn được giữ).",
        uiKind: "session401",
        action: "relogin",
        details: data,
      };
    case "OTP_INVALID": {
      const rem = data.remainingRetries;
      const msg = typeof rem === "number" && rem > 0
        ? `Mã OTP không đúng. Bạn còn ${rem} lần thử.`
        : (serverMessage || "Mã OTP không đúng.");
      return { code: c, message: msg, uiKind: "inline", action: null, details: data };
    }
    case "OTP_EXPIRED":
      return {
        code: c,
        message: serverMessage || "Mã đã hết hạn. Vui lòng gửi lại mã mới.",
        uiKind: "inline",
        action: "resendOtp",
        details: data,
      };
    case "OTP_LOCKED":
      return {
        code: c,
        message: `Tạm khóa xác thực 30 phút. Gọi ${hl} nếu cần.`,
        uiKind: "danger",
        action: "callHotline",
        details: { ...data, hotline: hl },
      };
    case "OTP_RESEND_COOLDOWN":
    case "OTP_RATE_LIMITED": {
      const sec = data.retryAfterSeconds;
      return {
        code: c,
        message: sec ? `Vui lòng chờ ${sec} giây trước khi thử lại.` : (serverMessage || "Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau."),
        uiKind: "warn",
        action: null,
        details: data,
      };
    }
    case "CUSTOMER_BLACKLISTED":
      return {
        code: c,
        message: `Số điện thoại này cần đặt lịch qua lễ tân. Vui lòng gọi ${hl}.`,
        uiKind: "warn",
        action: "callHotline",
        details: { ...data, hotline: hl },
      };
    case "APPT_SLOT_CONFLICT":
    case "SLOT_TAKEN":
      return {
        code: "APPT_SLOT_CONFLICT",
        message: "Khung giờ vừa được người khác giữ. Vui lòng chọn giờ khác.",
        uiKind: "danger",
        action: "backToK4",
        details: data,
      };
    case "APPT_CHANGE_WINDOW_VIOLATION":
      return {
        code: c,
        message: `Chỉ có thể tự đổi/hủy trước giờ hẹn 4 giờ. Vui lòng gọi ${hl}.`,
        uiKind: "warn",
        action: "callHotline",
        details: { ...data, hotline: hl },
      };
    case "APPT_HOLD_EXPIRED":
      return {
        code: c,
        message: "Lịch chờ xác nhận đã hết hạn giữ chỗ và tự động hủy. Vui lòng liên hệ khách đặt lại.",
        uiKind: "danger",
        action: null,
        details: data,
      };
    case "APPT_DOCTOR_ON_LEAVE":
      return {
        code: c,
        message: "Bác sĩ vừa có lịch nghỉ. Vui lòng liên hệ khách để đổi lịch.",
        uiKind: "danger",
        action: null,
        details: data,
      };
    case "TREATMENT_RECORD_LOCKED":
      return {
        code: c,
        message: "Hồ sơ điều trị đã khóa sau khi buổi khám hoàn tất, không thể chỉnh sửa.",
        uiKind: "danger",
        action: null,
        details: data,
      };
    case "MEDICAL_ALERT_UNACKNOWLEDGED":
      return {
        code: c,
        message: "Bắt buộc tích xác nhận 'Đã đọc cảnh báo đỏ tiền sử y tế' trước khi hoàn tất khám.",
        uiKind: "danger",
        action: null,
        details: data,
      };
    case "ACCESS_DENIED_SCOPE":
      return {
        code: c,
        message: "Bạn không có quyền xem nội dung này.",
        uiKind: "page403",
        action: "goDashboard",
        details: data,
      };
    case "CANNOT_LOCK_SELF":
      return { code: c, message: "Không thể tự khóa tài khoản của chính mình.", uiKind: "warn", action: null, details: data };
    case "CANNOT_DEMOTE_SELF":
      return { code: c, message: "Không thể tự hạ vai trò Quản lý của chính mình.", uiKind: "warn", action: null, details: data };
    case "LAST_MANAGER_PROTECTED":
      return { code: c, message: "Không thể khóa hoặc hạ quyền tài khoản Quản lý đang hoạt động cuối cùng.", uiKind: "warn", action: null, details: data };
    case "SECRET_CONFIG_FORBIDDEN":
      return { code: c, message: "Không được lưu khóa bí mật vào cấu hình ứng dụng. Vui lòng dùng biến môi trường.", uiKind: "danger", action: null, details: data };
    case "INVALID_CONFIG_VALUE":
      return { code: c, message: serverMessage || "Giá trị cấu hình không hợp lệ.", uiKind: "danger", action: null, details: data };
    case "VALIDATION_ERROR":
      return { code: c, message: serverMessage || "Vui lòng kiểm tra lại dữ liệu nhập.", uiKind: "inline", action: null, details: { fieldErrors: payload?.fieldErrors || [] } };
    default:
      if (status === 401) {
        return {
          code: "UNAUTHORIZED",
          message: "Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại.",
          uiKind: "session401",
          action: "relogin",
          details: data,
        };
      }
      if (status === 403) {
        return {
          code: c || "ACCESS_DENIED_SCOPE",
          message: serverMessage || "Bạn không có quyền xem nội dung này.",
          uiKind: "page403",
          action: "goDashboard",
          details: data,
        };
      }
      return {
        code: c || `HTTP_${status || 500}`,
        message: serverMessage || `Yêu cầu không thành công (HTTP ${status || "ERR"}).`,
        uiKind: "danger",
        action: null,
        details: data,
      };
  }
}

