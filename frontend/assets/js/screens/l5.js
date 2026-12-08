/** L5 — Công việc CSKH (lễ tân/quản lý): hàng đợi chăm sóc, lịch sắp đến và nhật ký gửi tin. */
import { api } from "../api/index.js";
import { esc, toast, drawer, pager } from "../core/ui.js";
import { fmtDateTime, shortPhone } from "../core/format.js";

const SIZE = 20;

const TASK_STATUS = {
  WAITING: { label: "Chờ chăm sóc", tag: "pending" },
  IN_PROGRESS: { label: "Đang xử lý", tag: "checked" },
  NEEDS_MEDICAL: { label: "Cần hỗ trợ chuyên môn", tag: "noshow" },
  CLOSED: { label: "Đã đóng", tag: "done" },
};

const TASK_TYPE = {
  POST_VISIT_CHECK: "Hỏi thăm sau khám",
  RECALL: "Nhắc tái khám",
  CONFIRM_CALL: "Gọi xác nhận lịch",
  REMINDER: "Nhắc lịch hẹn",
};

const NOTIF_TYPE = {
  OTP: "Mã OTP xác thực",
  APPOINTMENT_REMINDER: "Nhắc lịch 24h",
  APPOINTMENT_CONFIRMED: "Xác nhận lịch",
  APPOINTMENT_RESCHEDULED: "Đổi lịch hẹn",
  APPOINTMENT_CANCELLED: "Hủy lịch hẹn",
  POST_VISIT_CHECK: "Hỏi thăm sau khám",
  RECALL: "Mời tái khám",
  BIRTHDAY: "Chúc mừng sinh nhật",
};

const NOTIF_STATUS = {
  SUCCESS: { label: "Đã gửi", tag: "done" },
  FAILED: { label: "Lỗi", tag: "noshow" },
  SKIPPED: { label: "Bỏ qua", tag: "cancelled" },
  PENDING: { label: "Chờ gửi", tag: "pending" },
  QUEUED: { label: "Chờ gửi", tag: "pending" },
};

const CHANNEL = { ZALO_ZNS: "Thông báo hệ thống", SMS: "SMS" };

