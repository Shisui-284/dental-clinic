/** N2 — Dashboard tổng quan theo vai trò (Dentora Bento Clinical Layout · 5.2 §11, FR-36, FR-37). Không lộ dữ liệu y tế nhạy cảm. */
import { api } from "../api/index.js";
import { session, hasStaffPermission } from "../core/session.js";
import { esc, errorState, alertBanner } from "../core/ui.js";
import { fmtDate, roleLabel } from "../core/format.js";
import { ico } from "../core/icons.js";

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
      const totalToday = Number(d.myAppointmentsToday) || 0;
      const doneToday = Number(d.myCompletedToday) || 0;
      const donePct = totalToday > 0 ? Math.min(100, Math.round((doneToday / totalToday) * 100)) : 0;

      return `
        <div class="page-head">
          <div>
            <h1>Xin chào, ${esc(st.name || "Bác sĩ")}</h1>
            <div class="sub">Ngày ${todayStr} · Chỉ hiển thị chỉ số thuộc danh sách ca khám bạn phụ trách.</div>
          </div>
          <div class="spacer"></div>
          <a class="btn sm btn-dark" href="#/b2">${ico("stethoscope", 15)} Mở màn hình khám (B2)</a>
          <a class="btn sm" href="#/b1">${ico("calendar", 15)} Lịch cá nhân &amp; Xin nghỉ (B1)</a>
        </div>

        ${d.myMedicalSupportTasks > 0 ? alertBanner({
          kind: "danger",
          title: `Có ${d.myMedicalSupportTasks} yêu cầu CSKH cần hỗ trợ chuyên môn.`,
          text: "Vui lòng kiểm tra và phản hồi cho lễ tân tại màn hình khám B2.",
          actionHtml: `<a class="btn sm danger" href="#/b2?tab=support">Xem yêu cầu chuyên môn ${ico("arrowRight", 13)}</a>`,
        }) : ""}

        <div class="bento-grid">
          <section class="bento-dark">
            <div>
              <div class="row" style="justify-content:space-between;margin-bottom:14px">
                <div>
                  <div class="small muted" style="text-transform:uppercase;letter-spacing:.08em;font-weight:700">Hàng đợi lâm sàng hôm nay</div>
                  <h2 style="font-size:20px;margin-top:2px">Ưu tiên tiếp nhận</h2>
                </div>
                <span class="badge" style="background:rgba(196,240,66,.16);color:var(--lime);border-color:rgba(196,240,66,.28)">${ico("clock", 12)} ${todayStr}</span>
              </div>
              <div class="col" style="gap:10px">
                <a class="dark-metric" href="#/b2">
                  <div class="row">
                    <div class="dark-ico">${ico("stethoscope", 17)}</div>
                    <div>
                      <div style="font-weight:650">Bệnh nhân đã đến chờ khám</div>
                      <div class="small muted">Sẵn sàng mở bệnh án &amp; khám tại B2</div>
                    </div>
                  </div>
                  <b style="font-size:22px;color:var(--lime)">${d.myCheckedInWaiting}</b>
                </a>
                <a class="dark-metric" href="#/b2?tab=support">
                  <div class="row">
                    <div class="dark-ico" style="${d.myMedicalSupportTasks > 0 ? "background:rgba(248,113,113,.2);color:#FCA5A5" : ""}">${ico("heartPulse", 17)}</div>
                    <div>
                      <div style="font-weight:650">Yêu cầu CSKH cần chuyên môn</div>
                      <div class="small muted">Phản hồi hướng dẫn xử trí cho lễ tân</div>
                    </div>
                  </div>
                  <b style="font-size:22px;color:${d.myMedicalSupportTasks > 0 ? "#FCA5A5" : "#fff"}">${d.myMedicalSupportTasks}</b>
                </a>
              </div>
            </div>
            <div class="row" style="margin-top:18px;gap:10px">
              <a class="btn btn-lime sm" href="#/b2">${ico("play", 14)} Bắt đầu phiên khám (B2)</a>
              <a class="btn sm" href="#/b1" style="background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.15);color:#fff">Xem lịch tuần (B1)</a>
            </div>
          </section>

          <section class="bento-lime">
            <div>
              <div class="row" style="justify-content:space-between;margin-bottom:10px">
                <span style="font-weight:750;font-size:14px">Tiến độ ca khám hôm nay</span>
                <span class="badge" style="background:rgba(17,24,23,.12);color:var(--obsidian);border-color:transparent">${doneToday}/${totalToday} ca</span>
              </div>
              <div class="row" style="align-items:baseline;gap:10px">
                <div class="big-pct">${donePct}%</div>
                <span class="small" style="font-weight:650;opacity:.8">hoàn tất điều trị</span>
              </div>
              <div class="lime-bar"><div style="width:${donePct}%"></div></div>
            </div>
            <div class="grid-2" style="gap:10px;margin-top:6px">
              <div style="background:rgba(255,255,255,.45);padding:10px 12px;border-radius:12px">
                <div class="small" style="opacity:.75">Đơn nghỉ chờ duyệt</div>
                <b style="font-size:18px">${d.myPendingLeaveRequests}</b>
              </div>
              <div style="background:rgba(255,255,255,.45);padding:10px 12px;border-radius:12px">
                <div class="small" style="opacity:.75">Phản hồi cần chú ý</div>
                <b style="font-size:18px">${d.myAlertFeedbacks}</b>
              </div>
            </div>
          </section>
        </div>

        <div class="kpi">
          <a class="k" href="#/b1">
            <div class="k-top"><span>Lịch khám hôm nay</span><div class="k-ico">${ico("calendar", 17)}</div></div>
            <b>${d.myAppointmentsToday}</b>
            <div class="small muted">Xem lịch cá nhân →</div>
          </a>
          <a class="k" href="#/b2">
            <div class="k-top"><span>Đang chờ khám</span><div class="k-ico">${ico("clock", 17)}</div></div>
            <b style="color:var(--primary)">${d.myCheckedInWaiting}</b>
            <div class="small muted">Mở hàng đợi B2 →</div>
          </a>
          <a class="k" href="#/b2">
            <div class="k-top"><span>Đã hoàn tất</span><div class="k-ico" style="background:var(--ok-50);color:var(--success)">${ico("checkCircle", 17)}</div></div>
            <b style="color:var(--success)">${d.myCompletedToday}</b>
            <div class="small muted">Đã sinh việc CSKH</div>
          </a>
          <a class="k" href="#/b2?tab=support">
            <div class="k-top"><span>Hỗ trợ chuyên môn</span><div class="k-ico" style="${d.myMedicalSupportTasks > 0 ? "background:var(--danger-50);color:var(--danger)" : ""}">${ico("alertCircle", 17)}</div></div>
            <b style="color:${d.myMedicalSupportTasks > 0 ? "var(--danger)" : "var(--ink)"}">${d.myMedicalSupportTasks}</b>
            <div class="small muted">Phản hồi tại B2 →</div>
          </a>
        </div>`;
    }

    const isManager = role === "MANAGER";
    const canApproveLeave = isManager || hasStaffPermission("leave.approve");
    const totalActiveToday = (Number(d.confirmedToday) || 0) + (Number(d.checkedInToday) || 0) + (Number(d.completedToday) || 0);
    const completionPct = totalActiveToday > 0
      ? Math.min(100, Math.round(((Number(d.completedToday) || 0) / totalActiveToday) * 100))
      : 0;

    return `
      <div class="page-head">
        <div>
          <h1>Xin chào, ${esc(st.name || roleLabel(role))}</h1>
          <div class="sub">Ngày ${todayStr} · ${esc(roleLabel(role))} · Bấm vào từng thẻ để mở màn hình kèm bộ lọc tương ứng.</div>
        </div>
        <div class="spacer"></div>
        ${isManager
          ? `<a class="btn sm btn-dark" href="#/q5">${ico("chart", 15)} Báo cáo &amp; Audit (Q5)</a>
             <a class="btn sm" href="#/q3">${ico("shieldLock", 15)} Tài khoản &amp; Quyền (Q3)</a>`
          : `<a class="btn sm btn-dark" href="#/l2">${ico("plus", 15)} Tạo lịch hộ / Vãng lai (L2)</a>
             <a class="btn sm" href="#/l3">${ico("calendar", 15)} Điều phối hôm nay (L3)</a>`}
      </div>

      ${d.leaveConflictCount > 0 ? alertBanner({
        kind: "danger",
        title: `Có ${d.leaveConflictCount} lịch hẹn bị ảnh hưởng do bác sĩ nghỉ đột xuất!`,
        text: "Hệ thống không tự động hủy/dời lịch; lễ tân cần liên hệ từng khách để thống nhất phương án.",
        actionHtml: `<a class="btn sm danger" href="#/l3">Xem lịch bị ảnh hưởng (L3) ${ico("arrowRight", 13)}</a>`,
      }) : ""}

      ${d.overdueCareTasks > 0 ? alertBanner({
        kind: "warn",
        title: `Có ${d.overdueCareTasks} công việc CSKH quá hạn SLA 48 giờ.`,
        text: "Công việc quá hạn không tự đóng — vui lòng kiểm tra và cập nhật kết quả liên hệ.",
        actionHtml: `<a class="btn sm" href="${isManager ? "#/q5" : "#/l5?overdue=1"}">Xem danh sách quá hạn ${ico("arrowRight", 13)}</a>`,
      }) : ""}

      <div class="bento-grid">
        <section class="bento-dark">
          <div>
            <div class="row" style="justify-content:space-between;margin-bottom:14px">
              <div>
                <div class="small muted" style="text-transform:uppercase;letter-spacing:.08em;font-weight:700">${isManager ? "Trọng tâm giám sát phòng khám" : "Hàng đợi ưu tiên lễ tân"}</div>
                <h2 style="font-size:20px;margin-top:2px">Cần xử lý ngay</h2>
              </div>
              <span class="badge" style="background:rgba(196,240,66,.16);color:var(--lime);border-color:rgba(196,240,66,.28)">${ico("clock", 12)} ${todayStr}</span>
            </div>
            <div class="col" style="gap:10px">
              <a class="dark-metric" href="#/l1">
                <div class="row">
                  <div class="dark-ico">${ico("calendarCheck", 17)}</div>
                  <div>
                    <div style="font-weight:650">Lịch hẹn chờ duyệt (PENDING)</div>
                    <div class="small muted">${isManager ? "Theo dõi hàng đợi duyệt lịch ở L1" : "Kiểm tra slot &amp; xác nhận cho khách tại L1"}</div>
                  </div>
                </div>
                <b style="font-size:22px;color:var(--lime)">${d.pendingAppointments}</b>
              </a>
              <a class="dark-metric" href="${isManager ? "#/q1" : "#/l5?overdue=1"}">
                <div class="row">
                  <div class="dark-ico" style="${(isManager ? d.pendingLeaveRequests : d.overdueCareTasks) > 0 ? "background:rgba(248,113,113,.2);color:#FCA5A5" : ""}">${ico(isManager ? "umbrella" : "message", 17)}</div>
                  <div>
                    <div style="font-weight:650">${isManager ? "Đơn xin nghỉ bác sĩ chờ duyệt" : "Công việc CSKH quá hạn SLA 48h"}</div>
                    <div class="small muted">${isManager ? "Duyệt lịch nghỉ &amp; kiểm tra ca trùng tại Q1" : `Tổng đang chờ chăm sóc: ${d.waitingCareTasks}`}</div>
                  </div>
                </div>
                <b style="font-size:22px;color:${(isManager ? d.pendingLeaveRequests : d.overdueCareTasks) > 0 ? "#FCA5A5" : "#fff"}">${isManager ? d.pendingLeaveRequests : d.overdueCareTasks}</b>
              </a>
            </div>
          </div>
          <div class="row" style="margin-top:18px;gap:10px;flex-wrap:wrap">
            ${isManager
              ? `<a class="btn btn-lime sm" href="#/q5">${ico("chart", 14)} Mở báo cáo tổng hợp</a>
                 <a class="btn sm" href="#/q4" style="background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.15);color:#fff">${ico("settings", 14)} Cấu hình phòng khám</a>`
              : `<a class="btn btn-lime sm" href="#/l1">${ico("checkCircle", 14)} Duyệt lịch chờ (${d.pendingAppointments})</a>
                 <a class="btn sm" href="#/l3" style="background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.15);color:#fff">${ico("calendar", 14)} Điều phối hôm nay</a>`}
          </div>
        </section>

        <section class="bento-lime">
          <div>
            <div class="row" style="justify-content:space-between;margin-bottom:10px">
              <span style="font-weight:750;font-size:14px">Nhịp vận hành hôm nay</span>
              <span class="badge" style="background:rgba(17,24,23,.12);color:var(--obsidian);border-color:transparent">${d.completedToday}/${totalActiveToday} ca</span>
            </div>
            <div class="row" style="align-items:baseline;gap:10px">
              <div class="big-pct">${completionPct}%</div>
              <span class="small" style="font-weight:650;opacity:.8">tỉ lệ hoàn tất trong ngày</span>
            </div>
            <div class="lime-bar"><div style="width:${completionPct}%"></div></div>
          </div>
          <div class="grid-3" style="gap:8px;margin-top:6px">
            <div style="background:rgba(255,255,255,.45);padding:9px 10px;border-radius:12px">
              <div class="small" style="opacity:.75">Xác nhận</div>
              <b style="font-size:17px">${d.confirmedToday}</b>
            </div>
            <div style="background:rgba(255,255,255,.45);padding:9px 10px;border-radius:12px">
              <div class="small" style="opacity:.75">Đã đến</div>
              <b style="font-size:17px">${d.checkedInToday}</b>
            </div>
            <div style="background:rgba(255,255,255,.45);padding:9px 10px;border-radius:12px">
              <div class="small" style="opacity:.75">No-show</div>
              <b style="font-size:17px">${d.noShowToday}</b>
            </div>
          </div>
        </section>
      </div>

      <div class="kpi">
        <a class="k" href="#/l1">
          <div class="k-top"><span>Chờ duyệt (PENDING)</span><div class="k-ico" style="background:var(--warn-50);color:var(--warning)">${ico("clock", 17)}</div></div>
          <b style="color:${d.pendingAppointments > 0 ? "var(--warning)" : "var(--ink)"}">${d.pendingAppointments}</b>
          <div class="small muted">Mở màn L1 →</div>
        </a>
        <a class="k" href="#/l3">
          <div class="k-top"><span>Đã đến hôm nay</span><div class="k-ico">${ico("calendar", 17)}</div></div>
          <b style="color:var(--primary)">${d.checkedInToday}</b>
          <div class="small muted">Xác nhận: ${d.confirmedToday} · Xong: ${d.completedToday}</div>
        </a>
        <a class="k" href="${isManager ? "#/q5" : "#/l5?overdue=1"}">
          <div class="k-top"><span>CSKH quá hạn SLA</span><div class="k-ico" style="${d.overdueCareTasks > 0 ? "background:var(--danger-50);color:var(--danger)" : ""}">${ico("message", 17)}</div></div>
          <b style="color:${d.overdueCareTasks > 0 ? "var(--danger)" : "var(--ink)"}">${d.overdueCareTasks}</b>
          <div class="small muted">Chờ chăm sóc: ${d.waitingCareTasks}</div>
        </a>
        <a class="k" href="#/l6?tab=complaints">
          <div class="k-top"><span>Khiếu nại đang mở</span><div class="k-ico" style="${d.openComplaints > 0 ? "background:var(--danger-50);color:var(--danger)" : ""}">${ico("alertCircle", 17)}</div></div>
          <b style="color:${d.openComplaints > 0 ? "var(--danger)" : "var(--ink)"}">${d.openComplaints}</b>
          <div class="small muted">Cảnh báo đỏ: ${d.redAlertFeedbacks}</div>
        </a>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title">${ico("dashboard", 16)} ${isManager ? "Quản trị phòng khám" : "Tác vụ vận hành nhanh"}</div>
          <div class="row" style="flex-wrap:wrap;gap:8px">
            ${isManager ? `
              <a class="btn sm" href="#/q1">${ico("umbrella", 14)} Duyệt lịch nghỉ (${d.pendingLeaveRequests})</a>
              <a class="btn sm" href="#/q2">${ico("ban", 14)} Blacklist (${d.blacklistedCustomers} SĐT)</a>
              <a class="btn sm" href="#/q3">${ico("shieldLock", 14)} Tài khoản &amp; Quyền (Q3)</a>
              <a class="btn sm" href="#/q4">${ico("settings", 14)} Dịch vụ &amp; Cấu hình (Q4)</a>
              <a class="btn sm" href="#/q5">${ico("chart", 14)} Báo cáo, SLA &amp; Audit (Q5)</a>
            ` : `
              <a class="btn sm" href="#/l1">${ico("calendarCheck", 14)} Duyệt lịch chờ (${d.pendingAppointments})</a>
              <a class="btn sm" href="#/l2">${ico("calendarPlus", 14)} Tạo lịch hộ / Cấp cứu (L2)</a>
              <a class="btn sm" href="#/l4">${ico("users", 14)} Tra cứu hồ sơ 360 (L4)</a>
              <a class="btn sm" href="#/l5">${ico("message", 14)} Công việc CSKH (L5)</a>
              <a class="btn sm" href="#/l6">${ico("star", 14)} Phản hồi &amp; Khiếu nại (L6)</a>
              ${canApproveLeave ? `<a class="btn sm secondary" href="#/q1">${ico("umbrella", 14)} Duyệt lịch nghỉ bác sĩ</a>` : ""}
            `}
          </div>
        </div>
        <div class="card">
          <div class="card-title">${ico("shield", 16)} Chỉ số kiểm soát rủi ro hôm nay</div>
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
