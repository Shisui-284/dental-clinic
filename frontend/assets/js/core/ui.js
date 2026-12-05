/** Bộ component & helper UI dùng chung chuẩn mục 5.2 (StatusChip, AlertBanner, EmptyState, ErrorState, Skeleton, ConfirmSheet, Drawer, Toast). */
import { dateKey } from "./format.js";

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function qs(sel, root = document) {
  return root.querySelector(sel);
}

export function qsa(sel, root = document) {
  return Array.from(root.querySelectorAll(sel));
}

export function on(root, evt, sel, fn) {
  root.addEventListener(evt, (e) => {
    const t = e.target.closest(sel);
    if (t && root.contains(t)) fn(e, t);
  });
}

export function toast(message, kind = "") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const icon = kind === "ok" ? "✔ " : kind === "err" ? "⚠ " : kind === "warn" ? "ℹ " : "";
  const n = el(`<div class="toast ${kind}" role="status">${icon}${esc(message)}</div>`);
  root.appendChild(n);
  setTimeout(() => {
    n.style.opacity = "0";
    n.style.transition = "opacity .2s";
    setTimeout(() => n.remove(), 220);
  }, 3400);
}

/** AlertBanner chuẩn 5.2: info | warn | danger | ok | medical-red */
export function alertBanner({ kind = "info", title = "", text = "", actionHtml = "" } = {}) {
  const ico = kind === "danger" || kind === "medical-red" ? "⚠" : kind === "warn" ? "!" : kind === "ok" ? "✔" : "ℹ";
  return `<div class="banner ${esc(kind)}" role="${kind === "danger" || kind === "medical-red" ? "alert" : "status"}">
    <span class="b-ico" aria-hidden="true">${ico}</span>
    <div class="grow">
      ${title ? `<b>${esc(title)}</b> ` : ""}${esc(text)}
      ${actionHtml ? `<div style="margin-top:8px">${actionHtml}</div>` : ""}
    </div>
  </div>`;
}

/** Cảnh báo đỏ tiền sử y tế — không có nút đóng (5.2 §12.1) */
export function medicalAlertBanner(medicalHistory) {
  if (!medicalHistory) return "";
  return `<div class="banner medical-red" role="alert" aria-live="assertive">
    <span class="b-ico" aria-hidden="true">🚨</span>
    <div class="grow">
      <b>CẢNH BÁO ĐỎ TIỀN SỬ Y TẾ (Không thể đóng):</b>
      <div style="margin-top:4px;font-weight:600">${esc(medicalHistory)}</div>
    </div>
  </div>`;
}

/** EmptyState có biểu tượng, giải thích và nút CTA (5.2 UX #9 & §12.4) */
export function emptyState({ icon = "📋", title = "Chưa có dữ liệu", text = "", ctaLabel = "", ctaHref = "", ctaAttr = "" } = {}) {
  let cta = "";
  if (ctaLabel) {
    cta = ctaHref
      ? `<div style="margin-top:12px"><a class="btn primary sm" href="${esc(ctaHref)}">${esc(ctaLabel)}</a></div>`
      : `<div style="margin-top:12px"><button type="button" class="btn primary sm" ${ctaAttr}>${esc(ctaLabel)}</button></div>`;
  }
  return `<div class="empty">
    <div class="empty-ico" aria-hidden="true">${icon}</div>
    <b>${esc(title)}</b>
    ${text ? `<div class="small muted">${esc(text)}</div>` : ""}
    ${cta}
  </div>`;
}

/** ErrorState đầu trang kèm nút Thử lại, không xóa form (5.2 §12.1) */
export function errorState({ message = "Không tải được dữ liệu. Vui lòng thử lại.", retryAttr = "data-retry" } = {}) {
  return `<div class="banner danger" role="alert">
    <span class="b-ico" aria-hidden="true">⚠</span>
    <div class="grow">${esc(message)}</div>
    <button type="button" class="btn sm" ${retryAttr}>Thử lại</button>
  </div>`;
}