export default {
  id: "l5",
  title: "Công việc CSKH",
  staff: true,
  async render(ctx) {
    const tab = ctx.params.get("tab") === "logs" ? "logs" : "tasks";
    const page = Math.max(0, Number(ctx.params.get("page")) || 0);
    const status = ctx.params.get("status") || "";
    const type = ctx.params.get("type") || "";
    const overdue = ctx.params.get("overdue") === "1";
    const includeNotYetDue = ctx.params.get("all") === "1";
    const lstatus = ctx.params.get("lstatus") || "";
    const ltype = ctx.params.get("ltype") || "";
    const customer = ctx.params.get("customer") || "";

    let dashboard = null;
    let tasks = { items: [], total: 0, page: 0, size: SIZE };
    let upcoming = [];
    let logs = { items: [], total: 0, page: 0, size: SIZE };
    let error = null;

    try {
      if (tab === "logs") {
        logs = await api.careNotificationLogs({
          page,
          size: SIZE,
          ...(lstatus ? { status: lstatus } : {}),
          ...(ltype ? { type: ltype } : {}),
          ...(customer ? { customerId: customer } : {}),
        });
      } else {
        [dashboard, tasks, upcoming] = await Promise.all([
          api.careDashboard(),
          api.staffCareTasks({
            ...(status ? { status } : {}),
            ...(type ? { type } : {}),
            ...(overdue ? { overdue: true } : {}),
            includeNotYetDue,
            page,
            size: SIZE,
          }),
          api.careUpcoming(48).catch(() => []),
        ]);
      }
    } catch (ex) { error = ex.message; }

    return `
      <div class="page-head">
        <div>
          <h1>Công việc CSKH</h1>
          <div class="sub">Hàng đợi chăm sóc sau khám, nhắc tái khám và gọi xác nhận lịch. SLA 48 giờ làm việc.</div>
        </div>
        <div class="spacer"></div>
        ${tab === "tasks"
          ? `<label class="row small">Loại việc
              <select data-filter-type style="width:165px;height:36px">
                <option value="">Tất cả</option>
                ${Object.entries(TASK_TYPE).map(([k, v]) => `<option value="${k}" ${type === k ? "selected" : ""}>${esc(v)}</option>`).join("")}
              </select>
            </label>
            <label class="row small">Trạng thái
              <select data-filter-status style="width:185px;height:36px">
                <option value="">Tất cả</option>
                ${Object.entries(TASK_STATUS).map(([k, v]) => `<option value="${k}" ${status === k ? "selected" : ""}>${esc(v.label)}</option>`).join("")}
              </select>
            </label>
            <label class="row small"><input type="checkbox" data-filter-overdue ${overdue ? "checked" : ""}> Quá hạn</label>
            <label class="row small"><input type="checkbox" data-filter-all ${includeNotYetDue ? "checked" : ""}> Gồm việc chưa đến hạn</label>`
          : `<label class="row small">Loại tin
              <select data-log-type style="width:180px;height:36px">
                <option value="">Tất cả</option>
                ${Object.entries(NOTIF_TYPE).map(([k, v]) => `<option value="${k}" ${ltype === k ? "selected" : ""}>${esc(v)}</option>`).join("")}
              </select>
            </label>
            <label class="row small">Trạng thái
              <select data-log-status style="width:150px;height:36px">
                <option value="">Tất cả</option>
                ${Object.entries(NOTIF_STATUS).map(([k, v]) => `<option value="${k}" ${lstatus === k ? "selected" : ""}>${esc(v.label)}</option>`).join("")}
              </select>
            </label>`}
      </div>

      ${error ? `<div class="banner danger">${esc(error)}</div>` : ""}

      <div class="row" style="gap:8px;margin-bottom:12px">
        <a class="btn sm ${tab === "tasks" ? "primary" : ""}" href="#/l5">Công việc</a>
        <a class="btn sm ${tab === "logs" ? "primary" : ""}" href="#/l5?tab=logs">Nhật ký gửi tin</a>
      </div>

      ${tab === "tasks" ? tasksTab(dashboard, tasks, upcoming, page) : logsTab(logs, page, customer)}`;
  },
  mount(root, ctx) {
    const tab = ctx.params.get("tab") === "logs" ? "logs" : "tasks";
    const page = Math.max(0, Number(ctx.params.get("page")) || 0);

    const base = (extra) => {
      const p = {};
      if (tab === "logs") {
        p.tab = "logs";
        ["lstatus", "ltype", "customer"].forEach((k) => {
          const v = ctx.params.get(k);
          if (v) p[k] = v;
        });
      } else {
        ["status", "type", "overdue", "all"].forEach((k) => {
          const v = ctx.params.get(k);
          if (v) p[k] = v;
        });
      }
      return { ...p, ...extra };
    };
    const go = (extra) => ctx.navigate("l5", base(extra));

    const tp = root.querySelector("[data-filter-type]");
    if (tp) tp.onchange = (e) => go({ type: e.target.value, page: "0" });
    const st = root.querySelector("[data-filter-status]");
    if (st) st.onchange = (e) => go({ status: e.target.value, page: "0" });
    const od = root.querySelector("[data-filter-overdue]");
    if (od) od.onchange = (e) => go({ overdue: e.target.checked ? "1" : "", page: "0" });
    const al = root.querySelector("[data-filter-all]");
    if (al) al.onchange = (e) => go({ all: e.target.checked ? "1" : "", page: "0" });
    const lt = root.querySelector("[data-log-type]");
    if (lt) lt.onchange = (e) => go({ ltype: e.target.value, page: "0" });
    const ls = root.querySelector("[data-log-status]");
    if (ls) ls.onchange = (e) => go({ lstatus: e.target.value, page: "0" });

    root.querySelectorAll("[data-page]").forEach((b) => {
      b.onclick = () => go({ page: String(Math.max(0, page + (b.dataset.page === "prev" ? -1 : 1))) });
    });

    root.addEventListener("click", async (e) => {
      const act = e.target.closest("[data-act]");
      if (act) {
        try {
          const task = await api.staffCareTask(act.dataset.id);
          openTask(task, ctx);
        } catch (ex) { toast(ex.message, "err"); }
        return;
      }
      const call = e.target.closest("[data-call]");
      if (call) {
        const note = await askNote("Ghi nhận cuộc gọi xác nhận", "Kết quả cuộc gọi", "Ví dụ: Khách xác nhận đến đúng giờ.");
        if (!note) return;
        try {
          await api.confirmCall(call.dataset.call, note);
          toast("Đã ghi nhận cuộc gọi xác nhận.", "ok");
          ctx.refresh();
        } catch (ex) { toast(ex.message, "err"); }
      }
    });
  },
};

