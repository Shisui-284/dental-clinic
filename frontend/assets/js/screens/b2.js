/** B2 — Bác sĩ: phản hồi các việc CSKH lễ tân chuyển sang "Cần hỗ trợ chuyên môn". */
import { api } from "../api/index.js";
import { esc, toast, drawer } from "../core/ui.js";
import { fmtDateTime, shortPhone } from "../core/format.js";

const TASK_TYPE = {
  POST_VISIT_CHECK: "Hỏi thăm sau khám",
  RECALL: "Nhắc tái khám",
  CONFIRM_CALL: "Gọi xác nhận lịch",
  REMINDER: "Nhắc lịch hẹn",
};

export default {
  id: "b2",
  title: "Hỗ trợ chuyên môn (B2)",
  staff: true,
  async render() {
    let items = [];
    let error = null;
    try {
      items = await api.doctorCareTasks();
    } catch (ex) {
      error = ex.message;
    }

    const now = Date.now();
    const overdue = items.filter((t) => t.overdue).length;
    const soon = items.filter((t) => !t.overdue && t.slaDeadline
      && new Date(t.slaDeadline).getTime() - now <= 8 * 3600000).length;

    return `
      <div class="page-head">
        <div>
          <h1>Việc cần hỗ trợ chuyên môn</h1>
          <div class="sub">Lễ tân chuyển các ca khách báo bất thường sang bác sĩ. Phản hồi xong, việc trở về trạng thái Đang xử lý để lễ tân gọi lại và đóng.</div>
        </div>
      </div>

      ${error ? `<div class="banner danger">${esc(error)}</div>` : ""}

      <div class="kpi">
        <div class="k"><span>Chờ bạn phản hồi</span><b>${items.length}</b></div>
        <div class="k"><span>Sắp quá hạn (≤ 8 giờ)</span><b style="color:var(--danger)">${soon}</b></div>
        <div class="k"><span>Đã quá hạn SLA</span><b style="color:var(--danger)">${overdue}</b></div>
      </div>

      <div class="card" style="padding:0;overflow:hidden">
        <table class="table">
          <thead><tr><th>Bệnh nhân</th><th>Loại việc</th><th>Lịch hẹn</th><th>Yêu cầu của lễ tân</th><th>Hạn SLA</th><th>Phụ trách</th><th></th></tr></thead>
          <tbody>
            ${items.length ? items.map((t) => `<tr>
              <td><b>${esc(t.patientName || "—")}</b><div class="small muted">${esc(shortPhone(t.phone) || "")}</div></td>
              <td><b>${esc(TASK_TYPE[t.taskType] || t.taskType)}</b><div class="small muted">${esc(t.doctorName || "")}</div></td>
              <td class="small">${t.appointmentTime ? fmtDateTime(t.appointmentTime) : "—"}</td>
              <td class="small">${esc(t.medicalRequestNote || "—")}</td>
              <td class="small">${t.slaDeadline ? fmtDateTime(t.slaDeadline) : "—"}${t.overdue ? `<div class="small" style="color:var(--danger)">Quá hạn</div>` : ""}</td>
              <td class="small">${esc(t.assigneeName || "Chưa gán")}</td>
              <td class="nowrap"><button class="btn sm primary" data-respond="${esc(t.taskId)}">Phản hồi</button></td>
            </tr>`).join("") : `<tr><td colspan="7"><div class="empty" style="border:0"><b>Không có việc nào chờ bạn.</b>Khi lễ tân chuyển việc sang Cần hỗ trợ chuyên môn, việc sẽ xuất hiện ở đây.</div></td></tr>`}
          </tbody>
        </table>
      </div>`;
  },
  mount(root, ctx) {
    root.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-respond]");
      if (!btn) return;
      let task = null;
      try {
        const all = await api.doctorCareTasks();
        task = all.find((t) => String(t.taskId) === btn.dataset.respond) || null;
      } catch (ex) {
        toast(ex.message, "err");
        return;
      }
      if (!task) {
        toast("Việc không còn chờ hỗ trợ chuyên môn.", "err");
        ctx.refresh();
        return;
      }
      openResponse(task, ctx);
    });
  },
};

function openResponse(t, ctx) {
  const d = drawer({
    title: esc(TASK_TYPE[t.taskType] || t.taskType),
    sub: `${esc(t.patientName || "")} · ${esc(t.phone || "")}`,
    body: `
      <dl class="kv">
        <dt>Lịch hẹn</dt><dd>${t.appointmentTime ? fmtDateTime(t.appointmentTime) : "—"}</dd>
        <dt>Bác sĩ khám</dt><dd>${esc(t.doctorName || "—")}</dd>
        <dt>Hạn SLA</dt><dd>${t.slaDeadline ? fmtDateTime(t.slaDeadline) : "—"}${t.overdue ? ' <span class="tag noshow">Quá hạn</span>' : ""}</dd>
        <dt>Phụ trách</dt><dd>${esc(t.assigneeName || "—")}</dd>
        <dt>Yêu cầu của lễ tân</dt><dd>${esc(t.medicalRequestNote || "—")}</dd>
      </dl>
      <hr class="sep">
      <label class="field"><span class="lbl">Phản hồi chuyên môn <span class="req">*</span></span>
        <textarea data-note placeholder="VD: Vết thương lành bình thường, dặn khách súc miệng nước muối, hẹn tái khám sau 7 ngày."></textarea>
        <div class="help">Lễ tân sẽ đọc phản hồi này để gọi lại cho khách và đóng việc.</div>
      </label>`,
    footer: `<button class="btn" data-dismiss>Đóng</button><div class="spacer"></div>
      <button class="btn primary" data-send>Gửi phản hồi</button>`,
  });

  d.root.querySelector("[data-dismiss]").onclick = () => d.close();
  const btn = d.root.querySelector("[data-send]");
  btn.onclick = async () => {
    const note = d.root.querySelector("[data-note]").value.trim();
    if (!note) {
      toast("Bắt buộc nhập phản hồi chuyên môn.", "err");
      return;
    }
    btn.disabled = true;
    btn.textContent = "Đang gửi...";
    try {
      await api.medicalResponse(t.taskId, note);
      toast("Đã gửi phản hồi chuyên môn.", "ok");
      d.close();
      ctx.refresh();
    } catch (ex) {
      toast(ex.message, "err");
      btn.disabled = false;
      btn.textContent = "Gửi phản hồi";
    }
  };
}
