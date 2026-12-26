/** Bootstrap ứng dụng 9.2: Router + RBAC Route Guard + Trang 403 + 401 Modal Re-auth + Topbar Bell + Collapsible Sidebar. */
import { parseHash, navigate, onChange } from "./core/router.js";
import { customerFrame, staffFrame } from "./core/shell.js";
import {
  session,
  hasStaffRole,
  hasStaffPermission,
  setStaffLogin,
  updateStaffSession,
  setStaffLogout,
  setCustomerAuth,
  setCustomerPhone,
  isSidebarCollapsed,
  setSidebarCollapsed,
} from "./core/session.js";
import { registerHttpHandlers } from "./core/http.js";
import { esc, el, toast, drawer, setFieldError, clearFieldErrors } from "./core/ui.js";
import { ico } from "./core/icons.js";
import { config, updateConfig, isMock } from "./config.js";
import { resetMockData } from "./core/mock.js";
import { api } from "./api/index.js";

import login from "./screens/login.js";
import forbidden, { renderForbiddenMarkup } from "./screens/forbidden.js";
import account from "./screens/account.js";
import k1 from "./screens/k1.js";
import k2 from "./screens/k2.js";
import k3 from "./screens/k3.js";
import k4 from "./screens/k4.js";
import k5 from "./screens/k5.js";
import k6 from "./screens/k6.js";
import k7 from "./screens/k7.js";
import k8 from "./screens/k8.js";
import k9 from "./screens/k9.js";
import n2 from "./screens/n2.js";
import l1 from "./screens/l1.js";
import l2 from "./screens/l2.js";
import l3 from "./screens/l3.js";
import b1 from "./screens/b1.js";
import b2 from "./screens/b2.js";
import q1 from "./screens/q1.js";
import q2 from "./screens/q2.js";
import q3 from "./screens/q3.js";
import q4 from "./screens/q4.js";
import q5 from "./screens/q5.js";
import l4 from "./screens/l4.js";
import l5 from "./screens/l5.js";
import l6 from "./screens/l6.js";

const SCREENS = {
  login, forbidden, account,
  k1, k2, k3, k4, k5, k6, k7, k8, k9,
  n2, l1, l2, l3, l4, l5, l6, b1, b2, q1, q2, q3, q4, q5,
};

/**
 * Ma trận Route Guard RBAC chuẩn mục 5.2 (§4.3):
 * - Mỗi màn nhân sự quy định vai trò được phép (hoặc quyền chi tiết như leave.approve cho Q1).
 * - Quản lý chỉ giám sát L1, L3, L6 (chế độ chỉ đọc + ẩn phản hồi), không vào L2, L4, L5, B1, B2.
 */
const ROLE_GUARD = {
  n2: { roles: ["RECEPTIONIST", "DOCTOR", "MANAGER"] },
  l1: { roles: ["RECEPTIONIST", "MANAGER"] },
  l2: { roles: ["RECEPTIONIST"] },
  l3: { roles: ["RECEPTIONIST", "MANAGER"] },
  l4: { roles: ["RECEPTIONIST"] },
  l5: { roles: ["RECEPTIONIST"] },
  l6: { roles: ["RECEPTIONIST", "MANAGER"] },
  b1: { roles: ["DOCTOR"] },
  b2: { roles: ["DOCTOR"] },
  q1: { roles: ["MANAGER"], orPermission: "leave.approve" },
  q2: { roles: ["MANAGER"] },
  q3: { roles: ["MANAGER"] },
  q4: { roles: ["MANAGER"] },
  q5: { roles: ["MANAGER"] },
};

function canAccessStaffScreen(screenId) {
  const rule = ROLE_GUARD[screenId];
  if (!rule) return true;
  if (!session.staff) return false;
  if (hasStaffRole(...rule.roles)) return true;
  if (rule.orPermission && hasStaffPermission(rule.orPermission)) return true;
  return false;
}

const app = document.getElementById("app");
let cleanup = null;
let reauthPromise = null;
let bellDocClickHandler = null;

/* ==================== Xử lý toàn cục: Mất mạng & Hết phiên 401 (5.2 UX #4 & §12.1) ==================== */