function tasksTab(dashboard, tasks, upcoming, page) {
  return `
    ${dashboard ? `<div class="kpi">
      <div class="k"><span>Chờ chăm sóc</span><b>${dashboard.waitingTasks}</b></div>
      <div class="k"><span>Đang xử lý</span><b>${dashboard.inProgressTasks}</b></div>
      <div class="k"><span>Cần bác sĩ hỗ trợ</span><b>${dashboard.needsMedicalTasks}</b></div>
      <div class="k"><span>Quá hạn SLA</span><b style="color:var(--danger)">${dashboard.overdueTasks}</b></div>
    </div>` : ""}

    <div class="card" style="padding:0;overflow:hidden">
      <table class="table">
        <thead><tr><th>Loại việc</th><th>Bệnh nhân</th><th>Hạn SLA</th><th>Trạng thái</th><th>Phụ trách</th><th></th></tr></thead>
        <tbody>
          ${tasks.items.length ? tasks.items.map(taskRow).join("") : `<tr><td colspan="6"><div class="empty" style="border:0"><b>Không có công việc.</b>Đổi bộ lọc hoặc bật "Gồm việc chưa đến hạn".</div></td></tr>`}
        </tbody>
      </table>
    </div>
    ${pager({ total: tasks.total, page: tasks.page ?? page, size: tasks.size || SIZE })}
    <div class="help" style="margin-top:10px">${tasks.total} công việc · Mặc định chỉ hiện việc đã đến hạn xuất hiện.</div>

    <div class="card" style="margin-top:16px">
      <div class="card-title">Lịch đã xác nhận sắp đến 48 giờ <span class="count">${upcoming.length} lịch</span></div>
      ${upcoming.length ? `<table class="table">
        <thead><tr><th>Thời gian</th><th>Bệnh nhân</th><th>Bác sĩ</th><th>Dịch vụ</th><th>Trạng thái</th><th></th></tr></thead>
        <tbody>${upcoming.map((a) => `<tr>
          <td><b>${fmtDateTime(a.dateTime)}</b></td>
          <td><b>${esc(a.patientName)}</b><div class="small muted">${esc(a.phone || "")}${a.patientAge ? " · " + a.patientAge + " tuổi" : ""}</div></td>
          <td>${esc(a.doctorName || "—")}</td>
          <td class="small">${esc(a.services || "—")}${a.hasMinorSurgery ? ' <span class="tag priority">Tiểu phẫu</span>' : ""}</td>
          <td>${a.confirmedByCall ? '<span class="tag done">Đã gọi xác nhận</span>' : '<span class="tag pending">Chưa gọi</span>'}${a.optedOut ? ' <span class="tag cancelled">Opt-out</span>' : ""}</td>
          <td class="nowrap">${a.confirmedByCall ? "" : `<button class="btn sm primary" data-call="${esc(a.appointmentId)}">Gọi xác nhận</button>`}</td>
        </tr>`).join("")}</tbody>
      </table>` : `<div class="empty" style="border:0"><b>Không có lịch sắp đến.</b></div>`}
    </div>`;
}

