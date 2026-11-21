/** Q5 — Quản lý: báo cáo CSKH theo kỳ + kiểm soát nội dung đã ẩn (audit). */
import { api } from "../api/index.js";
import { esc, toast, drawer } from "../core/ui.js";
import { fmtDateTime } from "../core/format.js";

const TASK_STATUS = {
  WAITING: "Chờ chăm sóc",
  IN_PROGRESS: "Đang xử lý",
  NEEDS_MEDICAL: "Cần hỗ trợ chuyên môn",
  CLOSED: "Đã đóng",
};

const TASK_TYPE = {
  POST_VISIT_CHECK: "Hỏi thăm sau khám",
  RECALL: "Nhắc tái khám",
  CONFIRM_CALL: "Gọi xác nhận lịch",
  REMINDER: "Nhắc lịch hẹn",
};

const CMP_STATUS = {
  OPEN: "Mở",
  IN_PROGRESS: "Đang xử lý",
  WAITING_RESPONSE: "Chờ phản hồi",
  CLOSED: "Đã đóng",
};

const NOTIF_STATUS = {
  SUCCESS: "Đã gửi",
  FAILED: "Lỗi",
  SKIPPED: "Bỏ qua",
  PENDING: "Chờ gửi",
  QUEUED: "Chờ gửi",
};

const CHANNEL = { ZALO_ZNS: "Zalo ZNS", SMS: "SMS" };

