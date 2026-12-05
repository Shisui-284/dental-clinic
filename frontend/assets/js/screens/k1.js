/** K1 — Nhập số điện thoại (5.2 §6.1 · LifePath-inspired Editorial Dental Hero) */
import { api } from "../api/index.js";
import { getDraft, setCustomerPhone, setDraft } from "../core/session.js";
import { navigate } from "../core/router.js";
import { esc } from "../core/ui.js";
import { ico } from "../core/icons.js";
import { config } from "../config.js";

export default {
  id: "k1",
  title: "Nhập số điện thoại",
  step: 1,
  async render() {
    const draft = getDraft();
    return `
      <section class="hero-clinic">
        <img class="hero-clinic-bg" src="assets/img/hero-dental.jpg" alt="" loading="eager">
        <div class="hero-clinic-body">
          <div class="hero-eyebrow">${ico("sparkles", 13)} Nha khoa chuẩn y khoa · ${esc(config.clinicName)}</div>
          <h1>Chăm sóc nụ cười <span class="tooth-inline">${ico("tooth", 20)}</span> nhẹ nhàng &amp; chủ động</h1>
          <p>Chọn dịch vụ minh bạch giá tham khảo, chọn bác sĩ quen thuộc và giữ khung giờ khám chỉ trong 2 phút.</p>
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <a class="btn btn-lime sm" href="#/k1" data-focus-phone>Đặt lịch ngay ${ico("arrowRight", 14)}</a>
            <a class="btn sm" href="#/k7" style="background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.24);color:#fff">${ico("calendar", 14)} Tra cứu lịch đã đặt</a>
          </div>
        </div>
        <div class="hero-stats">
          <div class="hero-stat-pill">
            <div class="k-ico" style="width:40px;height:40px;border-radius:12px;background:var(--lime-soft);color:var(--lime-ink);display:grid;place-items:center;flex:none">${ico("star", 18)}</div>
            <div>
              <div class="st-num">98%</div>
              <div class="st-lbl">Khách hàng hài lòng sau điều trị</div>
            </div>
          </div>
          <div class="hero-stat-pill">
            <div class="k-ico" style="width:40px;height:40px;border-radius:12px;background:var(--teal-50);color:var(--primary);display:grid;place-items:center;flex:none">${ico("clock", 18)}</div>
            <div>
              <div class="st-num">2 phút</div>
              <div class="st-lbl">Đặt lịch trực tuyến · Giữ chỗ 5 phút</div>
            </div>
          </div>
        </div>
      </section>

      <div class="cust-grid">
        <section class="card pad-lg">
          <div class="row" style="gap:8px;margin-bottom:8px">
            <span class="badge" style="background:var(--teal-50);color:var(--primary);border-color:#99F6E4">${ico("phone", 12)} Bước 1 / 5</span>
            <span class="small muted">Không cần mật khẩu — xác thực bằng OTP</span>
          </div>
          <h2 style="font-size:22px;margin-bottom:4px">Nhập số điện thoại để bắt đầu</h2>
          <p class="muted small">Hệ thống sẽ kiểm tra hồ sơ khám cũ (nếu có) và gợi ý bác sĩ gần nhất của bạn.</p>

          <form data-form style="margin-top:18px;max-width:460px">
            <label class="field">
              <span class="lbl">Số điện thoại <span class="req">*</span></span>
              <input type="tel" name="phone" inputmode="numeric" maxlength="10" placeholder="0912 345 678"
                     value="${esc(draft.phone || "")}" autocomplete="tel">
              <div class="help">Gồm 10 chữ số bắt đầu bằng 0. Bạn chỉ nhận mã OTP ở bước xác nhận cuối cùng.</div>
            </label>
            <div data-alert></div>
            <button class="btn primary block" type="submit" data-submit>Tiếp tục chọn dịch vụ ${ico("arrowRight", 15)}</button>
          </form>

          <div class="banner info" style="margin-top:22px;margin-bottom:0">
            <span class="b-ico">${ico("phone", 17)}</span>
            <div>
              <b>Cần hỗ trợ đặt lịch gấp?</b> Gọi hotline <b>${esc(config.hotline)}</b> (8:00–18:00 mỗi ngày).
              <div class="small muted" style="margin-top:3px">Nếu số điện thoại cần đặt qua lễ tân, hệ thống sẽ hướng dẫn cụ thể ngay tại đây.</div>
            </div>
          </div>
        </section>

        <aside class="stack">
          <div class="card">
            <div class="card-title">${ico("shield", 16)} Quyền lợi khi đặt lịch trực tuyến</div>
            <div class="col" style="gap:10px">
              <div class="row small" style="align-items:flex-start">
                <span style="color:var(--primary);margin-top:2px">${ico("checkCircle", 15)}</span>
                <span class="muted">Tự động nhận diện hồ sơ cũ &amp; gợi ý bác sĩ từng điều trị</span>
              </div>
              <div class="row small" style="align-items:flex-start">
                <span style="color:var(--primary);margin-top:2px">${ico("checkCircle", 15)}</span>
                <span class="muted">Xác thực OTP 6 chữ số bảo vệ dữ liệu cá nhân theo chuẩn y tế</span>
              </div>
              <div class="row small" style="align-items:flex-start">
                <span style="color:var(--primary);margin-top:2px">${ico("checkCircle", 15)}</span>
                <span class="muted">Nhận xác nhận lịch và nhắc hẹn tự động qua Zalo/SMS</span>
              </div>
            </div>
          </div>
          <div class="card" style="background:linear-gradient(145deg,#111817,#162927);color:#fff;border-color:transparent">
            <div class="card-title" style="color:#fff">${ico("calendarCheck", 16)} Đã có lịch hẹn?</div>
            <p class="small" style="color:#CBD5E1">Tra cứu trạng thái duyệt, đổi khung giờ hoặc hủy lịch đã đặt (trước giờ hẹn tối thiểu 4 giờ).</p>
            <a class="btn btn-lime block sm" href="#/k7">Xem lịch hẹn của tôi ${ico("arrowRight", 14)}</a>
          </div>
        </aside>
      </div>`;
  },
  mount(root) {
    const form = root.querySelector("[data-form]");
    const input = form.querySelector("input[name=phone]");
    const alertBox = root.querySelector("[data-alert]");
    const btn = root.querySelector("[data-submit]");
    const defaultBtnHtml = `Tiếp tục chọn dịch vụ ${ico("arrowRight", 15)}`;

    root.querySelector("[data-focus-phone]")?.addEventListener("click", (e) => {
      e.preventDefault();
      input.scrollIntoView({ behavior: "smooth", block: "center" });
      input.focus();
    });

    input.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "").slice(0, 10);
      input.classList.remove("invalid");
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      alertBox.innerHTML = "";
      const phone = input.value.trim();
      if (!/^0\d{9}$/.test(phone)) {
        input.classList.add("invalid");
        alertBox.innerHTML = `<div class="err">${ico("alertCircle", 14)} SĐT phải gồm 10 chữ số và bắt đầu bằng 0.</div>`;
        return;
      }
      btn.disabled = true;
      btn.textContent = "Đang kiểm tra...";
      try {
        const res = await api.checkPhone(phone);
        if (res.isBlacklisted) {
          alertBox.innerHTML = `<div class="banner warn"><span class="b-ico">${ico("alertCircle", 17)}</span><div><b>Số điện thoại này hiện bị hạn chế tự đặt lịch mới.</b>
            Vui lòng gọi <b>${esc(config.hotline)}</b> để lễ tân hỗ trợ đặt lịch hộ.
            <div style="margin-top:8px"><a class="btn sm" href="#/k7?phone=${encodeURIComponent(phone)}">Xem / quản lý lịch hẹn cũ của tôi</a></div></div></div>`;
          btn.disabled = false;
          btn.innerHTML = defaultBtnHtml;
          return;
        }
        setCustomerPhone(phone);
        setDraft({ phone, suggestedDoctorId: res.suggestedDoctorId || null });
        navigate("k2");
      } catch (ex) {
        alertBox.innerHTML = `<div class="banner danger"><span class="b-ico">${ico("alert", 17)}</span><div>${esc(ex.message || "Không kết nối được, thử lại.")}</div></div>`;
        btn.disabled = false;
        btn.innerHTML = defaultBtnHtml;
      }
    });

    setTimeout(() => input.focus(), 50);
    return null;
  },
};
