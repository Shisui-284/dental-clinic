/** Khung giao diện cho 2 cổng chuẩn mục 5.2: Mobile 390×844 (BottomNav 4 mục / Wizard) & Desktop 1440×900 (Sidebar thu gọn 240px + Topbar 64px có chuông cảnh báo). */
import { esc } from "./ui.js";
import { config } from "../config.js";
import { session, hasStaffPermission, isSidebarCollapsed } from "./session.js";
import { roleLabel, shortPhone } from "./format.js";

export const STAFF_NAV = [
  { id: "n2", code: "N2", icon: "📊", label: "Tổng quan (Dashboard)", roles: ["RECEPTIONIST", "DOCTOR", "MANAGER"] },

  { group: "Lịch hẹn", roles: ["RECEPTIONIST"] },
  { id: "l1", code: "L1", icon: "✅", label: "Duyệt lịch chờ", roles: ["RECEPTIONIST"] },
  { id: "l2", code: "L2", icon: "➕", label: "Tạo lịch hộ", roles: ["RECEPTIONIST"] },
  { id: "l3", code: "L3", icon: "🗓️", label: "Điều phối hôm nay", roles: ["RECEPTIONIST"] },

  { group: "Khách hàng & CSKH", roles: ["RECEPTIONIST"] },
  { id: "l4", code: "L4", icon: "👤", label: "Hồ sơ bệnh nhân", roles: ["RECEPTIONIST"] },
  { id: "l5", code: "L5", icon: "💬", label: "Công việc CSKH", roles: ["RECEPTIONIST"] },
  { id: "l6", code: "L6", icon: "⭐", label: "Phản hồi & khiếu nại", roles: ["RECEPTIONIST"] },
  { id: "q1", code: "Q1", icon: "🏖️", label: "Duyệt lịch nghỉ", roles: ["RECEPTIONIST"], permission: "leave.approve" },

  { group: "Lịch & Ca khám", roles: ["DOCTOR"] },
  { id: "b1", code: "B1", icon: "📅", label: "Lịch cá nhân & Xin nghỉ", roles: ["DOCTOR"] },
  { id: "b2", code: "B2", icon: "🩺", label: "Màn hình khám", roles: ["DOCTOR"] },

  { group: "Nhân sự", roles: ["MANAGER"] },
  { id: "q1", code: "Q1", icon: "🏖️", label: "Lịch nghỉ bác sĩ", roles: ["MANAGER"] },
  { id: "q3", code: "Q3", icon: "🔐", label: "Tài khoản & phân quyền", roles: ["MANAGER"] },

  { group: "Vận hành", roles: ["MANAGER"] },
  { id: "q2", code: "Q2", icon: "🚫", label: "Gỡ khóa Blacklist", roles: ["MANAGER"] },
  { id: "q4", code: "Q4", icon: "⚙️", label: "Dịch vụ & cấu hình", roles: ["MANAGER"] },

  { group: "Báo cáo", roles: ["MANAGER"] },
  { id: "q5", code: "Q5", icon: "📈", label: "Báo cáo, SLA & Audit", roles: ["MANAGER"] },

  { group: "Giám sát (chỉ đọc)", roles: ["MANAGER"] },
  { id: "l1", code: "L1", icon: "👁️", label: "Lịch chờ duyệt", roles: ["MANAGER"] },
  { id: "l3", code: "L3", icon: "👁️", label: "Điều phối hôm nay", roles: ["MANAGER"] },
  { id: "l6", code: "L6", icon: "🛡️", label: "Phản hồi & ẩn nội dung", roles: ["MANAGER"] },
];

