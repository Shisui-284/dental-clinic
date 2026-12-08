/** Q5 — Quản lý: Báo cáo tổng hợp Đặt lịch & CSKH, Xuất CSV UTF-8 BOM, Nội dung đã ẩn & Nhật ký kiểm toán (Audit Log). */
import { api } from "../api/index.js";
import { esc, toast, drawer, pager } from "../core/ui.js";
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

const APPT_STATUS = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  CHECKED_IN: "Đã đến",
  COMPLETED: "Đã hoàn tất",
  CANCELLED: "Đã hủy",
  NO_SHOW: "Không đến",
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

const CHANNEL = { ZALO_ZNS: "Thông báo hệ thống", SMS: "SMS" };

const ACTOR_TYPES = { STAFF: "Nhân sự", CUSTOMER: "Khách hàng", SYSTEM: "Hệ thống" };

const TARGET_ENTITIES = [
  "appointment", "patient_profile", "care_task", "feedback",
  "complaint", "opt_out", "doctor_leave", "customer", "doctor_schedule",
];

export default {
  id: "q5",
  title: "Báo cáo & Kiểm toán (Q5)",
  staff: true,
  async render(ctx) {
    const tab = ctx.params.get("tab") === "audit" ? "audit" : "report";
    const from = ctx.params.get("from") || "";
    const to = ctx.params.get("to") || "";
    const actorType = ctx.params.get("actorType") || "";
    const actionType = ctx.params.get("actionType") || "";
    const targetEntity = ctx.params.get("targetEntity") || "";
    const page = Math.max(0, Number(ctx.params.get("page")) || 0);
    const size = 20;

    const iso = (d, endOfDay) => (d ? new Date(`${d}T${endOfDay ? "23:59:59" : "00:00:00"}`).toISOString() : undefined);

    let report = null;
    let hiddenFeedback = [];
    let hiddenComplaints = [];
    let auditPage = { items: [], total: 0, page: 0, size };
    let error = null;

    if (from && to && from > to) {
      error = "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.";
    } else {
      try {
        if (tab === "audit") {
          auditPage = await api.managerAuditLogs({
            ...(actorType ? { actorType } : {}),
            ...(actionType ? { actionType } : {}),
            ...(targetEntity ? { targetEntity } : {}),
            from: iso(from),
            to: iso(to, true),
            page,
            size,
          });
        } else {
          report = await api.managerCareSummary({ from: iso(from), to: iso(to, true) });
          const [f, c] = await Promise.all([
            api.careFeedback({ includeHidden: true, size: 100 }),
            api.careComplaints({ includeHidden: true, size: 100 }),
          ]);
          hiddenFeedback = (f.items || []).filter((x) => x.hidden);
          hiddenComplaints = (c.items || []).filter((x) => x.hidden);
        }
      } catch (ex) { error = ex.message; }
    }

    ctx._q5AuditItems = auditPage.items || [];

    return `
      <div class="page-head">
        <div>
          <h1>Báo cáo tổng hợp & Kiểm toán (Q5)</h1>
          <div class="sub">Thống kê đặt lịch, No-show, CSKH, xuất tệp CSV UTF-8 BOM (FR-36, FR-37) và tra cứu nhật ký kiểm toán bất biến (NFR-04).</div>
        </div>
        <div class="spacer"></div>
        <form class="row" data-range style="gap:8px;flex-wrap:wrap">
          <label class="row small">Từ <input type="date" name="from" value="${esc(from)}" style="width:145px;height:36px"></label>
          <label class="row small">Đến <input type="date" name="to" value="${esc(to)}" style="width:145px;height:36px"></label>
          <button class="btn primary sm" type="submit">Áp dụng</button>
          ${tab === "report" ? `<button class="btn sm" type="button" data-export-csv>⬇ Xuất CSV</button>` : ""}
          ${from || to ? `<a class="btn sm" href="#/q5${tab === "audit" ? "?tab=audit" : ""}">Xoá lọc</a>` : ""}
        </form>
      </div>

      <div class="tabs" style="margin-bottom:14px">
        <button data-tab="report" class="${tab === "report" ? "on" : ""}">Báo cáo Đặt lịch & CSKH</button>
        <button data-tab="audit" class="${tab === "audit" ? "on" : ""}">Nhật ký kiểm toán (Audit Log)</button>
      </div>

      ${error ? `<div class="banner danger">${esc(error)}</div>` : ""}

      ${tab === "report" ? renderReportTab(report, hiddenFeedback, hiddenComplaints) : renderAuditTab(auditPage, { actorType, actionType, targetEntity, page, size })}`;
  },
  mount(root, ctx) {
    const tab = ctx.params.get("tab") === "audit" ? "audit" : "report";
    const from = ctx.params.get("from") || "";
    const to = ctx.params.get("to") || "";
    const page = Math.max(0, Number(ctx.params.get("page")) || 0);
    const iso = (d, endOfDay) => (d ? new Date(`${d}T${endOfDay ? "23:59:59" : "00:00:00"}`).toISOString() : undefined);

    root.querySelectorAll("[data-tab]").forEach((b) => {
      b.onclick = () => ctx.navigate("q5", { tab: b.dataset.tab, ...(from ? { from } : {}), ...(to ? { to } : {}) });
    });

    const form = root.querySelector("[data-range]");
    form.onsubmit = (e) => {
      e.preventDefault();
      const f = form.querySelector('input[name="from"]').value;
      const t = form.querySelector('input[name="to"]').value;
      ctx.navigate("q5", { tab, ...(f ? { from: f } : {}), ...(t ? { to: t } : {}) });
    };

    const csvBtn = root.querySelector("[data-export-csv]");
    if (csvBtn) {
      csvBtn.onclick = async () => {
        csvBtn.disabled = true;
        csvBtn.textContent = "Đang xuất...";
        try {
          const text = await api.managerReportCsv({ from: iso(from), to: iso(to, true) });
          const blob = new Blob([typeof text === "string" ? text : String(text || "")], { type: "text/csv;charset=utf-8" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = `care-report${from ? `-${from}` : ""}${to ? `-to-${to}` : ""}.csv`;
          a.click();
          URL.revokeObjectURL(a.href);
          toast("Đã tải tệp báo cáo CSV.", "ok");
        } catch (ex) {
          toast(ex.message || "Không xuất được báo cáo CSV.", "err");
        } finally {
          csvBtn.disabled = false;
          csvBtn.textContent = "⬇ Xuất CSV";
        }
      };
    }

    const auditForm = root.querySelector("[data-audit-filter]");
    if (auditForm) {
      auditForm.onsubmit = (e) => {
        e.preventDefault();
        const fd = new FormData(auditForm);
        const actorType = String(fd.get("actorType") || "");
        const actionType = String(fd.get("actionType") || "").trim();
        const targetEntity = String(fd.get("targetEntity") || "");
        ctx.navigate("q5", {
          tab: "audit",
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
          ...(actorType ? { actorType } : {}),
          ...(actionType ? { actionType } : {}),
          ...(targetEntity ? { targetEntity } : {}),
        });
      };
    }

    root.querySelectorAll("[data-page]").forEach((b) => {
      b.onclick = () => {
        const next = Math.max(0, page + (b.dataset.page === "prev" ? -1 : 1));
        const p = { tab: "audit", page: String(next) };
        ["from", "to", "actorType", "actionType", "targetEntity"].forEach((k) => {
          const v = ctx.params.get(k);
          if (v) p[k] = v;
        });
        ctx.navigate("q5", p);
      };
    });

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
        return;
      }
      const au = e.target.closest("[data-audit-detail]");
      if (au) {
        const item = (ctx._q5AuditItems || []).find((x) => String(x.logId) === au.dataset.auditDetail);
        if (item) openAuditDetail(item);
      }
    });
  },
};

