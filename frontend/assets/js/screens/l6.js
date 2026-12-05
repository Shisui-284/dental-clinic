/** L6 — Phản hồi & khiếu nại CSKH (lễ tân/quản lý). */
import { api } from "../api/index.js";
import { esc, toast, drawer, pager } from "../core/ui.js";
import { ico } from "../core/icons.js";
import { fmtDateTime } from "../core/format.js";
import { hasStaffRole } from "../core/session.js";

const COMPLAINT_STATUS = {
  OPEN: { label: "Mở", tag: "pending" },
  IN_PROGRESS: { label: "Đang xử lý", tag: "checked" },
  WAITING_RESPONSE: { label: "Chờ phản hồi", tag: "pending" },
  CLOSED: { label: "Đã đóng", tag: "done" },
};

const SEVERITY = {
  LOW: { label: "Thấp", tag: "cancelled" },
  MEDIUM: { label: "Trung bình", tag: "pending" },
  HIGH: { label: "Cao", tag: "noshow" },
};

function stars(n) {
  const k = Number(n) || 0;
  return `<span title="${k}/5 sao">${"★".repeat(k)}${"☆".repeat(Math.max(0, 5 - k))}</span>`;
}

export default {
  id: "l6",
  title: "Phản hồi & khiếu nại",
  staff: true,
  async render(ctx) {
    const tab = ctx.params.get("tab") === "complaints" ? "complaints" : "feedback";
    const alertOnly = ctx.params.get("alert") === "1";
    const cstatus = ctx.params.get("cstatus") || "";
    const manager = hasStaffRole("MANAGER");
    const fpage = Math.max(0, Number(ctx.params.get("fpage")) || 0);
    const cpage = Math.max(0, Number(ctx.params.get("cpage")) || 0);
    const size = 20;
    let dashboard = null;
    let feedback = { items: [], total: 0 };
    let complaints = { items: [], total: 0 };
    let report = null;
    let error = null;
    try {
      const [d, f, c] = await Promise.all([
        api.careDashboard(),
        api.careFeedback({ alertOnly, includeHidden: manager, page: fpage, size }),
        api.careComplaints({ ...(cstatus ? { status: cstatus } : {}), includeHidden: manager, page: cpage, size }),
      ]);
      dashboard = d;
      feedback = f;
      complaints = c;
      if (manager) report = await api.managerCareSummary().catch(() => null);
    } catch (ex) { error = ex.message; }

    return `
      <div class="page-head">
        <div>
          <h1>Phản hồi & khiếu nại</h1>
          <div class="sub">Theo dõi đánh giá sau khám, cảnh báo đỏ và xử lý khiếu nại trong hạn 48 giờ làm việc.</div>
        </div>
        <div class="spacer"></div>
        ${!manager ? `<button class="btn sm primary" data-new-complaint>+ Ghi nhận khiếu nại</button>` : ""}
      </div>

      ${manager ? `<div class="banner info"><span class="b-ico">${ico("shield", 17)}</span><div><b>Chế độ giám sát Quản lý:</b> Bạn có quyền xem toàn bộ phản hồi/khiếu nại và thực hiện <b>Ẩn/Hiện nội dung</b> kèm lý do bắt buộc (không xóa vật lý, ghi Audit Log).</div></div>` : ""}
      ${error ? `<div class="banner danger">${esc(error)}</div>` : ""}

      ${dashboard ? `<div class="kpi">
        <div class="k"><span>Cảnh báo đỏ</span><b style="color:var(--danger)">${dashboard.alertFeedbacks}</b></div>
        <div class="k"><span>Khiếu nại mở</span><b>${dashboard.openComplaints}</b></div>
        <div class="k"><span>Khiếu nại quá hạn</span><b>${dashboard.overdueComplaints}</b></div>
        <div class="k"><span>Tin gửi lỗi 24h</span><b>${dashboard.failedNotifications24h}</b></div>
      </div>` : ""}

      ${dashboard && dashboard.redAlerts.length ? `<div class="banner danger"><b>Cảnh báo đỏ:</b> ${dashboard.redAlerts.map((f) => `${esc(f.patientName || "")} (${f.ratingScore}★)`).join(" · ")}</div>` : ""}

      ${manager && report ? `<div class="card" style="margin-bottom:14px">
        <div class="card-title">Báo cáo CSKH</div>
        <div class="small">Điểm trung bình <b>${report.averageRating != null ? report.averageRating.toFixed(2) : "—"}</b> · Phản hồi <b>${report.feedbackCount}</b> · Cảnh báo <b>${report.alertFeedbackCount}</b> · Việc quá hạn <b>${report.overdueOpenTasks}</b> · Tỷ lệ gửi tin thành công <b>${report.notificationSuccessRate != null ? Math.round(report.notificationSuccessRate * 100) + "%" : "—"}</b></div>
      </div>` : ""}

      <div class="row" style="gap:8px;margin-bottom:12px;flex-wrap:wrap">
        <a class="btn sm ${tab === "feedback" ? "primary" : ""}" href="#/l6?tab=feedback">Phản hồi (${feedback.total})</a>
        <a class="btn sm ${tab === "complaints" ? "primary" : ""}" href="#/l6?tab=complaints">Khiếu nại (${complaints.total})</a>
        <div class="spacer"></div>
        ${tab === "feedback"
          ? `<label class="check small" style="margin:0"><input type="checkbox" data-filter-alert ${alertOnly ? "checked" : ""}> Chỉ xem cảnh báo đỏ</label>`
          : `<label class="row small">Trạng thái
              <select data-filter-cstatus style="width:165px;height:34px">
                <option value="">Tất cả</option>
                ${Object.entries(COMPLAINT_STATUS).map(([k, v]) => `<option value="${k}" ${cstatus === k ? "selected" : ""}>${esc(v.label)}</option>`).join("")}
              </select>
            </label>`}
      </div>

      ${tab === "feedback" ? feedbackTable(feedback, manager, size) : complaintsTable(complaints, manager, size)}`;
  },
  mount(root, ctx) {
    const manager = hasStaffRole("MANAGER");
    const newBtn = root.querySelector("[data-new-complaint]");
    if (newBtn) newBtn.onclick = () => openCreateComplaint(ctx);

    const tab = ctx.params.get("tab") === "complaints" ? "complaints" : "feedback";
    root.querySelector("[data-filter-alert]")?.addEventListener("change", (e) => {
      ctx.navigate("l6", { tab: "feedback", ...(e.target.checked ? { alert: "1" } : {}) });
    });
    root.querySelector("[data-filter-cstatus]")?.addEventListener("change", (e) => {
      ctx.navigate("l6", { tab: "complaints", ...(e.target.value ? { cstatus: e.target.value } : {}) });
    });
    root.querySelectorAll("[data-page]").forEach((b) => {
      const key = tab === "feedback" ? "fpage" : "cpage";
      const cur = Math.max(0, Number(ctx.params.get(key)) || 0);
      b.onclick = () => {
        const next = Math.max(0, cur + (b.dataset.page === "prev" ? -1 : 1));
        ctx.navigate("l6", next > 0 ? { tab, [key]: String(next) } : { tab });
      };
    });

    root.addEventListener("click", async (e) => {
      const hideF = e.target.closest("[data-hide-feedback]");
      if (hideF) {
        const id = hideF.dataset.hideFeedback;
        const hiding = hideF.dataset.hidden !== "1";
        const reason = await askText(hiding ? "Ẩn phản hồi" : "Hiển thị lại phản hồi", "Lý do (bắt buộc)", "");
        if (!reason) return;
        try {
          await (hiding ? api.hideFeedback(id, reason) : api.unhideFeedback(id, reason));
          toast(hiding ? "Đã ẩn phản hồi." : "Đã hiển thị lại phản hồi.", "ok");
          ctx.refresh();
        } catch (ex) { toast(ex.message, "err"); }
      }

      const hideC = e.target.closest("[data-hide-complaint]");
      if (hideC) {
        const id = hideC.dataset.hideComplaint;
        const hiding = hideC.dataset.hidden !== "1";
        const reason = await askText(hiding ? "Ẩn khiếu nại" : "Hiển thị lại khiếu nại", "Lý do (bắt buộc)", "");
        if (!reason) return;
        try {
          await (hiding ? api.hideComplaint(id, reason) : api.unhideComplaint(id, reason));
          toast(hiding ? "Đã ẩn khiếu nại." : "Đã hiển thị lại khiếu nại.", "ok");
          ctx.refresh();
        } catch (ex) { toast(ex.message, "err"); }
      }

      const status = e.target.closest("[data-status]");
      if (status) {
        try {
          const c = await api.careComplaint(status.dataset.status);
          openComplaint(c, manager, ctx);
        } catch (ex) { toast(ex.message, "err"); }
      }

      const fromFeedback = e.target.closest("[data-complaint-from]");
      if (fromFeedback) {
        openCreateComplaint(ctx, { feedbackId: fromFeedback.dataset.complaintFrom, patientId: fromFeedback.dataset.patient });
      }
    });
  },
};

