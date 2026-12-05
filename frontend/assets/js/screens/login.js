/** N1 — Đăng nhập nhân sự (5.2 §11: không lộ tài khoản tồn tại, cảnh báo Caps Lock, điều hướng về Dashboard N2 theo vai trò). */
import { api } from "../api/index.js";
import { setStaffLogin } from "../core/session.js";
import { navigate } from "../core/router.js";
import { esc, toast } from "../core/ui.js";
import { config, isMock } from "../config.js";

export default {
  id: "login",
  title: "Đăng nhập nhân sự",
  standalone: true,
  async render(ctx) {
    const demoPw = isMock() ? "demo1234" : "123456";
    return `
      <div class="login-split">
        <div class="login-brand-col" style="background:linear-gradient(135deg,#0F766E,#115E59);color:#fff;padding:64px;display:flex;flex-direction:column;justify-content:space-between">
          <div>
            <div class="row" style="gap:12px">
              <div class="mark" style="width:44px;height:44px;border-radius:12px;background:#fff;color:#0F766E;display:grid;place-items:center;font-weight:800">CH</div>
              <div style="font-size:18px;font-weight:700">${esc(config.clinicName)}</div>
            </div>
            <h1 style="color:#fff;font-size:32px;margin-top:48px;max-width:520px">Cổng quản trị &amp; vận hành phòng khám</h1>
            <p style="color:#CCFBF1;max-width:520px;margin-top:10px">Hệ thống phân quyền RBAC theo vai trò: Lễ tân (L1–L6), Bác sĩ (B1–B2) và Quản lý phòng khám (Q1–Q5).</p>
          </div>
          <div style="font-size:12.5px;color:#99F6E4">CHIA Dental Clinic · Xác thực JWT + RBAC · Desktop 1440×900</div>
        </div>
        <div class="login-form-col" style="padding:64px 56px;display:flex;flex-direction:column;justify-content:center">
          <h2 style="font-size:22px">Đăng nhập nhân sự</h2>
          <p class="muted small">Sử dụng tài khoản nội bộ do Quản lý phòng khám cấp.</p>
          <form data-form style="margin-top:18px">
            <label class="field"><span class="lbl">Tên đăng nhập <span class="req">*</span></span>
              <input type="text" name="username" autocomplete="username" placeholder="letan01 / bacsi01 / quanly01" autofocus>
            </label>
            <label class="field"><span class="lbl">Mật khẩu <span class="req">*</span></span>
              <input type="password" name="password" autocomplete="current-password" placeholder="Nhập mật khẩu">
              <div class="err hidden" data-capslock role="status">⚠ Phím Caps Lock đang bật — chú ý chữ hoa/thường.</div>
            </label>
            <div class="banner danger hidden" data-err role="alert"></div>
            <button class="btn primary block" type="submit">Đăng nhập</button>
          </form>
          <div class="row" style="margin-top:14px;gap:6px;flex-wrap:wrap">
            <span class="small muted">Điền nhanh:</span>
            <button type="button" class="chip" data-quick="letan01">Lễ tân (letan01)</button>
            <button type="button" class="chip" data-quick="bacsi01">Bác sĩ (bacsi01)</button>
            <button type="button" class="chip" data-quick="quanly01">Quản lý (quanly01)</button>
          </div>
          <div class="row" style="margin-top:16px">
            <span class="small muted">Quên mật khẩu hoặc bị khóa? Liên hệ Quản lý.</span>
            <a class="small right" href="#/k1">← Về cổng khách hàng</a>
          </div>
          <div class="banner info small" style="margin-top:18px">
            <span class="b-ico">ℹ</span>
            <div>Tài khoản mẫu (mật khẩu <b>${demoPw}</b>): <b>letan01</b> (Lễ tân) · <b>bacsi01</b> (Bác sĩ) · <b>quanly01</b> (Quản lý)
            ${isMock() ? " · <i>Chế độ Mock</i>" : " · <i>Chế độ Live API</i>"}</div>
          </div>
        </div>
      </div>`;
  },
  mount(root, ctx) {
    const requestedNext = ctx.params?.get("next") || ctx.next || "";
    const form = root.querySelector("[data-form]");
    const pwInput = form.querySelector('input[name="password"]');
    const capsWarn = form.querySelector("[data-capslock]");
    const err = root.querySelector("[data-err]");
    const demoPw = isMock() ? "demo1234" : "123456";

    // Cảnh báo Caps Lock (5.2 §11 N1)
    const checkCaps = (e) => {
      if (typeof e.getModifierState === "function") {
        capsWarn.classList.toggle("hidden", !e.getModifierState("CapsLock"));
      }
    };
    pwInput.addEventListener("keydown", checkCaps);
    pwInput.addEventListener("keyup", checkCaps);

    root.querySelectorAll("[data-quick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        form.querySelector('input[name="username"]').value = btn.dataset.quick;
        pwInput.value = demoPw;
      });
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      err.classList.add("hidden");
      const fd = new FormData(form);
      const username = String(fd.get("username") || "").trim();
      const password = String(fd.get("password") || "");
      if (!username || !password) {
        err.textContent = "Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.";
        err.classList.remove("hidden");
        return;
      }
      const btn = form.querySelector("button[type=submit]");
      btn.disabled = true;
      btn.textContent = "Đang đăng nhập...";
      try {
        const data = await api.staffLogin(username, password);
        setStaffLogin(data);
        const role = data.staff?.role;
        const allowedByRole = {
          DOCTOR: ["n2", "b1", "b2"],
          RECEPTIONIST: ["n2", "l1", "l2", "l3", "l4", "l5", "l6", "q1"],
          MANAGER: ["n2", "q1", "q2", "q3", "q4", "q5", "l1", "l3", "l6"],
        };
        const target = requestedNext && (allowedByRole[role] || []).includes(requestedNext) ? requestedNext : "n2";
        toast(`Đăng nhập thành công (${data.staff?.name || username}).`, "ok");
        if (location.hash === `#/${target}` && typeof ctx.refresh === "function") ctx.refresh();
        else navigate(target);
      } catch (ex) {
        err.textContent = ex.message || "Tên đăng nhập hoặc mật khẩu không chính xác.";
        err.classList.remove("hidden");
        btn.disabled = false;
        btn.textContent = "Đăng nhập";
      }
    });
    return null;
  },
};
