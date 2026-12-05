/** N1 — Đăng nhập nhân sự (5.2 §11 · Modern Editorial Clinical Split) */
import { api } from "../api/index.js";
import { setStaffLogin } from "../core/session.js";
import { navigate } from "../core/router.js";
import { esc, toast } from "../core/ui.js";
import { ico } from "../core/icons.js";
import { config, isMock } from "../config.js";

export default {
  id: "login",
  title: "Đăng nhập nhân sự",
  standalone: true,
  async render() {
    const demoPw = isMock() ? "demo1234" : "123456";
    return `
      <div class="login-split">
        <div class="login-brand-col">
          <img class="login-hero-img" src="assets/img/hero-dental.jpg" alt="">
          <div class="row" style="gap:12px">
            <div class="mark" style="width:42px;height:42px;border-radius:13px;background:var(--lime);color:var(--obsidian);display:grid;place-items:center;box-shadow:0 6px 18px rgba(196,240,66,.3)">${ico("tooth", 22)}</div>
            <div>
              <div style="font-size:17px;font-weight:800;letter-spacing:-0.02em">${esc(config.clinicName)}</div>
              <div style="font-size:12px;color:#CCFBF1">Clinical Operations &amp; Care Suite</div>
            </div>
          </div>

          <div style="margin:auto 0;padding:28px 0">
            <div class="hero-eyebrow">${ico("shieldLock", 13)} Xác thực JWT · Phân quyền RBAC</div>
            <h1 style="color:#fff;font-size:34px;line-height:1.18;max-width:500px;margin-bottom:14px">
              Cổng điều hành &amp; chăm sóc lâm sàng tập trung
            </h1>
            <p style="color:rgba(255,255,255,.82);max-width:480px;font-size:14.5px;margin-bottom:22px">
              Tự động điều hướng theo vai trò sau đăng nhập với phân tách dữ liệu chặt chẽ giữa Lễ tân, Bác sĩ và Quản lý phòng khám.
            </p>
            <div class="row" style="gap:8px;flex-wrap:wrap">
              <span style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);font-size:12.5px">${ico("calendarCheck", 14)} Lễ tân (L1–L6)</span>
              <span style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);font-size:12.5px">${ico("stethoscope", 14)} Bác sĩ (B1–B2)</span>
              <span style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);font-size:12.5px">${ico("chart", 14)} Quản lý (Q1–Q5)</span>
            </div>
          </div>

          <div class="row" style="justify-content:space-between;font-size:12px;color:#99F6E4">
            <span>${esc(config.clinicName)} · Bảo mật AES-256 &amp; Audit Log</span>
            <span>Desktop 1440×900</span>
          </div>
        </div>

        <div class="login-form-col">
          <div style="max-width:420px;width:100%;margin:0 auto">
            <div class="row" style="justify-content:space-between;margin-bottom:20px">
              <span class="badge" style="background:var(--teal-50);color:var(--primary);border-color:#99F6E4">${ico("shield", 12)} Cổng nhân sự nội bộ</span>
              <a class="small" href="#/k1" style="text-decoration:none;display:inline-flex;align-items:center;gap:4px">${ico("arrowLeft", 13)} Cổng khách hàng</a>
            </div>
            <h2 style="font-size:24px;margin-bottom:4px">Đăng nhập hệ thống</h2>
            <p class="muted small">Sử dụng tài khoản nội bộ do Quản lý phòng khám cấp.</p>

            <form data-form style="margin-top:20px">
              <label class="field"><span class="lbl">Tên đăng nhập <span class="req">*</span></span>
                <input type="text" name="username" autocomplete="username" placeholder="letan01 / bacsi01 / quanly01" autofocus>
              </label>
              <label class="field"><span class="lbl">Mật khẩu <span class="req">*</span></span>
                <input type="password" name="password" autocomplete="current-password" placeholder="Nhập mật khẩu">
                <div class="err hidden" data-capslock role="status">${ico("alert", 14)} Phím Caps Lock đang bật — chú ý chữ hoa/thường.</div>
              </label>
              <div class="banner danger hidden" data-err role="alert"></div>
              <button class="btn primary block" type="submit" style="margin-top:6px">Đăng nhập ${ico("arrowRight", 15)}</button>
            </form>

            <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--line)">
              <div class="small muted" style="margin-bottom:8px">Điền nhanh tài khoản thử nghiệm:</div>
              <div class="row" style="gap:6px;flex-wrap:wrap">
                <button type="button" class="chip" data-quick="letan01">${ico("users", 13)} Lễ tân (letan01)</button>
                <button type="button" class="chip" data-quick="bacsi01">${ico("stethoscope", 13)} Bác sĩ (bacsi01)</button>
                <button type="button" class="chip" data-quick="quanly01">${ico("shield", 13)} Quản lý (quanly01)</button>
              </div>
            </div>

            <div class="banner info small" style="margin-top:16px;margin-bottom:0">
              <span class="b-ico">${ico("info", 16)}</span>
              <div>Tài khoản mẫu (mật khẩu <b>${demoPw}</b>): <b>letan01</b> · <b>bacsi01</b> · <b>quanly01</b>
              ${isMock() ? " · <i>Chế độ Mock</i>" : " · <i>Chế độ Live API</i>"}
              <div class="muted" style="margin-top:3px">Quên mật khẩu hoặc bị khóa? Liên hệ Quản lý phòng khám.</div></div>
            </div>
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
      const defaultHtml = `Đăng nhập ${ico("arrowRight", 15)}`;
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
        btn.innerHTML = defaultHtml;
      }
    });
    return null;
  },
};