function feedbackTable(res, manager, size) {
  const items = res.items || [];
  return `<div class="card" style="padding:0;overflow:hidden">
    <table class="table">
      <thead><tr><th>Thời gian</th><th>Bệnh nhân</th><th>Bác sĩ</th><th>Đánh giá</th><th>Nội dung</th><th>Cờ</th><th></th></tr></thead>
      <tbody>
        ${items.length ? items.map((f) => `<tr>
          <td class="small">${fmtDateTime(f.createdAt)}</td>
          <td><b>${esc(f.patientName || "—")}</b></td>
          <td class="small">${esc(f.doctorName || "—")}</td>
          <td class="nowrap">${stars(f.ratingScore)}<div class="small muted">${f.ratingScore ?? "—"}/5</div></td>
          <td class="small">${esc(f.comment || "—")}</td>
          <td>${f.alert ? '<span class="tag noshow">Cảnh báo</span>' : ""}${f.hidden ? ' <span class="tag cancelled">Đã ẩn</span>' : ""}${f.complaintId ? ` <span class="tag pending">KN #${esc(f.complaintId)}</span>` : ""}</td>
          <td class="nowrap">
            ${!f.complaintId ? `<button class="btn sm" data-complaint-from="${esc(f.feedbackId)}" data-patient="${esc(f.patientId)}">Tạo khiếu nại</button>` : ""}
            ${manager ? `<button class="btn sm" data-hide-feedback="${esc(f.feedbackId)}" data-hidden="${f.hidden ? 1 : 0}">${f.hidden ? "Hiện" : "Ẩn"}</button>` : ""}
          </td>
        </tr>`).join("") : `<tr><td colspan="7"><div class="empty" style="border:0"><b>Chưa có phản hồi.</b></div></td></tr>`}
      </tbody>
    </table>
  </div>
  ${pager({ total: res.total, page: res.page, size })}`;
}

