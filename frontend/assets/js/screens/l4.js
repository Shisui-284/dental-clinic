/** L4 — Hồ sơ khách hàng (Customer 360 phần CSKH) + quyền từ chối nhận tin. */
import { api } from "../api/index.js";
import { esc, toast, drawer } from "../core/ui.js";
import { fmtDate, fmtDateTime, shortPhone } from "../core/format.js";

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
  APPOINTMENT_REMINDER: "Nhắc lịch 24h",
  APPOINTMENT_CONFIRMED: "Xác nhận lịch",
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

const CHANNEL = { ZALO_ZNS: "Zalo ZNS", SMS: "SMS", ALL: "Tất cả kênh" };

const APPT_COUNT = {
  TOTAL: "Tổng lịch",
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  CHECKED_IN: "Đã đến",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
  NO_SHOW: "Không đến",
};

function stars(n) {
  const k = Number(n) || 0;
  return `<span title="${k}/5 sao">${"★".repeat(k)}${"☆".repeat(Math.max(0, 5 - k))}</span>`;
}

export default {
  id: "l4",
  title: "Hồ sơ khách hàng (L4)",
  staff: true,
  async render(ctx) {
    const q = ctx.params.get("q") || "";
    const customerId = ctx.params.get("id") || "";
    let list = [];
    let detail = null;
    let error = null;
    try {
      if (customerId) detail = await api.careCustomer(customerId);
      else list = await api.careCustomers(q);
    } catch (ex) {
      error = ex.message;
    }

    const body = customerId ? detailView(detail) : listView(list, q);

    return `
      <div class="page-head">
        <div>
          <h1>${customerId ? "Hồ sơ khách hàng" : "Tra cứu khách hàng"}</h1>
          <div class="sub">Hồ sơ phục vụ chăm sóc: liên hệ, lịch sử khám, công việc CSKH, tin đã gửi và quyền từ chối nhận tin. Không chứa hồ sơ y tế chi tiết.</div>
        </div>
        <div class="spacer"></div>
        ${customerId ? `<a class="btn sm" href="#/l4">&larr; Danh sách khách</a>` : ""}
        <a class="btn sm" href="#/l5?tab=logs">Nhật ký gửi tin</a>
      </div>

      ${error ? `<div class="banner danger">${esc(error)}</div>` : ""}

      <form class="row" data-search style="gap:8px;margin-bottom:14px">
        <input type="text" name="q" value="${esc(q)}" placeholder="Nhập số điện thoại hoặc tên bệnh nhân..." style="max-width:360px">
        <button class="btn primary" type="submit">Tìm khách</button>
        ${q ? `<a class="btn sm" href="#/l4">Xoá tìm kiếm</a>` : ""}
      </form>

      ${body}`;
  },
  mount(root, ctx) {
    const form = root.querySelector("[data-search]");
    form.onsubmit = (e) => {
      e.preventDefault();
      const q = form.querySelector('input[name="q"]').value.trim();
      ctx.navigate("l4", q ? { q } : {});
    };

    root.addEventListener("click", (e) => {
      const open = e.target.closest("[data-open]");
      if (open) {
        ctx.navigate("l4", { id: open.dataset.open });
        return;
      }
      const opt = e.target.closest("[data-optout]");
      if (opt) {
        const id = ctx.params.get("id");
        if (!id) return;
        openOptOut(id, opt.dataset.optout === "1", ctx);
      }
    });
  },
};

function listView(items, q) {
  return `<div class="card" style="padding:0;overflow:hidden">
    <table class="table">
      <thead><tr><th>Số điện thoại</th><th>Bệnh nhân</th><th>Trạng thái</th><th></th></tr></thead>
      <tbody>
        ${items.length ? items.map((c) => `<tr>
          <td><b>${esc(c.phone || "—")}</b></td>
          <td>${esc(c.patientNames || "—")}</td>
          <td>${c.blacklisted ? '<span class="tag noshow">Blacklist</span>' : '<span class="tag done">Bình thường</span>'}</td>
          <td class="nowrap"><button class="btn sm" data-open="${esc(c.customerId)}">Mở hồ sơ</button></td>
        </tr>`).join("") : `<tr><td colspan="4"><div class="empty" style="border:0"><b>Không tìm thấy khách nào.</b>${q ? "Thử số điện thoại khác hoặc xoá tìm kiếm." : "Chưa có khách hàng nào trong hệ thống."}</div></td></tr>`}
      </tbody>
    </table>
  </div>`;
}

