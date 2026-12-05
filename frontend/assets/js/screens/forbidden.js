/** Trang 403 — Không có quyền truy cập (chuẩn mục 5.2 §4.3 & §12.1, không lộ dữ liệu khi sửa URL deep link). */
import { session } from "../core/session.js";
import { esc } from "../core/ui.js";
import { ico } from "../core/icons.js";

export function renderForbiddenMarkup({ reason = "Bạn không có quyền xem nội dung này.", backHref, backLabel } = {}) {
  const isStaff = !!session.staff;
  const href = backHref || (isStaff ? "#/n2" : "#/k7");
  const label = backLabel || (isStaff ? "Về dashboard" : "Về lịch hẹn của tôi");
  return `
    <div class="err403" role="alert">
      <div class="code403" aria-hidden="true">${ico("shieldLock", 30)}</div>
      <div class="badge" style="margin-bottom:10px;background:var(--danger-50);color:var(--danger);border-color:#FECACA">HTTP 403 · ACCESS DENIED</div>
      <h2 style="margin-bottom:8px">Không có quyền truy cập</h2>
      <p class="muted">${esc(reason)}</p>
      <p class="small muted">Hệ thống kiểm soát quyền truy cập theo vai trò (RBAC) và phạm vi dữ liệu phía máy chủ.</p>
      <div class="row center" style="margin-top:22px;gap:10px;flex-wrap:wrap">
        <a class="btn primary" href="${esc(href)}">${ico("arrowLeft", 15)} ${esc(label)}</a>
        ${!isStaff ? `<a class="btn" href="#/k1">Đặt lịch khám</a>` : ""}
      </div>
    </div>`;
}

export default {
  id: "forbidden",
  title: "403 — Không có quyền truy cập",
  staff: false,
  async render(ctx) {
    const reason = ctx.params?.get("reason") || "Bạn không có quyền xem nội dung này.";
    return renderForbiddenMarkup({ reason });
  },
  mount() {
    return null;
  },
};
