/** K8 — Cổng Khách hàng: Lịch sử khám, Tiến trình điều trị (Buổi X/Y) & Đánh giá buổi khám */
import { api } from "../api/index.js";
import { session, setCustomerAuth, setCustomerPhone, customerLogout } from "../core/session.js";
import { navigate } from "../core/router.js";
import { esc, toast, drawer, ticker, emptyState } from "../core/ui.js";
import { renderForbiddenMarkup } from "./forbidden.js";
import { fmtDate, fmtDateTime } from "../core/format.js";
import { isMock } from "../config.js";

const PROG_STATUS = {
  IN_PROGRESS: { label: "Đang điều trị", cls: "checked" },
  COMPLETED: { label: "Đã hoàn thành", cls: "done" },
  PAUSED: { label: "Tạm dừng", cls: "pending" },
  CANCELLED: { label: "Đã hủy", cls: "cancelled" },
};

export default {
  id: "k8",
  title: "Lịch sử khám & Tiến trình điều trị (K8)",
  step: 0,
  async render(ctx) {
    const phone = session.customer?.phone || ctx.params.get("phone") || "";

    if (!isMock() && !session.customer?.token) {
      return `
        <div class="cust-grid single">
          <section class="card pad-lg">
            <h2>Tra cứu Lịch sử khám & Tiến trình điều trị</h2>
            <p class="muted small">Để bảo vệ thông tin y tế cá nhân, vui lòng xác thực OTP cho số điện thoại đã đăng ký tại phòng khám.</p>
            <form data-otp-login style="max-width:520px;margin-top:12px">
              <label class="field"><span class="lbl">Số điện thoại <span class="req">*</span></span>
                <input type="tel" name="phone" inputmode="numeric" maxlength="10" placeholder="0912345678" value="${esc(phone)}">
              </label>
              <div data-otp-step class="hidden">
                <label class="field"><span class="lbl">Mã OTP (6 chữ số) <span class="req">*</span></span>
                  <input type="text" name="otp" inputmode="numeric" maxlength="6" placeholder="123456">
                </label>
                <div class="help" data-otp-help></div>
                <div class="row" style="gap:8px;margin:6px 0 10px">
                  <button type="button" class="btn sm" data-resend disabled>Gửi lại sau 60s</button>
                  <button type="button" class="btn sm ghost hidden" data-demo-otp>Điền mã demo</button>
                </div>
              </div>
              <div data-alert></div>
              <div class="row" style="margin-top:10px">
                <button class="btn primary" type="submit" data-send>Gửi mã OTP</button>
                <button class="btn primary hidden" type="submit" data-verify>Xác thực</button>
              </div>
            </form>
            <div style="margin-top:14px"><a class="small" href="#/k7">← Xem lịch hẹn sắp tới</a></div>
          </section>
        </div>`;
    }

    const targetPatientId = ctx.params.get("patientId");
    let patients = [];
    let error = null;
    try {
      if (targetPatientId) {
        const one = await api.customerPatientById(targetPatientId);
        patients = one ? [one] : [];
      } else {
        patients = await api.customerPatients();
      }
    } catch (ex) {
      if (ex?.status === 403 || ex?.code === "ACCESS_DENIED_SCOPE") {
        return renderForbiddenMarkup({
          reason: "Bạn không có quyền xem hồ sơ bệnh nhân này (ngoài phạm vi số điện thoại đã xác thực).",
          backHref: "#/k7",
          backLabel: "Về lịch hẹn của tôi",
        });
      }
      error = ex.message;
    }

    return `
      <div class="cust-grid single">
        <section class="stack">
          <div class="card">
            <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
              <div>
                <h2 style="margin:0">Hồ sơ khám & Tiến trình điều trị</h2>
                <div class="small muted">Tài khoản ${esc(phone || "Demo")} · Hiển thị kết quả điều trị, ngày tái khám đề xuất và tiến trình nhiều buổi (Buổi X/Y).</div>
              </div>
              <div class="row" style="gap:8px">
                <a class="btn sm" href="#/k7">Lịch hẹn của tôi</a>
                ${!isMock() ? `<button class="btn sm" data-logout-cust>Đăng xuất</button>` : ""}
                <a class="btn primary sm" href="#/k1">+ Đặt lịch mới</a>
              </div>
            </div>
          </div>

          ${error ? `<div class="banner danger">${esc(error)}</div>` : ""}

          ${patients.length ? patients.map((p) => `
            <div class="card">
              <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px">
                <div>
                  <h3 style="margin:0">${esc(p.fullName)} <span class="badge mono">${esc(p.patientCode || "")}</span></h3>
                  <div class="small muted">Năm sinh: ${esc(p.birthYear || "—")}${p.address ? ` · ${esc(p.address)}` : ""}</div>
                </div>
              </div>

              <div class="card-title">Tiến trình điều trị nhiều buổi <span class="count">${(p.treatmentProgresses || []).length}</span></div>
              ${(p.treatmentProgresses || []).length ? `
                <div class="grid-2" style="margin-bottom:16px">
                  ${p.treatmentProgresses.map((tp) => {
                    const pct = tp.totalSessions ? Math.min(100, Math.round((Number(tp.currentSession) / Number(tp.totalSessions)) * 100)) : 0;
                    const st = PROG_STATUS[tp.status] || { label: tp.status, cls: "cancelled" };
                    return `<div style="border:1px solid var(--line);border-radius:10px;padding:12px 14px">
                      <div class="row" style="gap:8px">
                        <b>${esc(tp.serviceName)}</b>
                        <div class="spacer"></div>
                        <span class="tag ${st.cls}">${esc(st.label)}</span>
                      </div>
                      <div class="row" style="margin-top:8px;gap:10px">
                        <b style="color:var(--teal)">${esc(tp.progressDisplay || `Buổi ${tp.currentSession}/${tp.totalSessions}`)}</b>
                        <div class="grow" style="height:8px;background:#E5E7EB;border-radius:99px;overflow:hidden">
                          <div style="width:${pct}%;height:100%;background:var(--teal)"></div>
                        </div>
                        <span class="small muted">${pct}%</span>
                      </div>
                      <div class="small muted" style="margin-top:6px">
                        Bắt đầu: ${fmtDate(tp.startDate)}${tp.expectedEnd ? ` · Dự kiến hoàn tất: ${fmtDate(tp.expectedEnd)}` : ""}
                      </div>
                    </div>`;
                  }).join("")}
                </div>` : `<div class="small muted" style="margin-bottom:16px">Chưa có lộ trình điều trị nhiều buổi nào.</div>`}

              <div class="card-title">Lịch sử buổi khám đã hoàn tất <span class="count">${(p.visitHistory || []).length}</span></div>
              ${(p.visitHistory || []).length ? `
                <table class="table">
                  <thead><tr><th>Thời gian</th><th>Bác sĩ</th><th>Dịch vụ</th><th>Kết quả điều trị</th><th>Tái khám đề xuất</th><th>Đánh giá</th></tr></thead>
                  <tbody>
                    ${p.visitHistory.map((v) => `<tr>
                      <td class="small"><b>${fmtDateTime(v.appointmentTime)}</b><div class="muted mono">${esc(v.appointmentCode || "")}</div></td>
                      <td class="small">${esc(v.doctorName || "—")}</td>
                      <td class="small">${esc(v.services || "—")}</td>
                      <td class="small">${esc(v.treatmentResult || "—")}</td>
                      <td class="small">${v.nextAppointmentDate ? `<b>${fmtDate(v.nextAppointmentDate)}</b>` : "—"}</td>
                      <td class="nowrap">
                        ${v.hasFeedback
                          ? '<span class="tag done">Đã đánh giá</span>'
                          : `<button class="btn sm primary" data-rate="${esc(v.appointmentId)}" data-doctor="${esc(v.doctorName || "")}" data-services="${esc(v.services || "")}">Đánh giá</button>
                             ${v.feedbackToken ? `<a class="btn sm ghost" href="#/k9?token=${encodeURIComponent(v.feedbackToken)}" title="Mở trang đánh giá công khai K9">Link K9</a>` : ""}`}
                      </td>
                    </tr>`).join("")}
                  </tbody>
                </table>` : emptyState({ icon: "fileText", title: "Chưa phát sinh dữ liệu điều trị", text: "Hồ sơ này chưa có buổi khám nào hoàn tất.", ctaLabel: "Đặt lịch khám", ctaHref: "#/k1" })}
            </div>`).join("")
            : emptyState({ icon: "fileText", title: "Chưa phát sinh dữ liệu điều trị", text: "Chưa có hồ sơ bệnh nhân nào gắn với số điện thoại này.", ctaLabel: "Đặt lịch khám ngay", ctaHref: "#/k1" })}
        </section>
      </div>`;
  },
  mount(root, ctx) {
    const otpForm = root.querySelector("[data-otp-login]");
    if (otpForm) {
      const alertBox = otpForm.querySelector("[data-alert]");
      const step = otpForm.querySelector("[data-otp-step]");
      const help = otpForm.querySelector("[data-otp-help]");
      const sendBtn = otpForm.querySelector("[data-send]");
      const verifyBtn = otpForm.querySelector("[data-verify]");
      const resendBtn = otpForm.querySelector("[data-resend]");
      const demoBtn = otpForm.querySelector("[data-demo-otp]");
      const phoneInput = otpForm.querySelector('input[name="phone"]');
      const otpInput = otpForm.querySelector('input[name="otp"]');
      let currentPhone = "";
      let demoCode = null;
      let resendLeft = 0;

      phoneInput.addEventListener("input", () => { phoneInput.value = phoneInput.value.replace(/\D/g, "").slice(0, 10); });
      otpInput.addEventListener("input", () => { otpInput.value = otpInput.value.replace(/\D/g, "").slice(0, 6); });

      const stopTick = ticker(() => {
        if (resendLeft > 0) {
          resendLeft -= 1;
          resendBtn.disabled = resendLeft > 0;
          resendBtn.textContent = resendLeft > 0 ? `Gửi lại sau ${resendLeft}s` : "Gửi lại mã";
        }
      }, 1000);

      async function doSendOtp(p, isResend = false) {
        alertBox.innerHTML = "";
        if (!/^0\d{9}$/.test(p)) {
          alertBox.innerHTML = `<div class="banner danger">SĐT phải gồm 10 chữ số, bắt đầu bằng 0.</div>`;
          return;
        }
        sendBtn.disabled = true;
        resendBtn.disabled = true;
        if (!isResend) sendBtn.textContent = "Đang gửi...";
        try {
          const r = await api.requestOtp(p, "LOGIN");
          currentPhone = p;
          demoCode = r.prototypeOtp || null;
          resendLeft = r.resendAfter ?? 60;
          step.classList.remove("hidden");
          sendBtn.classList.add("hidden");
          verifyBtn.classList.remove("hidden");
          demoBtn.classList.toggle("hidden", !demoCode);
          resendBtn.disabled = true;
          resendBtn.textContent = `Gửi lại sau ${resendLeft}s`;
          help.textContent = `Đã gửi mã tới ${p}. Mã hết hạn sau ${Math.ceil((r.expiresIn || 300) / 60)} phút.`
            + (demoCode ? ` Mã demo (prototype): ${demoCode}.` : "");
          otpInput.focus();
        } catch (ex) {
          if (ex?.code === "OTP_RESEND_COOLDOWN" && resendLeft <= 0) resendLeft = 60;
          alertBox.innerHTML = `<div class="banner danger">${esc(ex.message)}</div>`;
          sendBtn.disabled = false;
          sendBtn.textContent = "Gửi mã OTP";
        }
      }

      resendBtn.onclick = () => doSendOtp(currentPhone || phoneInput.value.trim(), true);
      demoBtn.onclick = () => { if (demoCode) { otpInput.value = demoCode; otpInput.focus(); } };

      otpForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        alertBox.innerHTML = "";
        const fd = new FormData(otpForm);
        const p = String(fd.get("phone") || "").replace(/\D/g, "");
        const code = String(fd.get("otp") || "").replace(/\D/g, "");
        if (step.classList.contains("hidden") || !code) { await doSendOtp(p, false); return; }
        if (!/^\d{6}$/.test(code)) { alertBox.innerHTML = `<div class="banner danger">Nhập đủ 6 chữ số OTP.</div>`; return; }
        verifyBtn.disabled = true;
        verifyBtn.textContent = "Đang xác thực...";
        try {
          const auth = await api.verifyOtp({ phone: currentPhone || p, code, purpose: "LOGIN" });
          setCustomerAuth(auth);
          setCustomerPhone(currentPhone || p);
          navigate("k8");
        } catch (ex) {
          alertBox.innerHTML = `<div class="banner danger">${esc(ex.message)}</div>`;
          verifyBtn.disabled = false;
          verifyBtn.textContent = "Xác thực";
        }
      });
      return () => stopTick();
    }

    root.querySelector("[data-logout-cust]")?.addEventListener("click", () => {
      customerLogout();
      toast("Đã đăng xuất.", "ok");
      navigate("k8");
    });

    root.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-rate]");
      if (!btn) return;
      openFeedbackDrawer(btn.dataset.rate, btn.dataset.doctor, btn.dataset.services, ctx);
    });

    return null;
  },
};