function showNetworkBanner(message) {
  if (document.getElementById("global-net-banner")) return;
  const bar = el(`
    <div id="global-net-banner" class="net-banner" role="alert">
      <span class="row" style="gap:6px">${ico("alert", 16)} ${esc(message || "Không kết nối được. Dữ liệu bạn nhập vẫn được giữ.")}</span>
      <button type="button" class="btn sm" data-net-retry>Thử lại</button>
      <button type="button" class="btn sm ghost" data-net-dismiss style="color:#7F1D1D">Đóng</button>
    </div>`);
  bar.querySelector("[data-net-retry]").onclick = () => {
    bar.remove();
    toast("Đang kết nối lại...", "info");
    // Không xóa form đang mở — chỉ bấm lại nếu người dùng không mở modal/form
    if (!document.querySelector(".drawer-wrap, .modal-wrap")) render();
  };
  bar.querySelector("[data-net-dismiss]").onclick = () => bar.remove();
  document.body.prepend(bar);
}

function openSessionExpiredModal(portal) {
  if (reauthPromise) return reauthPromise;
  reauthPromise = new Promise((resolve) => {
    const root = document.getElementById("modal-root");
    const isStaffPortal = portal === "staff";
    const defaultUser = isStaffPortal ? (session.staff?.username || "") : (session.customer?.phone || "");

    const wrap = el(`
      <div class="modal-wrap" style="z-index:85">
        <div class="modal" role="dialog" aria-modal="true" style="width:440px">
          <h3>Phiên làm việc đã hết hạn</h3>
          <p class="small muted">Dữ liệu bạn đang nhập vẫn được giữ nguyên. Đăng nhập lại để tiếp tục thao tác mà không mất bản nháp.</p>
          ${isStaffPortal ? `
            <form data-reauth-form>
              <label class="field"><span class="lbl">Tên đăng nhập</span>
                <input type="text" name="username" value="${esc(defaultUser)}" autocomplete="username"></label>
              <label class="field"><span class="lbl">Mật khẩu</span>
                <input type="password" name="password" autocomplete="current-password" autofocus></label>
              <div data-reauth-err></div>
              <div class="foot">
                <button type="button" class="btn" data-cancel>Để sau</button>
                <button type="submit" class="btn primary" data-ok>Đăng nhập lại</button>
              </div>
            </form>
          ` : `
            <form data-reauth-otp>
              <label class="field"><span class="lbl">Số điện thoại</span>
                <input type="tel" name="phone" value="${esc(defaultUser)}" maxlength="10" inputmode="numeric"></label>
              <div class="row" style="gap:8px;margin-bottom:10px">
                <button type="button" class="btn sm" data-send-otp>Gửi mã OTP</button>
                <span class="small muted" data-otp-msg></span>
              </div>
              <label class="field"><span class="lbl">Mã OTP (6 chữ số)</span>
                <input type="text" name="otp" maxlength="6" inputmode="numeric" placeholder="Nhập 6 số OTP"></label>
              <div data-reauth-err></div>
              <div class="foot">
                <button type="button" class="btn" data-cancel>Để sau</button>
                <button type="submit" class="btn primary" data-ok>Xác thực lại</button>
              </div>
            </form>
          `}
        </div>
      </div>`);

    const finish = (ok) => {
      wrap.remove();
      reauthPromise = null;
      resolve(ok);
    };

    wrap.querySelector("[data-cancel]").onclick = () => finish(false);

    if (isStaffPortal) {
      const form = wrap.querySelector("[data-reauth-form]");
      const errBox = wrap.querySelector("[data-reauth-err]");
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        errBox.innerHTML = "";
        const fd = new FormData(form);
        const btn = form.querySelector("[data-ok]");
        btn.disabled = true;
        btn.textContent = "Đang xác thực...";
        try {
          const data = await api.staffLogin(String(fd.get("username") || "").trim(), String(fd.get("password") || ""));
          setStaffLogin(data);
          toast("Đã khôi phục phiên đăng nhập. Đang tiếp tục thao tác...", "ok");
          finish(true);
        } catch (ex) {
          errBox.innerHTML = `<div class="banner danger small">${esc(ex.message)}</div>`;
          btn.disabled = false;
          btn.textContent = "Đăng nhập lại";
        }
      });
    } else {
      const form = wrap.querySelector("[data-reauth-otp]");
      const errBox = wrap.querySelector("[data-reauth-err]");
      const msgEl = wrap.querySelector("[data-otp-msg]");
      wrap.querySelector("[data-send-otp]").onclick = async () => {
        const phone = form.querySelector('[name="phone"]').value.trim();
        errBox.innerHTML = "";
        try {
          const r = await api.requestOtp(phone, "LOGIN");
          msgEl.textContent = r.prototypeOtp ? `Mã demo: ${r.prototypeOtp}` : "Đã gửi OTP.";
        } catch (ex) {
          errBox.innerHTML = `<div class="banner danger small">${esc(ex.message)}</div>`;
        }
      };
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        errBox.innerHTML = "";
        const fd = new FormData(form);
        const phone = String(fd.get("phone") || "").trim();
        const code = String(fd.get("otp") || "").trim();
        try {
          const auth = await api.verifyOtp({ phone, code, purpose: "LOGIN" });
          setCustomerAuth(auth);
          setCustomerPhone(phone);
          toast("Đã xác thực lại phiên OTP.", "ok");
          finish(true);
        } catch (ex) {
          errBox.innerHTML = `<div class="banner danger small">${esc(ex.message)}</div>`;
        }
      });
    }

    root.appendChild(wrap);
  });
  return reauthPromise;
}