function renderReportTab(report, hiddenFeedback, hiddenComplaints) {
  if (!report) return "";
  const totalAppts = Object.values(report.appointmentsByStatus || {}).reduce((s, n) => s + (Number(n) || 0), 0);
  return `
    <div class="kpi">
      <div class="k"><span>Tổng lịch hẹn</span><b>${totalAppts}</b></div>
      <div class="k"><span>Sự kiện No-show</span><b style="color:${report.noShowCount ? "var(--danger)" : "inherit"}">${report.noShowCount ?? 0}</b></div>
      <div class="k"><span>Điểm đánh giá TB</span><b>${report.averageRating != null ? report.averageRating.toFixed(2) : "—"}</b></div>
      <div class="k"><span>Cảnh báo đỏ</span><b style="color:var(--danger)">${report.alertFeedbackCount ?? 0}</b></div>
      <div class="k"><span>Việc quá hạn SLA</span><b style="color:var(--danger)">${report.overdueOpenTasks ?? 0}</b></div>
      <div class="k"><span>Tỷ lệ gửi tin</span><b>${report.notificationSuccessRate != null ? Math.round(report.notificationSuccessRate * 100) + "%" : "—"}</b></div>
    </div>

    <div class="grid-form">
      <section class="stack">
        ${breakdown("Lịch hẹn theo trạng thái", report.appointmentsByStatus, APPT_STATUS)}
        ${breakdown("Việc CSKH theo trạng thái", report.tasksByStatus, TASK_STATUS)}
        ${breakdown("Việc CSKH theo loại", report.tasksByType, TASK_TYPE)}
      </section>
      <section class="stack">
        ${breakdown("Khiếu nại theo trạng thái", report.complaintsByStatus, CMP_STATUS)}
        ${breakdownNested("Tin nhắn theo kênh & trạng thái", report.notificationsByChannelAndStatus, CHANNEL, NOTIF_STATUS)}
      </section>
    </div>

    <div class="card" style="margin-top:16px;padding:0;overflow:hidden">
      <div class="card-title" style="padding:14px 14px 0">Việc đang quá hạn SLA <span class="count">${(report.overdueTasks || []).length}</span></div>
      ${(report.overdueTasks || []).length ? `<table class="table">
        <thead><tr><th>Loại việc</th><th>Bệnh nhân</th><th>Hạn SLA</th><th>Phụ trách</th><th>Trạng thái</th></tr></thead>
        <tbody>${report.overdueTasks.map((t) => `<tr>
          <td><b>${esc(TASK_TYPE[t.taskType] || t.taskType)}</b></td>
          <td>${esc(t.patientName || "—")}<div class="small muted">${esc(t.phone || "")}</div></td>
          <td class="small">${t.slaDeadline ? fmtDateTime(t.slaDeadline) : "—"}<div class="small" style="color:var(--danger)">${t.overdueMinutes ? "Quá " + Math.max(1, Math.floor(Number(t.overdueMinutes) / 60)) + " giờ" : "Quá hạn"}</div></td>
          <td class="small">${esc(t.assigneeName || "Chưa gán")}</td>
          <td><span class="tag noshow">${esc(TASK_STATUS[t.status] || t.status || "—")}</span></td>
        </tr>`).join("")}</tbody>
      </table>` : `<div class="empty" style="border:0"><b>Không có việc quá hạn.</b></div>`}
    </div>

    <div class="card" style="margin-top:16px">
      <div class="card-title">Nội dung đã ẩn (audit) <span class="count">${hiddenFeedback.length + hiddenComplaints.length}</span></div>
      <div class="small muted" style="margin-top:-6px;margin-bottom:10px">Ẩn không xoá dữ liệu. Mọi lần ẩn/hiện đều bắt buộc lý do và được ghi vào bảng bất biến audit_log.</div>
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
    </div>`;
}

