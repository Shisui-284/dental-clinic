/**
 * Cấu hình runtime cho frontend 7.2.
 * - mode = "mock": dùng MockAdapter (dữ liệu mẫu, không cần backend) — mặc định khi chạy cục bộ chưa cấu hình env.js.
 * - mode = "live": gọi REST API thật theo 5.3 tại apiBase — tự động bật khi deploy online có env.js (API_BASE_URL).
 * Đổi trong UI: nút "Mock API / Live API" ở góc dưới phải (lưu localStorage).
 */
const KEY = "qldapm_frontend_72";

const RUNTIME = (typeof window !== "undefined" && window.__CHIA_CONFIG__) || {};
const RUNTIME_API = String(RUNTIME.apiBase || "").trim().replace(/\/+$/, "");
const IS_LOCAL_HOST =
  typeof location !== "undefined" &&
  (location.hostname === "localhost" || location.hostname === "127.0.0.1" || location.hostname === "");

const DEFAULTS = {
  mode: RUNTIME_API && !IS_LOCAL_HOST ? (RUNTIME.mode === "mock" ? "mock" : "live") : "mock",
  apiBase: RUNTIME_API && !IS_LOCAL_HOST ? RUNTIME_API : "http://localhost:8080",
  clinicName: "Phòng khám nha khoa CHIA",
  hotline: "1900 1234",
};

function isLocalApiUrl(url) {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(String(url || "").trim());
}

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const saved = JSON.parse(raw);
    const merged = { ...DEFAULTS, ...saved };
    // Khi đã deploy lên tên miền thật và cấu hình API_BASE_URL, tự bỏ cấu hình localhost cũ lưu trong trình duyệt
    if (!IS_LOCAL_HOST && RUNTIME_API && isLocalApiUrl(merged.apiBase)) {
      merged.apiBase = RUNTIME_API;
      merged.mode = RUNTIME.mode === "mock" ? "mock" : "live";
    }
    return merged;
  } catch {
    return { ...DEFAULTS };
  }
}

export const config = read();

/**
 * Ghi đè tạm thời bằng query string (không lưu localStorage) — tiện khi nối thử backend 7.1:
 *   http://localhost:5173/?mode=live&api=http://localhost:8080#/k1
 * Bỏ query string là quay lại cấu hình đã lưu.
 */
try {
  const q = new URLSearchParams(location.search);
  const api = q.get("api");
  const mode = q.get("mode");
  if (api) config.apiBase = api.trim().replace(/\/+$/, "");
  if (mode === "live" || mode === "mock") config.mode = mode;
} catch { /* ignore */ }

export function updateConfig(patch) {
  Object.assign(config, patch);
  try {
    localStorage.setItem(KEY, JSON.stringify(config));
  } catch {
    /* ignore */
  }
}

export const isMock = () => config.mode !== "live";
export const hotline = () => config.hotline;