registerHttpHandlers({
  onUnauthorized: openSessionExpiredModal,
  onNetworkError: ({ message }) => showNetworkBanner(message),
});

/* ==================== Staff Topbar: Chuông thông báo & Tài khoản cá nhân (FR-02) ==================== */

async function hydrateTopbarBell(root) {
  const badge = root.querySelector("#topbar-bell-badge");
  const listEl = root.querySelector("#topbar-bell-list");
  if (!badge || !listEl || !session.staff) return;

  try {
    const d = await api.dashboardSummary();
    const count = Number(d?.bellAlertCount) || 0;
    badge.textContent = count > 99 ? "99+" : String(count);
    badge.classList.toggle("hidden", count <= 0);

    const role = session.staff.role;
    const rows = [];
    if (role === "DOCTOR") {
      if (d.myMedicalSupportTasks > 0) rows.push({ icon: "stethoscope", label: `${d.myMedicalSupportTasks} yêu cầu CSKH cần hỗ trợ chuyên môn`, href: "#/b2?tab=support" });
      if (d.myCheckedInWaiting > 0) rows.push({ icon: "clock", label: `${d.myCheckedInWaiting} bệnh nhân đã đến chờ khám`, href: "#/b2" });
      if (d.myAlertFeedbacks > 0) rows.push({ icon: "alert", label: `${d.myAlertFeedbacks} phản hồi cần chú ý`, href: "#/n2" });
    } else {
      if (d.leaveConflictCount > 0) rows.push({ icon: "alert", label: `${d.leaveConflictCount} lịch hẹn trùng ca nghỉ bác sĩ`, href: "#/l3" });
      if (d.overdueCareTasks > 0) rows.push({ icon: "clock", label: `${d.overdueCareTasks} công việc CSKH quá hạn SLA 48h`, href: role === "MANAGER" ? "#/q5" : "#/l5?overdue=1" });
      if (d.openComplaints > 0) rows.push({ icon: "alertCircle", label: `${d.openComplaints} khiếu nại đang mở cần xử lý`, href: "#/l6?tab=complaints" });
      if (role === "MANAGER" && d.pendingLeaveRequests > 0) rows.push({ icon: "umbrella", label: `${d.pendingLeaveRequests} đơn xin nghỉ bác sĩ chờ duyệt`, href: "#/q1" });
    }
    listEl.innerHTML = rows.length
      ? rows.map((r) => `<a class="bell-item" href="${r.href}"><span class="row" style="gap:8px">${ico(r.icon, 15)}<span>${esc(r.label)}</span></span>${ico("arrowRight", 13)}</a>`).join("")
      : `<div class="small muted" style="padding:8px 4px">Không có cảnh báo khẩn cấp nào.</div>`;
  } catch {
    listEl.innerHTML = `<div class="small muted" style="padding:8px 4px">Không tải được cảnh báo.</div>`;
  }
}

