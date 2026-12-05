/** Q3 — Quản lý Tài khoản Nhân sự & Ma trận Phân quyền RBAC (Chỉ Quản lý — UC-02, FR-03, FR-04, FR-05). */
import { api } from "../api/index.js";
import { session, saveScreenFilters, getScreenFilters } from "../core/session.js";
import { esc, toast, drawer, confirmSheet, emptyState, errorState, setFieldError, clearFieldErrors } from "../core/ui.js";
import { roleLabel, shortPhone } from "../core/format.js";
import { ico } from "../core/icons.js";

const ROLES = ["MANAGER", "RECEPTIONIST", "DOCTOR"];

export default {
  id: "q3",
  title: "Tài khoản & Phân quyền (Q3)",
  staff: true,
  async render(ctx) {
    const saved = getScreenFilters("q3", { tab: "accounts", role: "", status: "", q: "" });
    const tab = ctx.params.get("tab") || saved.tab || "accounts";
    const roleFilter = ctx.params.has("role") ? (ctx.params.get("role") || "") : (saved.role || "");
    const statusFilter = ctx.params.has("status") ? (ctx.params.get("status") || "") : (saved.status || "");
    const qFilter = ctx.params.has("q") ? (ctx.params.get("q") || "") : (saved.q || "");

    saveScreenFilters("q3", { tab, role: roleFilter, status: statusFilter, q: qFilter });

    let accounts = [];
    let matrix = null;
    let error = null;
    try {
      if (tab === "roles") {
        matrix = await api.managerRoles();
      } else {
        accounts = await api.managerStaffAccounts({
          ...(roleFilter ? { role: roleFilter } : {}),
          ...(statusFilter !== "" ? { status: statusFilter } : {}),
          ...(qFilter ? { q: qFilter } : {}),
        });
      }
    } catch (ex) {
      error = ex.message;
    }

    return `
      <div class="page-head">
        <div>
          <h1>Tài khoản nhân sự &amp; Phân quyền RBAC</h1>
          <div class="sub">Tạo, chỉnh sửa, khóa/mở khóa tài khoản (không xóa vật lý, chặn tự khóa &amp; khóa Quản lý cuối) và cấu hình ma trận quyền JSONB.</div>
        </div>
        <div class="spacer"></div>
        ${tab === "accounts" ? `<button type="button" class="btn sm primary" data-create-staff>+ Tạo tài khoản</button>` : ""}
      </div>

      <div class="tabs" role="tablist">
        <button type="button" class="${tab === "accounts" ? "on" : ""}" data-tab="accounts">Tài khoản nhân sự</button>
        <button type="button" class="${tab === "roles" ? "on" : ""}" data-tab="roles">Ma trận phân quyền RBAC</button>
      </div>

      ${error ? errorState({ message: error }) : ""}

      ${tab === "accounts" ? renderAccountsTab(accounts, { roleFilter, statusFilter, qFilter }) : renderRolesTab(matrix)}`;
  },
  mount(root, ctx) {
    const cur = getScreenFilters("q3", { tab: "accounts", role: "", status: "", q: "" });
    root.querySelector("[data-retry]")?.addEventListener("click", () => ctx.refresh());

    root.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.onclick = () => {
        saveScreenFilters("q3", { ...cur, tab: btn.dataset.tab });
        ctx.navigate("q3", { tab: btn.dataset.tab });
      };
    });

    if (cur.tab === "accounts") {
      const formFilter = root.querySelector("[data-filter-form]");
      const applyFilters = () => {
        if (!formFilter) return;
        const fd = new FormData(formFilter);
        const next = {
          tab: "accounts",
          role: String(fd.get("role") || ""),
          status: String(fd.get("status") || ""),
          q: String(fd.get("q") || "").trim(),
        };
        saveScreenFilters("q3", next);
        ctx.refresh();
      };
      formFilter?.addEventListener("submit", (e) => { e.preventDefault(); applyFilters(); });
      formFilter?.querySelectorAll("select").forEach((s) => s.addEventListener("change", applyFilters));

      root.querySelector("[data-create-staff]")?.addEventListener("click", () => openStaffDrawer(null, ctx));

      root.addEventListener("click", async (e) => {
        const editBtn = e.target.closest("[data-edit-staff]");
        if (editBtn) {
          const id = editBtn.dataset.editStaff;
          try {
            const list = await api.managerStaffAccounts({});
            const staff = list.find((s) => String(s.staffId) === String(id));
            if (staff) openStaffDrawer(staff, ctx);
          } catch (ex) { toast(ex.message, "err"); }
          return;
        }

        const lockBtn = e.target.closest("[data-toggle-lock]");
        if (lockBtn) {
          const id = lockBtn.dataset.toggleLock;
          const uname = lockBtn.dataset.username || "";
          const currentlyActive = lockBtn.dataset.active === "1";
          const reason = await confirmSheet({
            title: currentlyActive ? `Khóa tài khoản ${uname}?` : `Mở khóa tài khoản ${uname}?`,
            text: currentlyActive
              ? "Tài khoản sẽ bị đăng xuất tức thì và không thể truy cập hệ thống cho tới khi được mở khóa lại."
              : "Tài khoản sẽ được phép đăng nhập trở lại theo đúng vai trò đã phân công.",
            consequence: currentlyActive ? "Hệ thống chặn tự khóa chính mình và chặn khóa Quản lý đang hoạt động cuối cùng." : "",
            confirmLabel: currentlyActive ? "Khóa tài khoản" : "Mở khóa",
            confirmKind: currentlyActive ? "danger" : "primary",
            requireReason: currentlyActive,
            reasonLabel: "Lý do khóa tài khoản",
            reasonPlaceholder: "Ví dụ: Nhân sự nghỉ việc, tạm dừng công tác...",
          });
          if (!reason) return;
          try {
            await api.updateStaffStatus(id, { status: !currentlyActive, reason: typeof reason === "string" ? reason : "" });
            toast(currentlyActive ? `Đã khóa tài khoản ${uname}.` : `Đã mở khóa tài khoản ${uname}.`, "ok");
            ctx.refresh();
          } catch (ex) {
            toast(ex.message, "err");
          }
        }
      });
    } else {
      // Tab Ma trận phân quyền RBAC
      root.addEventListener("click", async (e) => {
        const saveBtn = e.target.closest("[data-save-role]");
        if (!saveBtn) return;
        const roleName = saveBtn.dataset.saveRole;
        const perms = {};
        root.querySelectorAll(`input[data-perm-role="${roleName}"]`).forEach((cb) => {
          perms[cb.dataset.permKey] = cb.checked;
        });
        saveBtn.disabled = true;
        saveBtn.textContent = "Đang lưu...";
        try {
          await api.updateRolePermissions(roleName, perms);
          toast(`Đã cập nhật ma trận quyền cho vai trò ${roleLabel(roleName)} (ghi Audit Log).`, "ok");
          ctx.refresh();
        } catch (ex) {
          toast(ex.message, "err");
          saveBtn.disabled = false;
          saveBtn.textContent = `Lưu quyền ${roleName}`;
        }
      });
    }
    return null;
  },
};