export function customerFrame({ content, activeStep = 0, activeId = "", phone = "", hideBottomNav = false }) {
  const isWizard = activeStep >= 1 && activeStep <= 5;
  const showBottomNav = !isWizard && !hideBottomNav && activeId !== "k9";
  const steps = ["SĐT", "Người khám", "Dịch vụ", "Ngày giờ", "OTP", "Hoàn tất"];
  const stepBar = activeStep > 0
    ? `<div class="steps" aria-label="Tiến trình đặt lịch">${steps.map((s, i) => `<div class="step ${i + 1 === activeStep ? "on" : i + 1 < activeStep ? "done" : ""}">${i + 1}. ${esc(s)}</div>`).join("")}</div>`
    : "";

  const prevWizardStep = activeStep > 1 && activeStep <= 5 ? `k${activeStep - 1}` : null;

  return `
    <header class="cust-top">
      <div class="inner">
        ${isWizard && prevWizardStep
          ? `<a class="btn sm ghost" href="#/${prevWizardStep}" aria-label="Quay lại bước trước" style="padding:0 8px">← Quay lại</a>`
          : `<a class="brand" href="#/k1">
              <span class="mark">CH</span>
              <span>${esc(config.clinicName)}<small>Đặt lịch khám trực tuyến</small></span>
            </a>`}
        <div class="spacer"></div>
        ${isWizard
          ? `<a class="btn sm ghost" href="#/k7" title="Đóng luồng đặt lịch">✕ Đóng</a>`
          : `<div class="cust-desktop-links">
              <a class="btn sm ${activeId === "k1" ? "secondary" : ""}" href="#/k1">Đặt lịch</a>
              <a class="btn sm ${activeId === "k7" ? "secondary" : ""}" href="#/k7">Lịch hẹn</a>
              <a class="btn sm ${activeId === "k8" ? "secondary" : ""}" href="#/k8">Hồ sơ</a>
              <a class="btn sm ${activeId === "account" ? "secondary" : ""}" href="#/account">Tài khoản</a>
              <a class="btn sm ghost" href="#/login">Cổng nhân sự</a>
            </div>`}
        <span class="small muted nowrap">Hotline <b>${esc(config.hotline)}</b></span>
      </div>
    </header>
    <main class="cust-main">
      ${phone && isWizard ? `<div class="banner info"><span class="b-ico">ℹ</span><div>Đang đặt lịch cho số <b>${esc(shortPhone(phone))}</b>. Bạn sẽ nhận OTP ở bước cuối.</div></div>` : ""}
      ${stepBar}
      ${content}
    </main>
    ${showBottomNav ? `
      <nav class="bottom-nav show-mobile" aria-label="Điều hướng khách hàng">
        <a href="#/k1" class="${activeId === "k1" || activeId === "k6" ? "active" : ""}"><span class="bn-ico">📅</span><span>Đặt lịch</span></a>
        <a href="#/k7" class="${activeId === "k7" ? "active" : ""}"><span class="bn-ico">🗓️</span><span>Lịch hẹn</span></a>
        <a href="#/k8" class="${activeId === "k8" ? "active" : ""}"><span class="bn-ico">📋</span><span>Hồ sơ</span></a>
        <a href="#/account" class="${activeId === "account" ? "active" : ""}"><span class="bn-ico">👤</span><span>Tài khoản</span></a>
      </nav>` : ""}`;
}

export function staffFrame({ content, active }) {
  const st = session.staff || {};
  const role = st.role || "RECEPTIONIST";
  const collapsed = isSidebarCollapsed();

  const visibleItems = STAFF_NAV.filter((n) => {
    if (n.roles && !n.roles.includes(role)) return false;
    if (n.permission && !hasStaffPermission(n.permission)) return false;
    return true;
  });

  // Ẩn tiêu đề nhóm nếu không có mục con nào hiển thị phía sau
  const navHtml = visibleItems
    .filter((n, idx, arr) => {
      if (!n.group) return true;
      const next = arr[idx + 1];
      return !!next && !next.group;
    })
    .map((n) => {
      if (n.group) return `<div class="group">${esc(n.group)}</div>`;
      return `<a href="#/${n.id}" class="${active === n.id ? "active" : ""}" title="${esc(n.label)} (${n.code})">
        <span class="nav-ico" aria-hidden="true">${n.icon || "•"}</span>
        <span class="nav-lbl">${esc(n.label)}</span>
        <span class="k">${n.code}</span>
      </a>`;
    }).join("");

  return `
    <div class="staff-shell ${collapsed ? "collapsed" : ""}" id="staff-shell">
      <aside class="sidebar" aria-label="Menu điều hướng nhân sự">
        <div class="brand">
          <span class="mark">CH</span>
          <span class="brand-text">${esc(config.clinicName)}<small>Cổng nhân sự</small></span>
        </div>
        <nav class="nav">${navHtml}</nav>
        <div class="side-foot">
          <button type="button" class="side-toggle" data-toggle-sidebar title="${collapsed ? "Mở rộng menu" : "Thu gọn menu"}" aria-label="Thu gọn hoặc mở rộng menu">
            ${collapsed ? "»" : "«"}
          </button>
          <span class="side-foot-text">CHIA Dental<br>Desktop 1440×900</span>
        </div>
      </aside>
      <div class="staff-body">
        <header class="topbar">
          <span class="title" id="topbar-title"></span>
          <div class="spacer"></div>
          <div class="bell-wrap">
            <button type="button" class="bell-btn" data-bell-btn aria-label="Thông báo cảnh báo đỏ và SLA quá hạn" title="Cảnh báo đỏ & SLA quá hạn">
              🔔
              <span class="bell-badge hidden" id="topbar-bell-badge">0</span>
            </button>
            <div class="bell-pop hidden" id="topbar-bell-pop">
              <h4>Cảnh báo vận hành</h4>
              <div id="topbar-bell-list" class="small muted">Đang tải...</div>
            </div>
          </div>
          <a class="btn sm ghost" href="#/k1" title="Mở cổng khách hàng">Cổng khách</a>
          <button type="button" class="btn sm" data-open-account title="Thông tin cá nhân & đổi mật khẩu">
            <span class="avatar" style="width:24px;height:24px;font-size:12px">${esc((st.name || "?").split(" ").slice(-1)[0]?.[0] || "?")}</span>
            <span style="text-align:left;line-height:1.2">
              <span style="display:block;font-weight:650;font-size:12.5px">${esc(st.name || "Chưa đăng nhập")}</span>
              <span class="who" style="display:block;font-size:11px">${esc(roleLabel(st.role))}</span>
            </span>
          </button>
          <button type="button" class="btn sm" data-logout>Đăng xuất</button>
        </header>
        <main class="staff-main">${content}</main>
      </div>
    </div>`;
}