function complaintsTable(res, manager, size) {
  const items = res.items || [];
  return `<div class="card" style="padding:0;overflow:hidden">
    <table class="table">
      <thead><tr><th>Thời gian</th><th>Bệnh nhân</th><th>Nội dung</th><th>Mức độ</th><th>Hạn xử lý</th><th>Trạng thái</th><th></th></tr></thead>
      <tbody>
        ${items.length ? items.map((c) => {
          const st = COMPLAINT_STATUS[c.status] || { label: c.status, tag: "" };
          const sev = SEVERITY[c.severity] || { label: c.severity || "—", tag: "" };
          return `<tr>
            <td class="small">${fmtDateTime(c.createdAt)}</td>
            <td><b>${esc(c.patientName || "—")}</b><div class="small muted">${esc(c.phone || "")}</div></td>
            <td class="small">${esc(c.content || "—")}${c.hidden ? ' <span class="tag cancelled">Đã ẩn</span>' : ""}</td>
            <td><span class="tag ${sev.tag}">${esc(sev.label)}</span></td>
            <td class="small">${c.slaDeadline ? fmtDateTime(c.slaDeadline) : "—"}${c.overdue ? '<div class="small" style="color:var(--danger)">Quá hạn</div>' : ""}</td>
            <td><span class="tag ${st.tag}">${esc(st.label)}</span></td>
            <td class="nowrap">
              <button class="btn sm" data-status="${esc(c.complaintId)}">Xử lý</button>
              ${manager ? `<button class="btn sm" data-hide-complaint="${esc(c.complaintId)}" data-hidden="${c.hidden ? 1 : 0}">${c.hidden ? "Hiện" : "Ẩn"}</button>` : ""}
            </td>
          </tr>`;
        }).join("") : `<tr><td colspan="7"><div class="empty" style="border:0"><b>Chưa có khiếu nại.</b></div></td></tr>`}
      </tbody>
    </table>
  </div>
  ${pager({ total: res.total, page: res.page, size })}`;
}