/** Hiển thị lỗi nhập liệu inline ngay dưới ô nhập (5.2 §12.1) */
export function setFieldError(input, message) {
  if (!input) return;
  input.classList.add("invalid");
  const field = input.closest(".field") || input.parentElement;
  if (!field) return;
  let errEl = field.querySelector(".err[data-inline-err]");
  if (!errEl) {
    errEl = document.createElement("div");
    errEl.className = "err";
    errEl.dataset.inlineErr = "";
    field.appendChild(errEl);
  }
  errEl.textContent = message;
  errEl.classList.remove("hidden");
}

export function clearFieldErrors(root) {
  if (!root) return;
  root.querySelectorAll(".invalid").forEach((n) => n.classList.remove("invalid"));
  root.querySelectorAll(".err[data-inline-err]").forEach((n) => n.remove());
}

/** Modal tùy biến, trả Promise resolve khi đóng. actions: [{label, value, kind}] */
export function modal({ title, body = "", actions = [{ label: "Đóng", value: null }], width }) {
  return new Promise((resolve) => {
    const root = document.getElementById("modal-root");
    const wrap = el(`
      <div class="modal-wrap">
        <div class="modal" role="dialog" aria-modal="true" ${width ? `style="width:${width}px"` : ""}>
          <h3>${esc(title || "")}</h3>
          <div class="modal-body">${body}</div>
          <div class="foot"></div>
        </div>
      </div>`);
    const foot = wrap.querySelector(".foot");
    actions.forEach((a) => {
      const b = el(`<button type="button" class="btn ${a.kind || ""}">${esc(a.label)}</button>`);
      b.onclick = () => {
        close();
        resolve(a.value);
      };
      foot.appendChild(b);
    });
    function close() {
      wrap.remove();
      document.removeEventListener("keydown", onKey);
    }
    function onKey(e) { if (e.key === "Escape") { close(); resolve(null); } }
    document.addEventListener("keydown", onKey);
    wrap.addEventListener("click", (e) => { if (e.target === wrap) { close(); resolve(null); } });
    root.appendChild(wrap);
  });
}

/** Hộp xác nhận hành động phá hủy / quan trọng — ConfirmSheet chuẩn 5.2 §12.4 */
export function confirmDanger({
  title,
  text,
  consequence = "",
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy bỏ",
  confirmKind = "danger",
  requireReason = false,
  reasonLabel = "Lý do",
  reasonPlaceholder = "Nhập lý do cụ thể...",
} = {}) {
  return new Promise((resolve) => {
    const body = `
      <p class="muted" style="margin-bottom:10px">${esc(text || "")}</p>
      ${consequence ? `<div class="banner warn small" style="margin-bottom:12px"><span class="b-ico">!</span><div>${esc(consequence)}</div></div>` : ""}
      ${requireReason ? `<label class="field"><span class="lbl">${esc(reasonLabel)} <span class="req">*</span></span>
        <textarea data-reason placeholder="${esc(reasonPlaceholder)}"></textarea>
        <div class="err hidden" data-err>Bắt buộc nhập lý do trước khi thực hiện.</div></label>` : ""}`;
    const root = document.getElementById("modal-root");
    const wrap = el(`
      <div class="modal-wrap"><div class="modal" role="dialog" aria-modal="true">
        <h3>${esc(title)}</h3>${body}
        <div class="foot">
          <button type="button" class="btn" data-cancel>${esc(cancelLabel)}</button>
          <button type="button" class="btn ${esc(confirmKind)}" data-ok>${esc(confirmLabel)}</button>
        </div>
      </div></div>`);
    const ta = wrap.querySelector("[data-reason]");
    const err = wrap.querySelector("[data-err]");
    const close = (val) => {
      wrap.remove();
      document.removeEventListener("keydown", onKey);
      resolve(val);
    };
    function onKey(e) { if (e.key === "Escape") close(null); }
    document.addEventListener("keydown", onKey);
    wrap.addEventListener("click", (e) => { if (e.target === wrap) close(null); });
    wrap.querySelector("[data-cancel]").onclick = () => close(null);
    wrap.querySelector("[data-ok]").onclick = () => {
      if (requireReason && !ta.value.trim()) {
        err.classList.remove("hidden");
        ta.classList.add("invalid");
        ta.focus();
        return;
      }
      close(requireReason ? ta.value.trim() : true);
    };
    if (ta) setTimeout(() => ta.focus(), 30);
    root.appendChild(wrap);
  });
}