function openStaffAccountDrawer() {
  const st = session.staff || {};
  const d = drawer({
    title: "Tài khoản cá nhân (FR-02)",
    sub: `${esc(st.username || "")} · ${esc(st.role || "")}`,
    body: `
      <form data-profile-form>
        <div class="card-title">Thông tin cá nhân</div>
        <label class="field"><span class="lbl">Họ tên <span class="req">*</span></span>
          <input type="text" name="fullName" value="${esc(st.name || "")}"></label>
        <label class="field"><span class="lbl">Email <span class="req">*</span></span>
          <input type="email" name="email" value="${esc(st.email || "")}"></label>
        <label class="field"><span class="lbl">Số điện thoại <span class="req">*</span></span>
          <input type="tel" name="phone" value="${esc(st.phone || "")}"></label>
        <div data-prof-err></div>
        <button type="submit" class="btn sm primary">Lưu thông tin</button>
      </form>
      <hr class="sep">
      <form data-pw-form>
        <div class="card-title">Đổi mật khẩu</div>
        <label class="field"><span class="lbl">Mật khẩu hiện tại <span class="req">*</span></span>
          <input type="password" name="currentPassword" autocomplete="current-password"></label>
        <label class="field"><span class="lbl">Mật khẩu mới (tối thiểu 8 ký tự) <span class="req">*</span></span>
          <input type="password" name="newPassword" autocomplete="new-password"></label>
        <div data-pw-err></div>
        <button type="submit" class="btn sm secondary">Cập nhật mật khẩu</button>
      </form>`,
  });

  const pForm = d.root.querySelector("[data-profile-form]");
  pForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFieldErrors(pForm);
    const errBox = pForm.querySelector("[data-prof-err]");
    errBox.innerHTML = "";
    const fd = new FormData(pForm);
    const fullName = String(fd.get("fullName") || "").trim();
    const email = String(fd.get("email") || "").trim();
    const phone = String(fd.get("phone") || "").trim();
    if (fullName.length < 2) { setFieldError(pForm.querySelector('[name="fullName"]'), "Họ tên tối thiểu 2 ký tự."); return; }
    try {
      await api.updateStaffProfile({ fullName, email, phone });
      updateStaffSession({ name: fullName, email, phone });
      toast("Đã cập nhật thông tin cá nhân.", "ok");
      d.close();
      render();
    } catch (ex) {
      errBox.innerHTML = `<div class="banner danger small">${esc(ex.message)}</div>`;
    }
  });

  const pwForm = d.root.querySelector("[data-pw-form]");
  pwForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFieldErrors(pwForm);
    const errBox = pwForm.querySelector("[data-pw-err]");
    errBox.innerHTML = "";
    const fd = new FormData(pwForm);
    const currentPassword = String(fd.get("currentPassword") || "");
    const newPassword = String(fd.get("newPassword") || "");
    if (newPassword.length < 8) { setFieldError(pwForm.querySelector('[name="newPassword"]'), "Mật khẩu mới tối thiểu 8 ký tự."); return; }
    try {
      await api.changeStaffPassword({ currentPassword, newPassword });
      toast("Đổi mật khẩu thành công.", "ok");
      pwForm.reset();
    } catch (ex) {
      errBox.innerHTML = `<div class="banner danger small">${esc(ex.message)}</div>`;
    }
  });
}

/* ==================== Nút cấu hình Mock / Live API ==================== */

function apiBadge() {
  const b = document.createElement("button");
  b.className = "btn sm";
  b.style.cssText = "position:fixed;right:14px;bottom:68px;z-index:35;opacity:.88;min-height:32px;font-size:12px";
  b.textContent = isMock() ? "Mock API" : "Live API";
  b.title = "Cấu hình nguồn dữ liệu";
  b.onclick = openSettings;
  return b;
}