function askText(title, label, placeholder) {
  return new Promise((resolve) => {
    const d = drawer({
      title,
      body: `<label class="field"><span class="lbl">${esc(label)} <span class="req">*</span></span>
        <textarea data-text placeholder="${esc(placeholder)}"></textarea></label>`,
      footer: `<button class="btn" data-cancel>Hủy</button><div class="spacer"></div>
        <button class="btn primary" data-ok>Xác nhận</button>`,
    });
    let done = false;
    const finish = (v) => { if (done) return; done = true; d.close(); resolve(v); };
    d.root.querySelector("[data-cancel]").onclick = () => finish(null);
    d.root.querySelector("[data-ok]").onclick = () => {
      const v = d.root.querySelector("[data-text]").value.trim();
      if (!v) { toast("Bắt buộc nhập nội dung.", "err"); return; }
      finish(v);
    };
  });
}

function openComplaint(c, manager, ctx) {
  const st = COMPLAINT_STATUS[c.status] || { label: c.status, tag: "" };
  const allowedNext = {
    OPEN: ["IN_PROGRESS"],
    IN_PROGRESS: ["WAITING_RESPONSE", "CLOSED"],
    WAITING_RESPONSE: ["IN_PROGRESS", "CLOSED"],
    CLOSED: [],
  }[c.status] || [];
  const d = drawer({
    title: `Khiếu nại #${c.complaintId}`,
    sub: `${esc(c.patientName || "")} · ${esc(c.phone || "")}`,
    body: `
      <dl class="kv">
        <dt>Trạng thái</dt><dd><span class="tag ${st.tag}">${esc(st.label)}</span></dd>
        <dt>Mức độ</dt><dd>${esc((SEVERITY[c.severity] || {}).label || c.severity || "—")}</dd>
        <dt>Nội dung</dt><dd>${esc(c.content || "—")}</dd>
        <dt>Hạn xử lý</dt><dd>${c.slaDeadline ? fmtDateTime(c.slaDeadline) : "—"}${c.overdue ? ' <span class="tag noshow">Quá hạn</span>' : ""}</dd>
        <dt>Phụ trách</dt><dd>${esc(c.handlerName || "—")}</dd>
        <dt>Biện pháp</dt><dd>${esc(c.actionTaken || "—")}</dd>
        <dt>Kết quả</dt><dd>${esc(c.result || "—")}</dd>
      </dl>
      ${allowedNext.length ? `
        <hr class="sep">
        <label class="field"><span class="lbl">Chuyển sang trạng thái</span>
          <select data-next>
            ${allowedNext.map((k) => `<option value="${k}">${esc(COMPLAINT_STATUS[k].label)}</option>`).join("")}
          </select>
          <div class="help">Vòng đời chuẩn: Mở → Đang xử lý → Chờ phản hồi / Đóng (không đóng tắt từ Mở).</div>
        </label>
        <label class="field"><span class="lbl">Biện pháp đã thực hiện</span><textarea data-action placeholder="VD: Gọi xin lỗi, đổi bác sĩ...">${esc(c.actionTaken || "")}</textarea></label>
        <label class="field"><span class="lbl">Kết quả</span><textarea data-result placeholder="VD: Khách đồng ý và hài lòng.">${esc(c.result || "")}</textarea></label>`
        : `<div class="banner info small" style="margin-top:12px">Khiếu nại này đã đóng.</div>`}`,
    footer: `<button class="btn" data-dismiss>Đóng</button><div class="spacer"></div>
      ${manager ? `<button class="btn" data-toggle-hide>${c.hidden ? "Hiển thị lại" : "Ẩn khiếu nại"}</button>` : ""}
      ${allowedNext.length ? `<button class="btn primary" data-save>Cập nhật</button>` : ""}`,
  });

  d.root.querySelector("[data-dismiss]").onclick = () => d.close();

  const toggle = d.root.querySelector("[data-toggle-hide]");
  if (toggle) toggle.onclick = async () => {
    const hiding = !c.hidden;
    const reason = await askText(hiding ? "Ẩn khiếu nại" : "Hiển thị lại khiếu nại", "Lý do (bắt buộc)", "");
    if (!reason) return;
    try {
      await (hiding ? api.hideComplaint(c.complaintId, reason) : api.unhideComplaint(c.complaintId, reason));
      toast(hiding ? "Đã ẩn khiếu nại." : "Đã hiển thị lại khiếu nại.", "ok");
      d.close(); ctx.refresh();
    } catch (ex) { toast(ex.message, "err"); }
  };

  const saveBtn = d.root.querySelector("[data-save]");
  if (saveBtn) saveBtn.onclick = async () => {
    const status = d.root.querySelector("[data-next]").value;
    const actionTaken = d.root.querySelector("[data-action]").value.trim();
    const result = d.root.querySelector("[data-result]").value.trim();
    if (status === "CLOSED" && (!actionTaken || !result)) {
      toast("Đóng khiếu nại bắt buộc nhập biện pháp và kết quả.", "err");
      return;
    }
    try {
      await api.complaintStatus(c.complaintId, { status, ...(actionTaken ? { actionTaken } : {}), ...(result ? { result } : {}) });
      toast("Đã cập nhật khiếu nại.", "ok");
      d.close(); ctx.refresh();
    } catch (ex) { toast(ex.message, "err"); }
  };
}