export default {
  id: "q5",
  title: "Báo cáo CSKH (Q5)",
  staff: true,
  async render(ctx) {
    const from = ctx.params.get("from") || "";
    const to = ctx.params.get("to") || "";
    const iso = (d, endOfDay) => (d ? new Date(`${d}T${endOfDay ? "23:59:59" : "00:00:00"}`).toISOString() : undefined);

    let report = null;
    let hiddenFeedback = [];
    let hiddenComplaints = [];
    let error = null;

    if (from && to && from > to) {
      error = "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.";
    } else {
      try {
        report = await api.managerCareSummary({ from: iso(from), to: iso(to, true) });
        const [f, c] = await Promise.all([
          api.careFeedback({ includeHidden: true, size: 100 }),
          api.careComplaints({ includeHidden: true, size: 100 }),
        ]);
        hiddenFeedback = (f.items || []).filter((x) => x.hidden);
        hiddenComplaints = (c.items || []).filter((x) => x.hidden);
      } catch (ex) { error = ex.message; }
    }

    return `
      <div class="page-head">
        <div>
          <h1>Báo cáo CSKH</h1>
          <div class="sub">Số liệu công việc, đánh giá, khiếu nại và tỷ lệ gửi tin. Bộ lọc thời gian áp dụng cho các chỉ số tổng hợp.</div>
        </div>
        <div class="spacer"></div>
        <form class="row" data-range style="gap:8px">
          <label class="row small">Từ <input type="date" name="from" value="${esc(from)}" style="width:150px;height:36px"></label>
          <label class="row small">Đến <input type="date" name="to" value="${esc(to)}" style="width:150px;height:36px"></label>
          <button class="btn primary sm" type="submit">Xem báo cáo</button>
          ${from || to ? '<a class="btn sm" href="#/q5">Xoá lọc</a>' : ""}
        </form>
      </div>

      ${error ? `<div class="banner danger">${esc(error)}</div>` : ""}

      ${report ? `
        <div class="kpi">
          <div class="k"><span>Điểm đánh giá TB</span><b>${report.averageRating != null ? report.averageRating.toFixed(2) : "—"}</b></div>
          <div class="k"><span>Phản hồi</span><b>${report.feedbackCount ?? 0}</b></div>
          <div class="k"><span>Cảnh báo đỏ</span><b style="color:var(--danger)">${report.alertFeedbackCount ?? 0}</b></div>
          <div class="k"><span>Việc quá hạn</span><b style="color:var(--danger)">${report.overdueOpenTasks ?? 0}</b></div>
          <div class="k"><span>Tỷ lệ gửi tin</span><b>${report.notificationSuccessRate != null ? Math.round(report.notificationSuccessRate * 100) + "%" : "—"}</b></div>
        </div>

        <div class="grid-form">
          <section class="stack">
            ${breakdown("Việc theo trạng thái", report.tasksByStatus, TASK_STATUS)}
            ${breakdown("Việc theo loại", report.tasksByType, TASK_TYPE)}
          </section>
          <section class="stack">
            ${breakdown("Khiếu nại theo trạng thái", report.complaintsByStatus, CMP_STATUS)}
            ${breakdownNested("Tin theo kênh & trạng thái", report.notificationsByChannelAndStatus, CHANNEL, NOTIF_STATUS)}
          </section>
        </div>

        <div class="card" style="margin-top:16px;padding:0;overflow:hidden">
          <div class="card-title" style="padding:14px 14px 0">Việc đang quá hạn SLA <span class="count">${(report.overdueTasks || []).length}</span></div>
          ${(report.overdueTasks || []).length ? `<table class="table">
            <thead><tr><th>Loại việc</th><th>Bệnh nhân</th><th>Hạn SLA</th><th>Phụ trách</th><th>Trạng thái</th></tr></thead>
            <tbody>${report.overdueTasks.map((t) => `<tr>
              <td><b>${esc(TASK_TYPE[t.taskType] || t.taskType)}</b></td>
              <td>${esc(t.patientName || "—")}<div class="small muted">${esc(t.phone || "")}</div></td>
              <td class="small">${t.slaDeadline ? fmtDateTime(t.slaDeadline) : "—"}<div class="small" style="color:var(--danger)">${t.overdueMinutes ? "Quá " + Math.floor(Number(t.overdueMinutes) / 1440) + " ngày" : "Quá hạn"}</div></td>
              <td class="small">${esc(t.assigneeName || "Chưa gán")}</td>
              <td><span class="tag noshow">${esc(TASK_STATUS[t.status] || t.status || "—")}</span></td>
            </tr>`).join("")}</tbody>
          </table>` : `<div class="empty" style="border:0"><b>Không có việc quá hạn.</b></div>`}
        </div>

        <div class="card" style="margin-top:16px">
          <div class="card-title">Nội dung đã ẩn (audit) <span class="count">${hiddenFeedback.length + hiddenComplaints.length}</span></div>
          <div class="small muted" style="margin-top:-6px;margin-bottom:10px">Ẩn không xoá dữ liệu. Mọi lần ẩn/hiện đều bắt buộc lý do và được ghi audit ở backend.</div>
          ${hiddenFeedback.length + hiddenComplaints.length ? `<div class="stack">
            ${hiddenFeedback.map((f) => `<div style="border:1px solid var(--line);border-radius:10px;padding:10px 12px">
              <div class="row">
                <b>Phản hồi #${esc(f.feedbackId)}</b>
                <span class="small muted">${esc(f.patientName || "—")} · ${f.ratingScore ?? "—"}/5 · ${fmtDateTime(f.createdAt)}</span>
                <div class="spacer"></div>
                <button class="btn sm" data-unhide-feedback="${esc(f.feedbackId)}">Hiện lại</button>
              </div>
              <div class="small" style="margin-top:4px">${esc(f.comment || "—")}</div>
            </div>`).join("")}
            ${hiddenComplaints.map((c) => `<div style="border:1px solid var(--line);border-radius:10px;padding:10px 12px">
              <div class="row">
                <b>Khiếu nại #${esc(c.complaintId)}</b>
                <span class="small muted">${esc(c.patientName || "—")} · ${esc(CMP_STATUS[c.status] || c.status || "—")} · ${fmtDateTime(c.createdAt)}</span>
                <div class="spacer"></div>
                <button class="btn sm" data-unhide-complaint="${esc(c.complaintId)}">Hiện lại</button>
              </div>
              <div class="small" style="margin-top:4px">${esc(c.content || "—")}</div>
            </div>`).join("")}
          </div>` : `<div class="small muted">Không có nội dung nào bị ẩn.</div>`}
        </div>` : ""}`;
  },
  mount(root, ctx) {
    const form = root.querySelector("[data-range]");
    form.onsubmit = (e) => {
      e.preventDefault();
      const from = form.querySelector('input[name="from"]').value;
      const to = form.querySelector('input[name="to"]').value;
      ctx.navigate("q5", { ...(from ? { from } : {}), ...(to ? { to } : {}) });
    };

    root.addEventListener("click", async (e) => {
      const fb = e.target.closest("[data-unhide-feedback]");
      if (fb) {
        const reason = await askReason("Hiển thị lại phản hồi", `Phản hồi #${fb.dataset.unhideFeedback}`);
        if (!reason) return;
        try {
          await api.unhideFeedback(fb.dataset.unhideFeedback, reason);
          toast("Đã hiển thị lại phản hồi.", "ok");
          ctx.refresh();
        } catch (ex) { toast(ex.message, "err"); }
        return;
      }
      const cp = e.target.closest("[data-unhide-complaint]");
      if (cp) {
        const reason = await askReason("Hiển thị lại khiếu nại", `Khiếu nại #${cp.dataset.unhideComplaint}`);
        if (!reason) return;
        try {
          await api.unhideComplaint(cp.dataset.unhideComplaint, reason);
          toast("Đã hiển thị lại khiếu nại.", "ok");
          ctx.refresh();
        } catch (ex) { toast(ex.message, "err"); }
      }
    });
  },
};

