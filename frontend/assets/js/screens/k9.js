/** K9 — Trang đánh giá công khai qua one-time token (không cần đăng nhập, UC-CSKH-10, FR-30..31) */
import { api } from "../api/index.js";
import { navigate } from "../core/router.js";
import { esc } from "../core/ui.js";
import { ico } from "../core/icons.js";
import { fmtDateTime } from "../core/format.js";
import { config, isMock } from "../config.js";

const STAR_LABELS = ["", "Rất không hài lòng", "Không hài lòng", "Bình thường", "Hài lòng", "Rất hài lòng"];

export default {
  id: "k9",
  title: "Đánh giá buổi khám (K9)",
  step: 0,
  async render(ctx) {
    const token = (ctx.params.get("token") || "").trim();

    if (!token) {
      return `
        <div class="cust-grid single">
          <section class="card pad-lg" style="max-width:640px;margin:0 auto">
            <h2>Đánh giá buổi khám</h2>
            <p class="muted small">Nhập mã liên kết đánh giá (one-time token) được gửi qua Zalo ZNS/SMS sau buổi khám của bạn.</p>
            <form data-token-form class="row" style="gap:8px;margin-top:12px">
              <input type="text" name="token" placeholder="Dán mã token đánh giá..." value="${isMock() ? "DEMO-TOKEN-K9" : ""}">
              <button class="btn primary" type="submit">Mở biểu mẫu</button>
            </form>
            ${isMock() ? `<div class="help" style="margin-top:8px">Chế độ Mock: dùng <code>DEMO-TOKEN-K9</code> để xem thử hoặc <code>EXPIRED</code> để kiểm thử link hết hạn (410).</div>` : ""}
          </section>
        </div>`;
    }

    let info = null;
    let linkError = null;
    try {
      info = await api.publicFeedbackInfo(token);
    } catch (ex) {
      linkError = ex.message || "Liên kết đã được sử dụng hoặc không còn hiệu lực.";
    }

    if (linkError || !info) {
      return `
        <div class="cust-grid single">
          <section class="card pad-lg" style="max-width:640px;margin:0 auto;text-align:center">
            <div style="font-size:40px;margin-bottom:8px">⏳</div>
            <h2>Liên kết không còn hiệu lực</h2>
            <p class="muted">${esc(linkError)}</p>
            <p class="small muted">Mỗi liên kết đánh giá chỉ sử dụng một lần cho mỗi buổi khám. Nếu cần hỗ trợ thêm, vui lòng gọi <b>${esc(config.hotline)}</b>.</p>
            <div style="margin-top:16px">
              <a class="btn primary" href="#/k1">Về trang đặt lịch</a>
              <a class="btn" href="#/k8" style="margin-left:8px">Xem lịch sử khám</a>
            </div>
          </section>
        </div>`;
    }

    return `
      <div class="cust-grid single">
        <section class="card pad-lg" style="max-width:700px;margin:0 auto" data-k9-box>
          <div class="eyebrow small" style="color:var(--teal);font-weight:700;letter-spacing:.08em">${esc(info.clinicName || config.clinicName)}</div>
          <h1 style="margin:6px 0 4px">Đánh giá trải nghiệm buổi khám</h1>
          <p class="muted small">Ý kiến của quý khách giúp phòng khám nâng cao chất lượng điều trị và chăm sóc.</p>

          <div class="card" style="background:#F8FAFC;margin:14px 0">
            <dl class="kv">
              <dt>Thời gian khám</dt><dd><b>${fmtDateTime(info.appointmentTime)}</b></dd>
              <dt>Bác sĩ điều trị</dt><dd><b>${esc(info.doctorName || "—")}</b></dd>
              <dt>Dịch vụ đã thực hiện</dt><dd>${esc(info.services || "—")}</dd>
              <dt>Hotline hỗ trợ</dt><dd>${esc(info.hotline || config.hotline)}</dd>
            </dl>
          </div>

          <form data-fb-form>
            <div class="field">
              <span class="lbl">Quý khách hài lòng ở mức nào? <span class="req">*</span></span>
              <div class="row" style="gap:10px;margin:10px 0" data-stars>
                ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="btn" data-star="${n}" style="font-size:28px;padding:8px 14px;color:#F59E0B">★</button>`).join("")}
              </div>
              <div class="small" style="font-weight:600;color:var(--teal)" data-star-label>5/5 — Rất hài lòng</div>
            </div>

            <label class="field" style="margin-top:14px">
              <span class="lbl">Góp ý hoặc phản ánh sau khám (không bắt buộc)</span>
              <textarea name="comment" maxlength="1000" rows="4" data-comment placeholder="Quý khách có cảm thấy ê buốt, sưng đau hay góp ý gì về dịch vụ không?"></textarea>
              <div class="row small muted" style="justify-content:space-between;margin-top:4px">
                <span>Đánh giá không thể chỉnh sửa sau khi gửi.</span>
                <span data-char-count>0/1000</span>
              </div>
            </label>

            <div data-alert></div>
            <button class="btn primary block" type="submit" data-submit>Gửi đánh giá</button>
          </form>
        </section>
      </div>`;
  },
  mount(root, ctx) {
    const tokenForm = root.querySelector("[data-token-form]");
    if (tokenForm) {
      tokenForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const t = String(new FormData(tokenForm).get("token") || "").trim();
        if (t) navigate("k9", { token: t });
      });
      return null;
    }

    const form = root.querySelector("[data-fb-form]");
    if (!form) return null;

    const token = (ctx.params.get("token") || "").trim();
    const box = root.querySelector("[data-k9-box]");
    const alertBox = root.querySelector("[data-alert]");
    const commentEl = root.querySelector("[data-comment]");
    const countEl = root.querySelector("[data-char-count]");
    const submitBtn = root.querySelector("[data-submit]");
    let rating = 5;

    const paintStars = () => {
      root.querySelectorAll("[data-star]").forEach((b) => {
        const n = Number(b.dataset.star);
        b.textContent = n <= rating ? "★" : "☆";
        b.style.color = n <= rating ? "#F59E0B" : "#CBD5E1";
      });
      root.querySelector("[data-star-label]").textContent = `${rating}/5 — ${STAR_LABELS[rating]}`;
    };
    paintStars();

    root.querySelectorAll("[data-star]").forEach((b) => {
      b.onclick = () => { rating = Number(b.dataset.star); paintStars(); };
    });

    commentEl.addEventListener("input", () => {
      countEl.textContent = `${commentEl.value.length}/1000`;
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      alertBox.innerHTML = "";
      submitBtn.disabled = true;
      submitBtn.textContent = "Đang gửi...";
      try {
        const res = await api.submitPublicFeedback(token, { rating, comment: commentEl.value.trim() });
        box.innerHTML = `
          <div class="result-hero" style="padding:18px 0">
            <div class="icon">${ico("checkCircle", 30)}</div>
            <h1>Cảm ơn quý khách đã gửi đánh giá!</h1>
            <p class="muted">${esc(res?.message || "Phòng khám đã ghi nhận ý kiến của quý khách.")}</p>
            ${res?.needsAttention
              ? `<div class="banner warn" style="margin-top:14px;text-align:left">
                  <b>Phòng khám đã ghi nhận phản hồi cần ưu tiên:</b> Bộ phận CSKH và bác sĩ sẽ liên hệ hỗ trợ quý khách trong vòng <b>48 giờ làm việc</b>.
                 </div>`
              : ""}
            <div style="margin-top:18px">
              <a class="btn primary" href="#/k1">Về trang chủ đặt lịch</a>
              <a class="btn" href="#/k8" style="margin-left:8px">Xem lịch sử khám</a>
            </div>
          </div>`;
      } catch (ex) {
        alertBox.innerHTML = `<div class="banner danger">${esc(ex.message)}</div>`;
        submitBtn.disabled = false;
        submitBtn.textContent = "Gửi đánh giá";
      }
    });

    return null;
  },
};