function logsTab(logs, page, customer) {
  return `
    ${customer ? `<div class="banner info">Đang lọc nhật ký của khách <b>#${esc(customer)}</b>. <a href="#/l5?tab=logs">Bỏ lọc</a></div>` : ""}
    <div class="card" style="padding:0;overflow:hidden">
      <table class="table">
        <thead><tr><th>Thời gian</th><th>Khách nhận</th><th>Loại tin</th><th>Kênh</th><th>Nội dung</th><th>Trạng thái</th><th>Liên quan</th></tr></thead>
        <tbody>
          ${logs.items.length ? logs.items.map((l) => {
            const st = NOTIF_STATUS[l.status] || { label: l.status || "—", tag: "" };
            return `<tr>
              <td class="small">${fmtDateTime(l.createdAt)}${l.sentAt ? `<div class="small muted">Gửi: ${fmtDateTime(l.sentAt)}</div>` : ""}</td>
              <td class="small">${l.customerId ? `<a href="#/l4?id=${esc(l.customerId)}">Khách #${esc(l.customerId)}</a>` : "—"}<div class="small muted">${esc(shortPhone(l.recipientPhone) || "")}</div></td>
              <td class="small">${esc(NOTIF_TYPE[l.notifType] || l.notifType || "—")}</td>
              <td class="small">${esc(CHANNEL[l.channel] || l.channel || "—")}</td>
              <td class="small">${esc(l.content || "—")}</td>
              <td><span class="tag ${st.tag}">${esc(st.label)}</span>${l.errorCode ? `<div class="small" style="color:var(--danger)">${esc(l.errorCode)}</div>` : ""}</td>
              <td class="small muted nowrap">${l.careTaskId ? `Việc #${esc(l.careTaskId)}` : ""}${l.appointmentId ? `<div>Lịch #${esc(l.appointmentId)}</div>` : ""}</td>
            </tr>`;
          }).join("") : `<tr><td colspan="7"><div class="empty" style="border:0"><b>Chưa có tin nào.</b>Tin nhắc lịch, hỏi thăm và mời tái khám sẽ được ghi ở đây sau khi gửi.</div></td></tr>`}
        </tbody>
      </table>
    </div>
    ${pager({ total: logs.total, page: logs.page ?? page, size: logs.size || SIZE })}
    <div class="help" style="margin-top:10px">${logs.total} dòng nhật ký · Mỗi lần gửi hoặc chuyển kênh là một dòng.</div>`;
}

function taskRow(t) {
  const st = TASK_STATUS[t.status] || { label: t.status, tag: "" };
  const late = t.overdue;
  return `<tr>
    <td><b>${esc(TASK_TYPE[t.taskType] || t.taskType)}</b><div class="small muted">${esc(t.scenarioCategory || "")}</div></td>
    <td><b>${esc(t.patientName || "—")}</b><div class="small muted">${esc(shortPhone(t.phone) || "")}</div></td>
    <td>${t.slaDeadline ? fmtDateTime(t.slaDeadline) : "—"}${late ? `<div class="small" style="color:var(--danger)">Quá ${fmtLate(t.overdueMinutes)}</div>` : ""}</td>
    <td><span class="tag ${st.tag}">${esc(st.label)}</span></td>
    <td class="small">${esc(t.assigneeName || "Chưa gán")}</td>
    <td class="nowrap"><button class="btn sm" data-act="open" data-id="${esc(t.taskId)}">Chi tiết</button></td>
  </tr>`;
}

function fmtLate(min) {
  const m = Number(min) || 0;
  if (m < 60) return m + " phút";
  const h = Math.floor(m / 60);
  if (h < 24) return h + " giờ";
  return Math.floor(h / 24) + " ngày";
}

function openTask(t, ctx) {
  const st = TASK_STATUS[t.status] || { label: t.status, tag: "" };
  const d = drawer({
    title: esc(TASK_TYPE[t.taskType] || t.taskType),
    sub: `${esc(t.patientName || "")} · ${esc(t.phone || "")}`,
    body: `
      <dl class="kv">
        <dt>Trạng thái</dt><dd><span class="tag ${st.tag}">${esc(st.label)}</span></dd>
        <dt>Lịch hẹn</dt><dd>${t.appointmentTime ? fmtDateTime(t.appointmentTime) : "—"}</dd>
        <dt>Bác sĩ</dt><dd>${esc(t.doctorName || "—")}</dd>
        <dt>Hạn SLA</dt><dd>${t.slaDeadline ? fmtDateTime(t.slaDeadline) : "—"}${t.overdue ? ' <span class="tag noshow">Quá hạn</span>' : ""}</dd>
        <dt>Phụ trách</dt><dd>${esc(t.assigneeName || "Chưa gán")}</dd>
        <dt>Yêu cầu bác sĩ</dt><dd>${esc(t.medicalRequestNote || "—")}</dd>
        <dt>Phản hồi bác sĩ</dt><dd>${esc(t.medicalResponseNote || "—")}</dd>
        <dt>Kết quả</dt><dd>${esc(t.resultNote || "—")}</dd>
      </dl>`,
    footer: `
      ${t.status === "WAITING" ? '<button class="btn primary" data-start>Nhận xử lý</button>' : ""}
      ${t.status === "IN_PROGRESS" ? '<button class="btn" data-medical>Chuyển bác sĩ</button>' : ""}
      ${t.status === "IN_PROGRESS" ? '<button class="btn primary" data-close>Đóng việc</button>' : ""}
      ${t.taskType === "RECALL" && t.status !== "CLOSED" ? '<button class="btn" data-recall>Gửi tin tái khám</button>' : ""}
      <div class="spacer"></div><button class="btn" data-dismiss>Đóng</button>`,
  });

  d.root.querySelector("[data-dismiss]").onclick = () => d.close();
  const bind = (sel, fn) => { const b = d.root.querySelector(sel); if (b) b.onclick = fn; };

  bind("[data-start]", async () => {
    try {
      await api.startTask(t.taskId);
      toast("Đã nhận xử lý công việc.", "ok");
      d.close(); ctx.refresh();
    } catch (ex) { toast(ex.message, "err"); }
  });

  bind("[data-medical]", async () => {
    const note = await askNote("Chuyển bác sĩ hỗ trợ", "Nội dung cần bác sĩ hỗ trợ", "Mô tả tình trạng khách báo...");
    if (!note) return;
    try {
      await api.requestMedical(t.taskId, note);
      toast("Đã chuyển yêu cầu cho bác sĩ.", "ok");
      d.close(); ctx.refresh();
    } catch (ex) { toast(ex.message, "err"); }
  });

  bind("[data-close]", async () => {
    const note = await askNote("Đóng công việc", "Kết quả xử lý (bắt buộc)", "Ví dụ: Đã gọi, khách hài lòng.");
    if (!note) return;
    try {
      await api.closeTask(t.taskId, note);
      toast("Đã đóng công việc.", "ok");
      d.close(); ctx.refresh();
    } catch (ex) { toast(ex.message, "err"); }
  });

  bind("[data-recall]", async () => {
    try {
      await api.sendRecall(t.taskId);
      toast("Đã xếp hàng gửi tin mời tái khám.", "ok");
      d.close(); ctx.refresh();
    } catch (ex) { toast(ex.message, "err"); }
  });
}

function askNote(title, label, placeholder) {
  return new Promise((resolve) => {
    const d = drawer({
      title,
      body: `<label class="field"><span class="lbl">${esc(label)} <span class="req">*</span></span>
        <textarea data-note placeholder="${esc(placeholder)}"></textarea></label>`,
      footer: `<button class="btn" data-cancel>Hủy</button><div class="spacer"></div>
        <button class="btn primary" data-ok>Xác nhận</button>`,
    });
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      d.close();
      resolve(v);
    };
    d.root.querySelector("[data-cancel]").onclick = () => finish(null);
    d.root.querySelector("[data-ok]").onclick = () => {
      const v = d.root.querySelector("[data-note]").value.trim();
      if (!v) { toast("Bắt buộc nhập nội dung.", "err"); return; }
      finish(v);
    };
  });
}