function openFeedbackDrawer(appointmentId, doctorName, services, ctx) {
  let rating = 5;
  const labels = ["", "Rất không hài lòng", "Không hài lòng", "Bình thường", "Hài lòng", "Rất hài lòng"];
  const d = drawer({
    title: "Đánh giá buổi khám",
    sub: `${esc(doctorName || "Bác sĩ")} · ${esc(services || "")}`,
    body: `
      <div class="field">
        <span class="lbl">Mức độ hài lòng <span class="req">*</span></span>
        <div class="row" style="gap:8px;margin:8px 0" data-stars>
          ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="btn" data-star="${n}" style="font-size:22px;padding:6px 12px;color:#F59E0B">★</button>`).join("")}
        </div>
        <div class="small muted" data-star-label>5/5 — Rất hài lòng</div>
      </div>
      <label class="field">
        <span class="lbl">Nhận xét của bạn (tối đa 1.000 ký tự)</span>
        <textarea data-comment maxlength="1000" rows="4" placeholder="Chia sẻ trải nghiệm hoặc triệu chứng sau điều trị nếu có..."></textarea>
        <div class="help">Đánh giá ≤ 3 sao hoặc có dấu hiệu bất thường sau khám sẽ được phòng khám ưu tiên liên hệ hỗ trợ trong 48 giờ làm việc.</div>
      </label>`,
    footer: `<button class="btn" data-cancel>Đóng</button><div class="spacer"></div>
      <button class="btn primary" data-submit>Gửi đánh giá</button>`,
  });

  const paintStars = () => {
    d.root.querySelectorAll("[data-star]").forEach((b) => {
      const n = Number(b.dataset.star);
      b.textContent = n <= rating ? "★" : "☆";
      b.style.color = n <= rating ? "#F59E0B" : "#9CA3AF";
    });
    d.root.querySelector("[data-star-label]").textContent = `${rating}/5 — ${labels[rating]}`;
  };
  paintStars();

  d.root.querySelectorAll("[data-star]").forEach((b) => {
    b.onclick = () => { rating = Number(b.dataset.star); paintStars(); };
  });
  d.root.querySelector("[data-cancel]").onclick = () => d.close();
  const submitBtn = d.root.querySelector("[data-submit]");
  submitBtn.onclick = async () => {
    submitBtn.disabled = true;
    submitBtn.textContent = "Đang gửi...";
    try {
      const comment = d.root.querySelector("[data-comment]").value.trim();
      const res = await api.submitCustomerFeedback(appointmentId, { rating, comment });
      toast(res?.message || "Cảm ơn quý khách đã đánh giá!", res?.needsAttention ? "warn" : "ok");
      d.close();
      ctx.refresh();
    } catch (ex) {
      toast(ex.message, "err");
      submitBtn.disabled = false;
      submitBtn.textContent = "Gửi đánh giá";
    }
  };
}