function openCreateComplaint(ctx, preset = {}) {
  const d = drawer({
    title: "Ghi nhận khiếu nại",
    body: `
      <label class="field"><span class="lbl">Mã bệnh nhân <span class="req">*</span></span>
        <input type="text" data-patient value="${esc(preset.patientId || "")}" placeholder="VD: 101"></label>
      <label class="field"><span class="lbl">Nội dung khiếu nại <span class="req">*</span></span>
        <textarea data-content placeholder="Khách phản ánh..."></textarea></label>
      <label class="field"><span class="lbl">Mức độ</span>
        <select data-severity>
          <option value="LOW">Thấp</option>
          <option value="MEDIUM" selected>Trung bình</option>
          <option value="HIGH">Cao</option>
        </select></label>
      ${preset.feedbackId ? `<div class="help">Gắn với phản hồi #${esc(preset.feedbackId)}</div>` : ""}`,
    footer: `<button class="btn" data-cancel>Hủy</button><div class="spacer"></div>
      <button class="btn primary" data-save>Lưu khiếu nại</button>`,
  });

  d.root.querySelector("[data-cancel]").onclick = () => d.close();
  d.root.querySelector("[data-save]").onclick = async () => {
    const patientId = d.root.querySelector("[data-patient]").value.trim();
    const content = d.root.querySelector("[data-content]").value.trim();
    const severity = d.root.querySelector("[data-severity]").value;
    if (!patientId || !content) { toast("Nhập mã bệnh nhân và nội dung khiếu nại.", "err"); return; }
    try {
      await api.createComplaint({
        patientId,
        ...(preset.feedbackId ? { feedbackId: preset.feedbackId } : {}),
        content,
        severity,
      });
      toast("Đã ghi nhận khiếu nại.", "ok");
      d.close(); ctx.refresh();
    } catch (ex) { toast(ex.message, "err"); }
  };
}