/** Alias đặt tên chuẩn theo tài liệu 5.2 (ConfirmSheet) */
export const confirmSheet = confirmDanger;

export function drawer({ title, sub = "", body = "", footer = "", onClose = null }) {
  const root = document.getElementById("modal-root");
  const wrap = el(`
    <div class="drawer-wrap">
      <aside class="drawer" role="dialog" aria-modal="true">
        <div class="drawer-head">
          <div class="grow"><h3>${title}</h3>${sub ? `<div class="small muted">${sub}</div>` : ""}</div>
          <button type="button" class="btn sm" data-close>Đóng</button>
        </div>
        <div class="drawer-body">${body}</div>
        ${footer ? `<div class="drawer-foot">${footer}</div>` : ""}
      </aside>
    </div>`);
  const close = () => {
    wrap.remove();
    document.removeEventListener("keydown", onKey);
    if (typeof onClose === "function") onClose();
  };
  function onKey(e) { if (e.key === "Escape") close(); }
  document.addEventListener("keydown", onKey);
  wrap.addEventListener("click", (e) => { if (e.target === wrap) close(); });
  wrap.querySelector("[data-close]").onclick = close;
  root.appendChild(wrap);
  return { root: wrap, close };
}

export function skeleton(rows = 4) {
  return `<div class="stack" aria-busy="true" aria-label="Đang tải dữ liệu">${Array.from({ length: rows }, (_, i) => `<div class="skel" style="height:${i === 0 ? 22 : 16}px;width:${i % 2 ? 65 : 92}%"></div>`).join("")}</div>`;
}

/** Đăng ký ticker dùng chung, tự hủy khi rời màn. */
export function ticker(fn, ms = 1000) {
  const id = setInterval(fn, ms);
  return () => clearInterval(id);
}

export function todayKey(d = new Date()) {
  return dateKey(d);
}

export function readJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

export function writeJSON(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ }
}

/** Lưu/khôi phục bản nháp form (dùng khi rớt mạng hoặc hết phiên 401 — 5.2 UX #4) */
const DRAFT_PREFIX = "qldapm_form_draft_";
export function saveFormDraft(key, data) {
  try { sessionStorage.setItem(DRAFT_PREFIX + key, JSON.stringify(data)); } catch { /* ignore */ }
}
export function restoreFormDraft(key, fallback = null) {
  try {
    const raw = sessionStorage.getItem(DRAFT_PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
export function clearFormDraft(key) {
  try { sessionStorage.removeItem(DRAFT_PREFIX + key); } catch { /* ignore */ }
}

/** Phân trang dùng chung: bind click vào [data-page="prev|next"] ở mount của màn. */
export function pager({ total = 0, page = 0, size = 20 } = {}) {
  const per = Number(size) || 20;
  const pages = Math.max(1, Math.ceil((Number(total) || 0) / per));
  if (pages <= 1) return "";
  const cur = Math.min(Math.max(Number(page) || 0, 0), pages - 1);
  return `<div class="row" style="margin-top:12px;gap:8px">
    <button type="button" class="btn sm" data-page="prev" ${cur <= 0 ? "disabled" : ""}>&lsaquo; Trước</button>
    <span class="small muted">Trang ${cur + 1}/${pages} · ${total} bản ghi</span>
    <button type="button" class="btn sm" data-page="next" ${cur >= pages - 1 ? "disabled" : ""}>Sau &rsaquo;</button>
  </div>`;
}
