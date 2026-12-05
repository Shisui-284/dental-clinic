/** Tài khoản Cổng Khách hàng (Mục 4 trong BottomNav — SĐT xác thực, quyền riêng tư & Opt-out theo 5.2 §4.2). */
import { session, customerLogout } from "../core/session.js";
import { config } from "../config.js";
import { esc, toast, alertBanner } from "../core/ui.js";
import { shortPhone } from "../core/format.js";
import { ico } from "../core/icons.js";

export default {
  id: "account",
  title: "Tài khoản khách hàng",
  step: 0,
  async render() {
    const cust = session.customer;
    const isAuthed = !!cust?.token;

    return `
      <div class="cust-grid single">
        <section class="stack">
          <div class="card pad-lg">
            <div class="row" style="gap:10px;margin-bottom:6px">
              <div class="k-ico" style="width:42px;height:42px;border-radius:14px;background:var(--teal-50);color:var(--primary);display:grid;place-items:center">${ico("user", 20)}</div>
              <div>
                <h2 style="margin:0">Tài khoản &amp; Quyền riêng tư</h2>
                <div class="muted small">Xác thực bằng mã OTP gửi về số điện thoại, không cần nhớ mật khẩu.</div>
              </div>
            </div>

            ${isAuthed ? `
              <dl class="kv" style="margin:18px 0">
                <dt>Số điện thoại</dt><dd><b>${esc(shortPhone(cust.phone))}</b> <span class="tag done" style="margin-left:6px"><span class="tag-ico">${ico("check", 12)}</span>Đã xác thực OTP</span></dd>
                <dt>Trạng thái đặt lịch</dt><dd>${cust.isBlacklisted
                  ? `<span class="tag noshow"><span class="tag-ico">${ico("alertCircle", 12)}</span>Cần đặt lịch mới qua lễ tân</span>`
                  : `<span class="tag done"><span class="tag-ico">${ico("check", 12)}</span>Bình thường</span>`}</dd>
              </dl>
              <div class="row" style="gap:8px;flex-wrap:wrap">
                <a class="btn sm primary" href="#/k7">${ico("calendar", 14)} Lịch hẹn của tôi</a>
                <a class="btn sm" href="#/k8">${ico("fileText", 14)} Hồ sơ &amp; Tiến trình điều trị</a>
                <button type="button" class="btn sm danger" data-cust-logout>${ico("logout", 14)} Đăng xuất phiên OTP</button>
              </div>
            ` : `
              <div style="margin-top:16px">
                ${alertBanner({
                  kind: "info",
                  title: "Bạn chưa xác thực phiên OTP.",
                  text: "Hãy đặt lịch mới hoặc vào mục Lịch hẹn / Hồ sơ để xác thực số điện thoại bằng mã OTP 6 chữ số.",
                  actionHtml: `<div class="row" style="gap:8px;flex-wrap:wrap">
                    <a class="btn sm primary" href="#/k1">${ico("calendarPlus", 14)} Đặt lịch khám</a>
                    <a class="btn sm" href="#/k7">${ico("calendar", 14)} Xác thực xem lịch hẹn</a>
                  </div>`,
                })}
              </div>
            `}
          </div>

          <div class="card">
            <div class="card-title">${ico("shield", 16)} Quyền từ chối nhận tin CSKH (Opt-out)</div>
            <p class="small muted">Theo quy định bảo vệ dữ liệu cá nhân, bạn có quyền yêu cầu ngừng nhận tin nhắn chăm sóc sau khám, nhắc lịch tái khám hoặc chúc mừng sinh nhật bất cứ lúc nào.</p>
            <p class="small">Lưu ý: Mã OTP xác thực và thông báo xác nhận/đổi/hủy lịch khám vẫn được gửi để đảm bảo quyền lợi giao dịch.</p>
            <div class="banner warn small" style="margin-bottom:0">
              <span class="b-ico">${ico("phone", 16)}</span>
              <div>Để bật hoặc tắt tùy chọn <b>Từ chối nhận tin CSKH (Opt-out)</b>, vui lòng liên hệ lễ tân trực tiếp hoặc gọi hotline <b>${esc(config.hotline)}</b>.</div>
            </div>
          </div>

          <div class="card">
            <div class="card-title">${ico("shieldLock", 16)} Cổng nhân sự phòng khám</div>
            <p class="small muted">Dành riêng cho Lễ tân, Bác sĩ và Quản lý phòng khám.</p>
            <a class="btn sm" href="#/login">Đăng nhập Cổng nhân sự ${ico("arrowRight", 14)}</a>
          </div>
        </section>
      </div>`;
  },
  mount(root, ctx) {
    root.querySelector("[data-cust-logout]")?.addEventListener("click", () => {
      customerLogout();
      toast("Đã đăng xuất phiên khách hàng.", "ok");
      ctx.refresh();
    });
    return null;
  },
};