function renderAuditTab(auditPage, { actorType, actionType, targetEntity, page, size }) {
  const items = auditPage.items || [];
  return `
    <div class="card" style="padding:14px 16px;margin-bottom:14px">
      <form class="row" data-audit-filter style="gap:10px;flex-wrap:wrap">
        <label class="row small">Tác nhân
          <select name="actorType" style="width:140px;height:34px">
            <option value="">Tất cả</option>
            ${Object.entries(ACTOR_TYPES).map(([k, v]) => `<option value="${k}" ${actorType === k ? "selected" : ""}>${esc(v)}</option>`).join("")}
          </select>
        </label>
        <label class="row small">Đối tượng
          <select name="targetEntity" style="width:160px;height:34px">
            <option value="">Tất cả</option>
            ${TARGET_ENTITIES.map((e) => `<option value="${e}" ${targetEntity === e ? "selected" : ""}>${esc(e)}</option>`).join("")}
          </select>
        </label>
        <input type="text" name="actionType" value="${esc(actionType)}" placeholder="Mã hành động (VD: FEEDBACK_HIDE)" style="width:230px;height:34px">
        <button class="btn primary sm" type="submit">Lọc nhật ký</button>
        <div class="spacer"></div>
        <span class="small muted">${auditPage.total} dòng audit_log (chỉ ghi nối tiếp, bất biến)</span>
      </form>
    </div>

    <div class="card" style="padding:0;overflow:hidden">
      <table class="table">
        <thead><tr><th>Thời gian</th><th>Tác nhân</th><th>Hành động</th><th>Đối tượng</th><th>IP</th><th></th></tr></thead>
        <tbody>
          ${items.length ? items.map((a) => `<tr>
            <td class="small nowrap">${fmtDateTime(a.eventTime)}</td>
            <td class="small"><b>${esc(ACTOR_TYPES[a.actorType] || a.actorType)}</b><div class="muted">${esc(a.actorStaffName || a.actorPhone || "SYSTEM")}</div></td>
            <td class="mono small"><b>${esc(a.actionType)}</b></td>
            <td class="small">${esc(a.targetEntity)} <span class="mono muted">#${esc(a.targetId || "")}</span></td>
            <td class="mono small muted">${esc(a.ipAddress || "—")}</td>
            <td class="nowrap"><button class="btn sm ghost" data-audit-detail="${esc(a.logId)}">Xem JSON</button></td>
          </tr>`).join("") : `<tr><td colspan="6"><div class="empty" style="border:0"><b>Không có bản ghi nhật ký kiểm toán phù hợp.</b></div></td></tr>`}
        </tbody>
      </table>
    </div>
    ${pager({ total: auditPage.total, page: auditPage.page ?? page, size: auditPage.size || size })}`;
}

