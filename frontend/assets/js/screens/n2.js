/** N2 — Dashboard tổng quan theo vai trò (Lễ tân, Bác sĩ, Quản lý — 5.2 §11, FR-36, FR-37). Không lộ dữ liệu y tế nhạy cảm. */
import { api } from "../api/index.js";
import { session, hasStaffPermission } from "../core/session.js";
import { esc, errorState, alertBanner } from "../core/ui.js";
import { fmtDate, roleLabel } from "../core/format.js";

export default {
  id: "n2",
  title: "Tổng quan theo vai trò (N2)",
  staff: true,
  async render() {
    const st = session.staff || {};
    const role = st.role || "RECEPTIONIST";
    let d = null;
    let error = null;
    try {
      d = await api.dashboardSummary();
    } catch (ex) {
      error = ex.message;
    }

    const todayStr = fmtDate(d?.today || new Date());

    if (error && !d) {
      return `
        <div class="page-head"><div><h1>Tổng quan công việc</h1><div class="sub">Ngày ${todayStr} · ${esc(roleLabel(role))}</div></div></div>
        ${errorState({ message: error })}`;
    }

    if (role === "DOCTOR") {
      return `
        <div class="page-head">
          <div>
            <h1>Xin chào, ${esc(st.name || "Bác sĩ")}</h1>
            <div class="sub">Ngày ${todayStr} · Chỉ hiển thị chỉ số thuộc danh sách ca khám bạn phụ trách.</div>
          </div>
          <div class="spacer"></div>
          <a class="btn sm primary" href="#/b2">Mở màn hình khám (B2)</a>
          <a class="btn sm" href="#/b1">Lịch cá nhân &amp; Xin nghỉ (B1)</a>
        </div>

        ${d.myMedicalSupportTasks > 0 ? alertBanner({
          kind: "danger",
          title: `Có ${d.myMedicalSupportTasks} yêu cầu CSKH cần hỗ trợ chuyên môn.`,
          text: "Vui lòng kiểm tra và phản hồi cho lễ tân tại màn hình khám B2.",
          actionHtml: `<a class="btn sm danger" href="#/b2?tab=support">Xem yêu cầu chuyên môn →</a>`,
        }) : ""}

        <div class="kpi">
          <a class="k" href="#/b1"><span>Lịch khám hôm nay</span><b>${d.myAppointmentsToday}</b><div class="small muted">Xem lịch cá nhân →</div></a>
          <a class="k" href="#/b2"><span>Bệnh nhân đã đến chờ khám</span><b style="color:var(--primary)">${d.myCheckedInWaiting}</b><div class="small muted">Vào màn khám B2 →</div></a>
          <a class="k" href="#/b2"><span>Ca đã hoàn tất hôm nay</span><b style="color:var(--success)">${d.myCompletedToday}</b><div class="small muted">Đã sinh công việc CSKH</div></a>
          <a class="k" href="#/b2?tab=support"><span>CSKH cần hỗ trợ chuyên môn</span><b style="color:${d.myMedicalSupportTasks > 0 ? "var(--danger)" : "var(--ink)"}">${d.myMedicalSupportTasks}</b><div class="small muted">Phản hồi tại B2 →</div></a>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-title">Đơn xin nghỉ &amp; Phản hồi ca khám của tôi</div>
            <dl class="kv">
              <dt>Đơn nghỉ chờ duyệt</dt><dd><b>${d.myPendingLeaveRequests}</b> <a class="small" href="#/b1" style="margin-left:8px">Quản lý ở B1 →</a></dd>
              <dt>Phản hồi cần chú ý</dt><dd><b style="color:${d.myAlertFeedbacks > 0 ? "var(--danger)" : "var(--ink)"}">${d.myAlertFeedbacks}</b></dd>
            </dl>
          </div>
          <div class="card">
            <div class="card-title">Lối tắt chuyên môn</div>
            <div class="row" style="flex-wrap:wrap;gap:8px">
              <a class="btn primary sm" href="#/b2">🩺 Tiếp nhận khám &amp; Hoàn tất (B2)</a>
              <a class="btn sm" href="#/b1">📅 Lịch làm việc &amp; Xin nghỉ (B1)</a>
            </div>
          </div>
        </div>`;
    }

    const isManager = role === "MANAGER";
    const canApproveLeave = isManager || hasStaffPermission("leave.approve");

    return `
      <div class="page-head">
        <div>
          <h1>Xin chào, ${esc(st.name || roleLabel(role))}</h1>
          <div class="sub">Ngày ${todayStr} · ${esc(roleLabel(role))} · Bấm vào từng thẻ KPI để mở màn hình kèm bộ lọc tương ứng.</div>
        </div>
        <div class="spacer"></div>
        ${isManager
          ? `<a class="btn sm primary" href="#/q5">Xem báo cáo &amp; Audit (Q5)</a>
             <a class="btn sm" href="#/q3">Tài khoản &amp; Phân quyền (Q3)</a>`
          : `<a class="btn sm primary" href="#/l2">+ Tạo lịch hộ / Vãng lai (L2)</a>
             <a class="btn sm" href="#/l3">Điều phối hôm nay (L3)</a>`}
      </div>

      ${d.leaveConflictCount > 0 ? alertBanner({
        kind: "danger",
        title: `Có ${d.leaveConflictCount} lịch hẹn bị ảnh hưởng do bác sĩ nghỉ đột xuất!`,
        text: "Hệ thống không tự động hủy/dời lịch; lễ tân cần liên hệ từng khách để thống nhất phương án.",
        actionHtml: `<a class="btn sm danger" href="#/l3">Xem lịch bị ảnh hưởng (L3) →</a>`,
      }) : ""}

      ${d.overdueCareTasks > 0 ? alertBanner({
        kind: "warn",
        title: `Có ${d.overdueCareTasks} công việc CSKH quá hạn SLA 48 giờ.`,
        text: "Công việc quá hạn không tự đóng — vui lòng kiểm tra và cập nhật kết quả liên hệ.",
        actionHtml: `<a class="btn sm" href="${isManager ? "#/q5" : "#/l5?overdue=1"}">Xem danh sách quá hạn →</a>`,
      }) : ""}

      <div class="kpi">
        <a class="k" href="#/l1">
          <span>Chờ duyệt (PENDING)</span>
          <b style="color:${d.pendingAppointments > 0 ? "var(--warning)" : "var(--ink)"}">${d.pendingAppointments}</b>
          <div class="small muted">Mở màn L1 →</div>
        </a>
        <a class="k" href="#/l3">
          <span>Đã đến hôm nay</span>
          <b style="color:var(--primary)">${d.checkedInToday}</b>
          <div class="small muted">Đã xác nhận: ${d.confirmedToday} · Hoàn tất: ${d.completedToday}</div>
        </a>
        <a class="k" href="${isManager ? "#/q5" : "#/l5?overdue=1"}">
          <span>CSKH quá hạn SLA</span>
          <b style="color:${d.overdueCareTasks > 0 ? "var(--danger)" : "var(--ink)"}">${d.overdueCareTasks}</b>
          <div class="small muted">Chờ chăm sóc: ${d.waitingCareTasks}</div>
        </a>
        <a class="k" href="#/l6?tab=complaints">
          <span>Khiếu nại đang mở</span>
          <b style="color:${d.openComplaints > 0 ? "var(--danger)" : "var(--ink)"}">${d.openComplaints}</b>
          <div class="small muted">Cảnh báo đỏ: ${d.redAlertFeedbacks} · No-show hôm nay: ${d.noShowToday}</div>
        </a>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title">${isManager ? "Quản trị phòng khám" : "Tác vụ vận hành nhanh"}</div>
          <div class="row" style="flex-wrap:wrap;gap:8px">
            ${isManager ? `
              <a class="btn sm" href="#/q1">🏖️ Duyệt lịch nghỉ (${d.pendingLeaveRequests} chờ)</a>
              <a class="btn sm" href="#/q2">🚫 Blacklist (${d.blacklistedCustomers} SĐT)</a>
              <a class="btn sm" href="#/q3">🔐 Tài khoản &amp; Phân quyền (Q3)</a>
              <a class="btn sm" href="#/q4">⚙️ Dịch vụ &amp; Cấu hình (Q4)</a>
              <a class="btn sm" href="#/q5">📈 Báo cáo, SLA &amp; Audit (Q5)</a>
            ` : `
              <a class="btn sm" href="#/l1">✅ Duyệt lịch chờ (${d.pendingAppointments})</a>
              <a class="btn sm" href="#/l2">➕ Tạo lịch hộ / Cấp cứu (L2)</a>
              <a class="btn sm" href="#/l4">👤 Tra cứu hồ sơ 360 (L4)</a>
              <a class="btn sm" href="#/l5">💬 Công việc CSKH (L5)</a>
              <a class="btn sm" href="#/l6">⭐ Phản hồi &amp; Khiếu nại (L6)</a>
              ${canApproveLeave ? `<a class="btn sm secondary" href="#/q1">🏖️ Duyệt lịch nghỉ bác sĩ (leave.approve)</a>` : ""}
            `}
          </div>
        </div>
        <div class="card">
          <div class="card-title">Tình trạng hôm nay</div>
          <dl class="kv">
            <dt>Lịch trùng ca nghỉ</dt><dd><b style="color:${d.leaveConflictCount > 0 ? "var(--danger)" : "var(--success)"}">${d.leaveConflictCount}</b></dd>
            <dt>Khách không đến</dt><dd><b>${d.noShowToday}</b></dd>
            <dt>Cảnh báo phản hồi đỏ</dt><dd><b style="color:${d.redAlertFeedbacks > 0 ? "var(--danger)" : "var(--ink)"}">${d.redAlertFeedbacks}</b></dd>
            ${isManager ? `<dt>SĐT trong Blacklist</dt><dd><b>${d.blacklistedCustomers}</b></dd>` : ""}
          </dl>
        </div>
      </div>`;
  },
  mount(root, ctx) {
    root.querySelector("[data-retry]")?.addEventListener("click", () => ctx.refresh());
    return null;
  },
};