function detailView(d) {
  if (!d) return "";
  const activeOptOut = (d.activeOptOuts || []).length > 0;
  return `
    <div class="card" style="margin-bottom:14px">
      <div class="row" style="gap:10px;flex-wrap:wrap">
        <b style="font-size:18px">${esc(d.phone || "—")}</b>
        ${d.blacklisted ? '<span class="tag noshow">Blacklist</span>' : ""}
        ${activeOptOut ? '<span class="tag cancelled">Từ chối nhận tin</span>' : '<span class="tag done">Đang nhận tin CSKH</span>'}
        ${d.activeNoShowCount ? `<span class="tag pending">No-show ${d.activeNoShowCount}</span>` : ""}
        <div class="spacer"></div>
        <span class="small muted">Khách tạo ngày ${fmtDate(d.createdAt)}</span>
      </div>
      <div class="small" style="margin-top:8px">
        ${(d.patients || []).length ? d.patients.map((p) => `${esc(p.fullName)}${p.birthYear ? " (" + p.birthYear + ")" : ""}`).join(" · ") : "Chưa có hồ sơ bệnh nhân"}
      </div>
    </div>

    <div class="grid-form">
      <section class="stack">
        ${optOutBox(d, activeOptOut)}

        <div class="card">
          <div class="card-title">Thống kê lịch hẹn</div>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            ${Object.entries(d.appointmentCounts || {}).map(([k, v]) => `<span class="tag">${esc(APPT_COUNT[k] || k)}: <b>${Number(v) || 0}</b></span>`).join("") || '<span class="small muted">Chưa có lịch hẹn.</span>'}
          </div>
        </div>

        <div class="card" style="padding:0;overflow:hidden">
          <div class="card-title" style="padding:14px 14px 0">Lịch sử khám gần đây <span class="count">${(d.recentVisits || []).length}</span></div>
          ${(d.recentVisits || []).length ? `<table class="table">
            <thead><tr><th>Thời gian</th><th>Bác sĩ</th><th>Dịch vụ</th><th>Trạng thái</th></tr></thead>
            <tbody>${d.recentVisits.map((v) => `<tr>
              <td class="small"><b>${fmtDateTime(v.dateTime)}</b></td>
              <td class="small">${esc(v.doctorName || "—")}</td>
              <td class="small">${esc(v.services || "—")}</td>
              <td class="small">${esc(v.status || "—")}</td>
            </tr>`).join("")}</tbody>
          </table>` : `<div class="empty" style="border:0"><b>Chưa có lịch sử khám.</b></div>`}
        </div>

        <div class="card" style="padding:0;overflow:hidden">
          <div class="card-title" style="padding:14px 14px 0">Công việc CSKH gần đây <span class="count">${(d.recentTasks || []).length}</span></div>
          ${(d.recentTasks || []).length ? `<table class="table">
            <thead><tr><th>Loại việc</th><th>Hạn SLA</th><th>Trạng thái</th><th>Kết quả</th></tr></thead>
            <tbody>${d.recentTasks.map((t) => {
              const st = TASK_STATUS[t.status] || { label: t.status || "—", tag: "" };
              return `<tr>
                <td class="small"><b>${esc(TASK_TYPE[t.taskType] || t.taskType)}</b></td>
                <td class="small">${t.slaDeadline ? fmtDateTime(t.slaDeadline) : "—"}${t.overdue ? ' <span class="tag noshow">Quá hạn</span>' : ""}</td>
                <td><span class="tag ${st.tag}">${esc(st.label)}</span></td>
                <td class="small">${esc(t.resultNote || "—")}</td>
              </tr>`;
            }).join("")}</tbody>
          </table>` : `<div class="empty" style="border:0"><b>Chưa có công việc CSKH.</b></div>`}
        </div>
      </section>

      <section class="stack">
        <div class="card" style="padding:0;overflow:hidden">
          <div class="card-title" style="padding:14px 14px 0">Tin đã gửi <span class="count">${(d.recentNotifications || []).length}</span>
            <a class="small right" href="#/l5?tab=logs&customer=${esc(d.customerId)}">Xem tất cả</a></div>
          ${(d.recentNotifications || []).length ? `<table class="table">
            <thead><tr><th>Thời gian</th><th>Loại</th><th>Kênh</th><th>Trạng thái</th></tr></thead>
            <tbody>${d.recentNotifications.map((n) => {
              const st = NOTIF_STATUS[n.status] || { label: n.status || "—", tag: "" };
              return `<tr>
                <td class="small">${fmtDateTime(n.createdAt)}</td>
                <td class="small">${esc(NOTIF_TYPE[n.notifType] || n.notifType || "—")}</td>
                <td class="small">${esc(CHANNEL[n.channel] || n.channel || "—")}</td>
                <td><span class="tag ${st.tag}">${esc(st.label)}</span>${n.errorCode ? ` <span class="small muted">${esc(n.errorCode)}</span>` : ""}</td>
              </tr>`;
            }).join("")}</tbody>
          </table>` : `<div class="empty" style="border:0"><b>Chưa gửi tin nào.</b></div>`}
        </div>

        <div class="card">
          <div class="card-title">Đánh giá gần đây <span class="count">${(d.recentFeedback || []).length}</span></div>
          ${(d.recentFeedback || []).length ? `<div class="stack">
            ${d.recentFeedback.map((f) => `<div style="border:1px solid var(--line);border-radius:10px;padding:10px 12px">
              <div class="row">
                <b>${stars(f.ratingScore)}</b>
                <span class="small muted">${fmtDateTime(f.createdAt)} · ${esc(f.doctorName || "—")}</span>
                <div class="spacer"></div>
                ${f.alert ? '<span class="tag noshow">Cảnh báo</span>' : ""}
                ${f.complaintId ? `<span class="tag pending">KN #${esc(f.complaintId)}</span>` : ""}
              </div>
              <div class="small" style="margin-top:4px">${esc(f.comment || "—")}</div>
            </div>`).join("")}
          </div>` : `<div class="small muted">Chưa có đánh giá nào.</div>`}
        </div>
      </section>
    </div>`;
}

function optOutBox(d, active) {
  return `<div class="card">
    <div class="card-title">Quyền nhận tin CSKH</div>
    <div class="row" style="gap:10px;flex-wrap:wrap">
      ${active ? '<span class="tag noshow">Khách đang từ chối nhận tin</span>' : '<span class="tag done">Khách đang nhận tin</span>'}
      <div class="spacer"></div>
      <button class="btn ${active ? "" : "danger"}" data-optout="${active ? 0 : 1}">${active ? "Bỏ từ chối nhận tin" : "Khách từ chối nhận tin"}</button>
    </div>
    <div class="small muted" style="margin-top:6px">Từ chối chỉ chặn nhắc lịch, hỏi thăm sau khám và mời tái khám. OTP và tin xác nhận/đổi/hủy lịch vẫn gửi bình thường.</div>
    ${active ? `<div class="stack" style="margin-top:10px">
      ${(d.activeOptOuts || []).map((o) => `<div style="border:1px solid var(--line);border-radius:10px;padding:8px 10px">
        <div class="row"><b>${esc(CHANNEL[o.channel] || o.channel || "Tất cả kênh")}</b>
          <div class="spacer"></div><span class="small muted">${fmtDateTime(o.createdAt)}</span></div>
        <div class="small muted">Lý do: ${esc(o.reason || "—")}${(o.excludedNotifTypes || []).length ? " · Loại trừ: " + o.excludedNotifTypes.map((t) => esc(NOTIF_TYPE[t] || t)).join(", ") : ""}</div>
      </div>`).join("")}
    </div>` : ""}
  </div>`;
}

function openOptOut(customerId, optedOut, ctx) {
  const d = drawer({
    title: optedOut ? "Khách từ chối nhận tin" : "Bỏ từ chối nhận tin",
    sub: `Khách #${esc(customerId)}`,
    body: `
      ${optedOut ? `<label class="field"><span class="lbl">Kênh áp dụng</span>
        <select data-channel>
          <option value="ALL" selected>Tất cả kênh CSKH</option>
          <option value="ZALO_ZNS">Chỉ Zalo ZNS</option>
          <option value="SMS">Chỉ SMS</option>
        </select></label>` : ""}
      <label class="field"><span class="lbl">Lý do <span class="req">*</span></span>
        <textarea data-reason placeholder="${optedOut ? "VD: Khách yêu cầu không nhận tin chăm sóc nữa." : "VD: Khách đồng ý nhận tin trở lại."}"></textarea></label>`,
    footer: `<button class="btn" data-cancel>Hủy</button><div class="spacer"></div>
      <button class="btn primary" data-ok>Xác nhận</button>`,
  });

  d.root.querySelector("[data-cancel]").onclick = () => d.close();
  d.root.querySelector("[data-ok]").onclick = async () => {
    const reason = d.root.querySelector("[data-reason]").value.trim();
    const channel = d.root.querySelector("[data-channel]")?.value || undefined;
    if (!reason) {
      toast("Bắt buộc nhập lý do.", "err");
      return;
    }
    try {
      await api.careOptOut(customerId, { optedOut, reason, ...(channel ? { channel } : {}) });
      toast(optedOut ? "Đã ghi nhận khách từ chối nhận tin CSKH." : "Đã bỏ từ chối nhận tin.", "ok");
      d.close();
      ctx.refresh();
    } catch (ex) {
      toast(ex.message, "err");
    }
  };
}
