/**
 * Cấu hình runtime cho Frontend khi deploy lên Vercel / Static Hosting.
 * - Khi deploy Vercel: đặt biến môi trường API_BASE_URL (VD: https://chia-dental-backend.onrender.com),
 *   script scripts/build-env.mjs sẽ tự động sinh file này lúc build.
 * - Hoặc có thể điền trực tiếp apiBase vào đây rồi push lên GitHub.
 */
window.__CHIA_CONFIG__ = {
  apiBase: "",
  mode: "live",
};