function openSettings() {
  const wrap = document.createElement("div");
  wrap.className = "modal-wrap";
  wrap.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" style="width:500px">
      <h3>Cấu hình nguồn dữ liệu</h3>
      <p class="small muted">Chọn Mock API (demo cục bộ) hoặc Live API (Spring Boot Backend theo API Contract 5.3).</p>
      <label class="field"><span class="lbl">Chế độ</span>
        <select data-mode>
          <option value="mock" ${isMock() ? "selected" : ""}>Mock API (demo, không cần backend)</option>
          <option value="live" ${!isMock() ? "selected" : ""}>Live API (gọi backend thật)</option>
        </select>
      </label>
      <label class="field"><span class="lbl">API Base URL</span>
        <input type="text" data-base value="${esc(config.apiBase)}" placeholder="http://localhost:8080">
        <div class="help">Ví dụ: http://localhost:8080 (Spring Boot).</div>
      </label>
      <div class="row"><button type="button" class="btn sm" data-reset>Xóa dữ liệu mock</button><div class="spacer"></div>
        <button type="button" class="btn sm" data-close>Đóng</button><button type="button" class="btn sm primary" data-save>Lưu</button></div>
    </div>`;
  wrap.querySelector("[data-close]").onclick = () => wrap.remove();
  wrap.querySelector("[data-save]").onclick = () => {
    updateConfig({
      mode: wrap.querySelector("[data-mode]").value,
      apiBase: wrap.querySelector("[data-base]").value.trim() || "http://localhost:8080",
    });
    wrap.remove();
    toast("Đã lưu cấu hình. Đang tải lại...", "ok");
    setTimeout(() => render(), 200);
  };
  wrap.querySelector("[data-reset]").onclick = () => {
    resetMockData();
    toast("Đã xóa dữ liệu mock và tạo lại dữ liệu mẫu.", "ok");
    wrap.remove();
    setTimeout(() => render(), 200);
  };
  document.getElementById("modal-root").appendChild(wrap);
}

/* ==================== Render & Route Guard ==================== */

async function render() {
  const { id, params } = parseHash();
  const screen = SCREENS[id] || SCREENS.k1;
  const screenId = SCREENS[id] ? id : "k1";

  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  if (bellDocClickHandler) {
    document.removeEventListener("click", bellDocClickHandler);
    bellDocClickHandler = null;
  }
  document.body.dataset.screen = screenId;

  const renderIntoStage = (html) => {
    const stage = document.createElement("div");
    stage.className = "screen-stage";
    stage.innerHTML = html;
    app.replaceChildren(stage, apiBadge());
    return stage;
  };

  // Route Guard RBAC (5.2 §4.3 & §12.1): chưa đăng nhập -> N1; sai quyền -> trang 403 KHÔNG lộ dữ liệu
  if (ROLE_GUARD[screenId]) {
    if (!session.staff) {
      const loginScreen = SCREENS.login;
      const lctx = { params, next: screenId, refresh: render };
      const stage = renderIntoStage(await loginScreen.render(lctx));
      cleanup = loginScreen.mount?.(stage, lctx) || null;
      return;
    }
    if (!canAccessStaffScreen(screenId)) {
      const stage = renderIntoStage(staffFrame({
        content: renderForbiddenMarkup({
          reason: `Vai trò ${session.staff.role} không có quyền truy cập màn hình ${screenId.toUpperCase()}.`,
          backHref: "#/n2",
          backLabel: "Về dashboard",
        }),
        active: "",
      }));
      bindStaffShellEvents(stage, "403 — Không có quyền truy cập");
      return;
    }
  }

  const ctx = {
    params,
    navigate,
    refresh: render,
    setTitle(t) {
      const n = document.getElementById("topbar-title");
      if (n) n.textContent = t;
    },
  };

  const html = await screen.render(ctx);
  let stage;
  if (screen.standalone) {
    stage = renderIntoStage(html);
  } else if (screen.staff) {
    stage = renderIntoStage(staffFrame({ content: html, active: screenId }));
    bindStaffShellEvents(stage, screen.title || "");
  } else {
    stage = renderIntoStage(customerFrame({
      content: html,
      activeStep: screen.step || 0,
      activeId: screenId,
      phone: session.customer?.phone || "",
      hideBottomNav: screenId === "forbidden",
    }));
  }

  if (screen.mount) cleanup = screen.mount(stage, ctx) || null;
}

function bindStaffShellEvents(root, title) {
  const t = root.querySelector("#topbar-title");
  if (t) t.textContent = title;

  // Toggle thu gọn Sidebar nhớ theo phiên
  const toggleBtn = root.querySelector("[data-toggle-sidebar]");
  if (toggleBtn) {
    toggleBtn.onclick = () => {
      const next = !isSidebarCollapsed();
      setSidebarCollapsed(next);
      root.querySelector("#staff-shell")?.classList.toggle("collapsed", next);
      toggleBtn.title = next ? "Mở rộng menu" : "Thu gọn menu";
      toggleBtn.setAttribute("aria-expanded", String(!next));
    };
  }

  // Chuông cảnh báo Topbar
  const bellBtn = root.querySelector("[data-bell-btn]");
  const bellPop = root.querySelector("#topbar-bell-pop");
  if (bellBtn && bellPop) {
    bellBtn.onclick = (e) => {
      e.stopPropagation();
      bellPop.classList.toggle("hidden");
    };
    if (bellDocClickHandler) document.removeEventListener("click", bellDocClickHandler);
    bellDocClickHandler = (e) => {
      if (!bellPop.contains(e.target) && e.target !== bellBtn) bellPop.classList.add("hidden");
    };
    document.addEventListener("click", bellDocClickHandler);
    hydrateTopbarBell(root);
  }

  // Tài khoản cá nhân (FR-02)
  root.querySelector("[data-open-account]")?.addEventListener("click", openStaffAccountDrawer);

  // Đăng xuất
  const lo = root.querySelector("[data-logout]");
  if (lo) {
    lo.onclick = async () => {
      try { await api.staffLogout(); } catch { /* ignore */ }
      setStaffLogout();
      toast("Đã đăng xuất.");
      navigate("login");
    };
  }
}

onChange(render);
render();

// Đánh thức nhẹ Backend trên Render Free ngay khi người dùng mở trang (giảm chờ cold start)
if (!isMock() && config.apiBase) {
  fetch(`${String(config.apiBase).replace(/\/+$/, "")}/api/v1/public/health`, { method: "GET" }).catch(() => {});
}