function renderAccountsTab(accounts, { roleFilter, statusFilter, qFilter }) {
  const meId = String(session.staff?.id || "");
  return `
    <div class="card" style="margin-bottom:14px">
      <form data-filter-form class="row" style="flex-wrap:wrap;gap:10px">
        <input type="text" name="q" value="${esc(qFilter)}" placeholder="Tìm theo tên đăng nhập, họ tên, email, SĐT..." style="max-width:300px;min-height:38px">
        <select name="role" style="width:170px;min-height:38px">
          <option value="">Tất cả vai trò</option>
          ${ROLES.map((r) => `<option value="${r}" ${roleFilter === r ? "selected" : ""}>${esc(roleLabel(r))}</option>`).join("")}
        </select>
        <select name="status" style="width:165px;min-height:38px">
          <option value="">Tất cả trạng thái</option>
          <option value="true" ${statusFilter === "true" ? "selected" : ""}>Đang hoạt động</option>
          <option value="false" ${statusFilter === "false" ? "selected" : ""}>Đã khóa</option>
        </select>
        <button type="submit" class="btn sm">Lọc</button>
      </form>
    </div>

    <div class="card" style="padding:0;overflow:hidden">
      ${accounts.length ? `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Tài khoản</th><th>Họ tên</th><th>Email / SĐT</th><th>Vai trò</th><th>Trạng thái</th><th></th></tr></thead>
            <tbody>
              ${accounts.map((s) => {
                const isMe = String(s.staffId) === meId;
                return `<tr>
                  <td><b class="mono">${esc(s.username)}</b>${isMe ? ' <span class="badge">Bạn</span>' : ""}</td>
                  <td><b>${esc(s.fullName)}</b></td>
                  <td class="small"><div>${esc(s.email)}</div><div class="muted">${esc(shortPhone(s.phone))}</div></td>
                  <td><span class="tag confirmed"><span class="tag-ico">${ico("shield", 12)}</span>${esc(roleLabel(s.roleName))}</span></td>
                  <td>${s.status
                    ? `<span class="tag done"><span class="tag-ico">${ico("check", 12)}</span>Hoạt động</span>`
                    : `<span class="tag noshow"><span class="tag-ico">${ico("x", 12)}</span>Đã khóa</span>`}</td>
                  <td class="nowrap">
                    <button type="button" class="btn sm" data-edit-staff="${esc(s.staffId)}">Sửa</button>
                    <button type="button" class="btn sm ${s.status ? "danger" : "secondary"}" data-toggle-lock="${esc(s.staffId)}" data-username="${esc(s.username)}" data-active="${s.status ? "1" : "0"}" ${isMe && s.status ? "disabled title='Không thể tự khóa bản thân'" : ""}>
                      ${s.status ? "Khóa" : "Mở khóa"}
                    </button>
                  </td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>`
        : emptyState({ icon: "users", title: "Chưa có tài khoản nhân sự phù hợp", text: "Thử xóa bộ lọc hoặc tạo tài khoản nhân sự mới.", ctaLabel: "+ Tạo tài khoản", ctaAttr: "data-create-staff" })}
    </div>`;
}

function renderRolesTab(matrix) {
  if (!matrix || !matrix.roles) {
    return emptyState({ icon: "shieldLock", title: "Chưa tải được ma trận phân quyền", text: "Vui lòng thử lại." });
  }
  const catalog = matrix.permissionCatalog || {};
  const permKeys = Object.keys(catalog);
  const roleMap = Object.fromEntries((matrix.roles || []).map((r) => [r.roleName, r.permissions || {}]));

  return `
    <div class="banner info"><span class="b-ico">${ico("info", 17)}</span><div>Thay đổi ma trận quyền JSONB có hiệu lực tức thì trên các yêu cầu API tiếp theo và tự động lưu vào <b>audit_log</b>. Ví dụ: bật <code>leave.approve</code> cho Lễ tân để cho phép duyệt đơn nghỉ bác sĩ ở màn Q1.</div></div>
    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>Mã quyền &amp; Mô tả</th>
              ${ROLES.map((r) => `<th style="text-align:center">${esc(roleLabel(r))}<div class="small muted mono">${r}</div></th>`).join("")}
            </tr>
          </thead>
          <tbody>
            ${permKeys.map((k) => `<tr>
              <td>
                <b class="mono small">${esc(k)}</b>
                <div class="small muted">${esc(catalog[k])}</div>
              </td>
              ${ROLES.map((r) => {
                const checked = !!roleMap[r]?.[k];
                const coreLocked = r === "MANAGER" && (k === "staff.manage" || k === "role.manage");
                return `<td style="text-align:center">
                  <input type="checkbox" style="width:18px;height:18px;accent-color:var(--primary)"
                         data-perm-role="${r}" data-perm-key="${esc(k)}"
                         ${checked ? "checked" : ""} ${coreLocked ? "disabled title='Quyền quản trị cốt lõi không thể gỡ'" : ""}>
                </td>`;
              }).join("")}
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
      <div class="row" style="padding:14px 16px;border-top:1px solid var(--line);justify-content:flex-end;gap:8px;flex-wrap:wrap">
        ${ROLES.map((r) => `<button type="button" class="btn sm primary" data-save-role="${r}">Lưu quyền ${esc(roleLabel(r))}</button>`).join("")}
      </div>
    </div>`;
}

function openStaffDrawer(staff, ctx) {
  const isEdit = !!staff;
  const d = drawer({
    title: isEdit ? `Cập nhật tài khoản: ${esc(staff.username)}` : "Tạo tài khoản nhân sự mới",
    sub: isEdit ? "Mọi thay đổi được ghi vào Nhật ký thao tác (Audit Log)." : "Mật khẩu tối thiểu 8 ký tự, được băm bằng BCrypt.",
    body: `
      <form data-staff-form>
        ${!isEdit ? `<label class="field"><span class="lbl">Tên đăng nhập <span class="req">*</span></span>
          <input type="text" name="username" placeholder="vd: letan03" autocomplete="off"></label>` : ""}
        <label class="field"><span class="lbl">Họ tên <span class="req">*</span></span>
          <input type="text" name="fullName" value="${esc(staff?.fullName || "")}" placeholder="Nguyễn Văn A"></label>
        <label class="field"><span class="lbl">Email <span class="req">*</span></span>
          <input type="email" name="email" value="${esc(staff?.email || "")}" placeholder="nv@chia-dental.test"></label>
        <label class="field"><span class="lbl">Số điện thoại <span class="req">*</span></span>
          <input type="tel" name="phone" value="${esc(staff?.phone || "")}" placeholder="0912345678"></label>
        <label class="field"><span class="lbl">Vai trò RBAC <span class="req">*</span></span>
          <select name="roleName">
            ${ROLES.map((r) => `<option value="${r}" ${(staff?.roleName || "RECEPTIONIST") === r ? "selected" : ""}>${esc(roleLabel(r))}</option>`).join("")}
          </select>
        </label>
        <label class="field">
          <span class="lbl">${isEdit ? "Đặt lại mật khẩu (bỏ trống nếu giữ nguyên)" : "Mật khẩu khởi tạo"} ${!isEdit ? '<span class="req">*</span>' : ""}</span>
          <input type="password" name="password" placeholder="Tối thiểu 8 ký tự" autocomplete="new-password">
        </label>
        <div data-form-err></div>
      </form>`,
    footer: `<button type="button" class="btn" data-cancel>Hủy</button><div class="spacer"></div>
      <button type="button" class="btn primary" data-save>${isEdit ? "Lưu thay đổi" : "Tạo tài khoản"}</button>`,
  });

  d.root.querySelector("[data-cancel]").onclick = () => d.close();
  const form = d.root.querySelector("[data-staff-form]");
  const saveBtn = d.root.querySelector("[data-save]");
  const errBox = d.root.querySelector("[data-form-err]");

  saveBtn.onclick = async () => {
    clearFieldErrors(form);
    errBox.innerHTML = "";
    const fd = new FormData(form);
    const username = String(fd.get("username") || "").trim();
    const fullName = String(fd.get("fullName") || "").trim();
    const email = String(fd.get("email") || "").trim();
    const phone = String(fd.get("phone") || "").trim();
    const roleName = String(fd.get("roleName") || "");
    const password = String(fd.get("password") || "");

    let valid = true;
    if (!isEdit && !/^[a-zA-Z0-9._-]{3,50}$/.test(username)) {
      setFieldError(form.querySelector('[name="username"]'), "Tên đăng nhập 3–50 ký tự (chữ, số, ., _, -).");
      valid = false;
    }
    if (fullName.length < 2) {
      setFieldError(form.querySelector('[name="fullName"]'), "Họ tên tối thiểu 2 ký tự.");
      valid = false;
    }
    if (!email.includes("@")) {
      setFieldError(form.querySelector('[name="email"]'), "Email không hợp lệ.");
      valid = false;
    }
    if (!/^\+?\d{9,15}$/.test(phone)) {
      setFieldError(form.querySelector('[name="phone"]'), "SĐT gồm 9–15 chữ số.");
      valid = false;
    }
    if ((!isEdit && password.length < 8) || (isEdit && password.length > 0 && password.length < 8)) {
      setFieldError(form.querySelector('[name="password"]'), "Mật khẩu phải có tối thiểu 8 ký tự.");
      valid = false;
    }
    if (!valid) return;

    saveBtn.disabled = true;
    saveBtn.textContent = "Đang lưu...";
    try {
      if (isEdit) {
        await api.updateStaffAccount(staff.staffId, {
          fullName, email, phone, roleName,
          ...(password ? { resetPassword: password } : {}),
        });
        toast(`Đã cập nhật tài khoản ${staff.username}.`, "ok");
      } else {
        await api.createStaffAccount({ username, fullName, email, phone, roleName, password });
        toast(`Đã tạo tài khoản ${username} thành công.`, "ok");
      }
      d.close();
      ctx.refresh();
    } catch (ex) {
      errBox.innerHTML = `<div class="banner danger">${esc(ex.message)}</div>`;
      saveBtn.disabled = false;
      saveBtn.textContent = isEdit ? "Lưu thay đổi" : "Tạo tài khoản";
    }
  };
}

