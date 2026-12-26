/** HTTP client (Fetch): tự chọn Mock/Live, gắn JWT, ánh xạ mã lỗi 5.2, xử lý mất mạng & hết phiên 401 giữ nguyên form. */
import { config, isMock } from "../config.js";
import { mockRequest } from "./mock.js";
import { session } from "./session.js";
import { mapApiError } from "./errors.js";

export class ApiError extends Error {
  constructor(status, code, message, details, uiKind = "danger", action = null) {
    super(message || "Đã có lỗi xảy ra.");
    this.name = "ApiError";
    this.status = status || 0;
    this.code = code || "UNKNOWN";
    this.details = details;
    this.uiKind = uiKind;
    this.action = action;
  }
}

// 65 giây để chịu được thời gian đánh thức (cold start ~30-50s) của Render Free tier
const TIMEOUT_MS = 65000;

/** Hook cho app.js đăng ký modal đăng nhập lại khi gặp 401 & banner mất mạng. */
let onUnauthorizedHandler = null;
let onNetworkErrorHandler = null;

export function registerHttpHandlers({ onUnauthorized, onNetworkError } = {}) {
  if (onUnauthorized) onUnauthorizedHandler = onUnauthorized;
  if (onNetworkError) onNetworkErrorHandler = onNetworkError;
}

function buildUrl(path, query) {
  const base = String(config.apiBase || "").replace(/\/+$/, "");
  const url = base + path;
  const q = query instanceof URLSearchParams ? query : new URLSearchParams(query || {});
  const s = q.toString();
  return s ? `${url}?${s}` : url;
}

/** Token theo cổng: khách hàng dùng Customer JWT, nhân sự dùng Staff JWT (5.3 §a). */
function authToken(path, override) {
  if (override === "staff") return session.staff?.token || null;
  if (override === "customer") return session.customer?.token || null;
  if (path.startsWith("/api/v1/customer/")) {
    return session.customer?.token || null;
  }
  if (
    path.startsWith("/api/v1/staff/") ||
    path.startsWith("/api/v1/manager/") ||
    path.startsWith("/api/v1/doctor/") ||
    path.startsWith("/api/v1/auth/staff/logout") ||
    path.startsWith("/api/v1/auth/staff/profile") ||
    path.startsWith("/api/v1/auth/staff/change-password") ||
    path.startsWith("/api/v1/auth/me")
  ) {
    return session.staff?.token || session.customer?.token || null;
  }
  return null;
}

function portalOfPath(path) {
  if (path.startsWith("/api/v1/customer/")) return "customer";
  if (
    path.startsWith("/api/v1/staff/") ||
    path.startsWith("/api/v1/manager/") ||
    path.startsWith("/api/v1/doctor/") ||
    path.startsWith("/api/v1/auth/staff/")
  ) {
    return "staff";
  }
  return null;
}

/** Bóc Response Envelope { success, code, message, data, fieldErrors } của backend. */
function unwrapEnvelope(payload) {
  if (
    payload &&
    typeof payload === "object" &&
    !Array.isArray(payload) &&
    Object.prototype.hasOwnProperty.call(payload, "success")
  ) {
    if (!payload.success) {
      const mapped = mapApiError(400, payload.code, payload.message, payload);
      throw new ApiError(400, mapped.code, mapped.message, mapped.details, mapped.uiKind, mapped.action);
    }
    return payload.data;
  }
  return payload;
}

function clearNetworkBanner() {
  const existing = document.getElementById("global-net-banner");
  if (existing) existing.remove();
}

export async function request(method, path, opts = {}) {
  const { body, query, auth, _retried } = opts;
  if (isMock()) {
    try {
      return await mockRequest(method, path, { body, query });
    } catch (e) {
      if (e instanceof ApiError) {
        const mapped = mapApiError(e.status, e.code, e.message, { data: e.details });
        throw new ApiError(e.status, mapped.code, mapped.message, mapped.details, mapped.uiKind, mapped.action);
      }
      throw e;
    }
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res;
  try {
    const token = authToken(path, auth);
    res = await fetch(buildUrl(path, query), {
      method,
      headers: {
        Accept: "application/json, text/calendar, text/csv, text/plain, */*",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    clearNetworkBanner();
  } catch (e) {
    const aborted = e?.name === "AbortError";
    const mapped = mapApiError(0, aborted ? "TIMEOUT" : "NETWORK", null, {});
    if (typeof onNetworkErrorHandler === "function") {
      onNetworkErrorHandler({ message: mapped.message });
    }
    throw new ApiError(0, mapped.code, mapped.message, e, mapped.uiKind, mapped.action);
  } finally {
    clearTimeout(timer);
  }

  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const payload = isJson ? await res.json().catch(() => null) : await res.text();

  if (!res.ok) {
    const p = payload && typeof payload === "object" ? payload : {};
    const portal = portalOfPath(path);

    // Xử lý hết phiên 401: mở modal đăng nhập lại không làm mất dữ liệu form, sau đó thử lại request
    if (res.status === 401 && !_retried && portal && path !== "/api/v1/auth/staff/login" && typeof onUnauthorizedHandler === "function") {
      const recovered = await onUnauthorizedHandler(portal);
      if (recovered) {
        return request(method, path, { ...opts, _retried: true });
      }
    }

    const mapped = mapApiError(res.status, p.code || `HTTP_${res.status}`, p.message, p);
    throw new ApiError(res.status, mapped.code, mapped.message, { ...mapped.details, raw: p }, mapped.uiKind, mapped.action);
  }
  return unwrapEnvelope(payload);
}

export const get = (path, query, opts = {}) => request("GET", path, { query, ...opts });
export const post = (path, body, query, opts = {}) => request("POST", path, { body, query, ...opts });
export const put = (path, body, opts = {}) => request("PUT", path, { body, ...opts });
export const patch = (path, body, opts = {}) => request("PATCH", path, { body, ...opts });
export const del = (path, opts = {}) => request("DELETE", path, { ...opts });