function breakdown(title, obj, labels) {
  const rows = Object.entries(obj || {});
  return `<div class="card">
    <div class="card-title">${esc(title)}</div>
    ${rows.length ? `<table class="table">
      <thead><tr><th>Nhóm</th><th style="width:80px">Số lượng</th></tr></thead>
      <tbody>${rows.map(([k, v]) => `<tr><td>${esc(labels[k] || k)}</td><td><b>${Number(v) || 0}</b></td></tr>`).join("")}</tbody>
    </table>` : `<div class="small muted">Chưa có dữ liệu.</div>`}
  </div>`;
}

function breakdownNested(title, obj, outerLabels, innerLabels) {
  const rows = [];
  Object.entries(obj || {}).forEach(([k, v]) => {
    if (v && typeof v === "object") {
      Object.entries(v).forEach(([k2, v2]) => rows.push([`${outerLabels[k] || k} · ${innerLabels[k2] || k2}`, v2]));
    } else {
      rows.push([outerLabels[k] || k, v]);
    }
  });
  return `<div class="card">
    <div class="card-title">${esc(title)}</div>
    ${rows.length ? `<table class="table">
      <thead><tr><th>Nhóm</th><th style="width:80px">Số lượng</th></tr></thead>
      <tbody>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${Number(v) || 0}</b></td></tr>`).join("")}</tbody>
    </table>` : `<div class="small muted">Chưa có dữ liệu.</div>`}
  </div>`;
}

function askReason(title, sub) {
  return new Promise((resolve) => {
    const d = drawer({
      title,
      sub: esc(sub),
      body: `<label class="field"><span class="lbl">Lý do <span class="req">*</span></span>
        <textarea data-reason placeholder="VD: Nội dung đã được xử lý, khách đồng ý bỏ ẩn."></textarea></label>`,
      footer: `<button class="btn" data-cancel>Hủy</button><div class="spacer"></div>
        <button class="btn primary" data-ok>Xác nhận</button>`,
    });
    let done = false;
    const finish = (v) => { if (done) return; done = true; d.close(); resolve(v); };
    d.root.querySelector("[data-cancel]").onclick = () => finish(null);
    d.root.querySelector("[data-ok]").onclick = () => {
      const v = d.root.querySelector("[data-reason]").value.trim();
      if (!v) { toast("Bắt buộc nhập lý do.", "err"); return; }
      finish(v);
    };
  });
}