function openAuditDetail(a) {
  const pretty = (s) => {
    if (!s) return "—";
    try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; }
  };
  drawer({
    title: `Audit #${esc(a.logId)} — ${esc(a.actionType)}`,
    sub: `${fmtDateTime(a.eventTime)} · ${esc(a.targetEntity)} #${esc(a.targetId || "")}`,
    body: `
      <dl class="kv">
        <dt>Tác nhân</dt><dd>${esc(ACTOR_TYPES[a.actorType] || a.actorType)} (${esc(a.actorStaffName || a.actorPhone || "SYSTEM")})</dd>
        <dt>Địa chỉ IP</dt><dd class="mono">${esc(a.ipAddress || "—")}</dd>
      </dl>
      <hr class="sep">
      <div class="small muted"><b>Giá trị cũ (old_value):</b></div>
      <pre style="background:#F8FAFC;border:1px solid var(--line);border-radius:8px;padding:10px;overflow:auto;font-size:12px">${esc(pretty(a.oldValue))}</pre>
      <div class="small muted" style="margin-top:10px"><b>Giá trị mới (new_value):</b></div>
      <pre style="background:#F8FAFC;border:1px solid var(--line);border-radius:8px;padding:10px;overflow:auto;font-size:12px">${esc(pretty(a.newValue))}</pre>`,
  });
}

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
    } else if (k.includes(":")) {
      const [ch, st] = k.split(":");
      rows.push([`${outerLabels[ch] || ch} · ${innerLabels[st] || st}`, v]);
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
