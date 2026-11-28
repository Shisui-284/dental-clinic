/** Q1 — Quản lý Xếp ca làm việc, Duyệt nghỉ bác sĩ & Cảnh báo xung đột lịch hẹn */
import { api } from "../api/index.js";
import { esc, toast, confirmDanger, todayKey } from "../core/ui.js";
import { fmtDate, fmtTime } from "../core/format.js";

function leaveTag(st) {
  if (st === "APPROVED") return '<span class="tag confirmed">Đã duyệt</span>';
  if (st === "REJECTED") return '<span class="tag noshow">Từ chối</span>';
  return '<span class="tag pending">Chờ duyệt</span>';
}

export default {
  id: "q1",
  title: "Ca làm, Duyệt nghỉ & Xung đột (Q1)",
  staff: true,
  async render(ctx) {
    const tab = ctx.params.get("tab") === "schedules" ? "schedules" : "leaves";
    const status = ctx.params.get("status") || "";
    const filterDoc = ctx.params.get("doctorId") || "";
    const fromDate = ctx.params.get("fromDate") || "";

    let leaves = [];
    let conflicts = [];
    let schedules = [];
    let doctors = [];
    let error = null;

    try {
      const [lv, cf, ds, sc] = await Promise.all([
        api.staffLeaves(status ? { status } : {}),
        api.leaveConflicts({}),
        api.doctors(),
        tab === "schedules"
          ? api.doctorSchedules({ ...(filterDoc ? { staffId: filterDoc } : {}), ...(fromDate ? { fromDate } : {}) })
          : Promise.resolve([]),
      ]);
      leaves = Array.isArray(lv) ? lv : [];
      conflicts = Array.isArray(cf) ? cf : [];
      doctors = (Array.isArray(ds) ? ds : []).filter((d) => d.isActive);
      schedules = Array.isArray(sc) ? sc : [];
    } catch (ex) {
      error = ex.message;
    }

    const pendingCount = leaves.filter((l) => l.status === "PENDING").length;

    return `
      <div class="page-head">
        <div>
          <h1>Ca làm việc, Duyệt nghỉ bác sĩ & Xung đột</h1>
          <div class="sub">Phê duyệt đơn nghỉ, cảnh báo lịch CONFIRMED bị trùng qua View <code>v_appointment_leave_conflict</code> và xếp ca làm việc bác sĩ (FR-12, FR-13).</div>
        </div>
        <div class="spacer"></div>
        ${tab === "leaves" ? `
          <label class="row small">Trạng thái
            <select data-status style="width:160px;height:36px">
              <option value="">Tất cả</option>
              <option value="PENDING" ${status === "PENDING" ? "selected" : ""}>Chờ duyệt</option>
              <option value="APPROVED" ${status === "APPROVED" ? "selected" : ""}>Đã duyệt</option>
              <option value="REJECTED" ${status === "REJECTED" ? "selected" : ""}>Đã từ chối</option>
            </select>
          </label>` : ""}
      </div>

      <div class="tabs" style="margin-bottom:14px">
        <button data-tab="leaves" class="${tab === "leaves" ? "on" : ""}">Duyệt nghỉ & Xung đột ${pendingCount ? `(${pendingCount})` : ""}</button>
        <button data-tab="schedules" class="${tab === "schedules" ? "on" : ""}">Xếp ca làm việc bác sĩ</button>
      </div>

      ${error ? `<div class="banner danger">${esc(error)}</div>` : ""}
      ${conflicts.length ? `<div class="banner danger"><b>CẢNH BÁO: Có ${conflicts.length} lịch hẹn CONFIRMED đang trùng với ca nghỉ đã duyệt của bác sĩ!</b> Hệ thống không tự động hủy lịch khách — vui lòng chuyển Lễ tân tại L3 gọi khách dời lịch.</div>` : ""}

      ${tab === "leaves" ? `
        <div class="kpi">
          <div class="k"><span>Tổng đơn xin nghỉ</span><b>${leaves.length}</b></div>
          <div class="k"><span>Đang chờ duyệt</span><b>${pendingCount}</b></div>
          <div class="k"><span>Lịch hẹn trùng ca nghỉ</span><b style="color:${conflicts.length ? "var(--danger)" : "inherit"}">${conflicts.length}</b></div>
        </div>

        <div class="card" style="padding:0;overflow:hidden;margin-bottom:16px">
          <div style="padding:14px 16px;border-bottom:1px solid var(--line)"><b>Danh sách đơn xin nghỉ của bác sĩ</b></div>
          ${leaves.length ? `
            <table class="table">
              <thead><tr><th>Bác sĩ</th><th>Ngày nghỉ</th><th>Khung giờ</th><th>Lý do</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
              <tbody>
                ${leaves.map((l) => `
                  <tr>
                    <td><b>${esc(l.doctorName)}</b></td>
                    <td>${fmtDate(l.leaveDate + "T00:00:00")}</td>
                    <td>${esc(l.startTime)} – ${esc(l.endTime)}</td>
                    <td class="small">${esc(l.reason)}</td>
                    <td>${leaveTag(l.status)}${l.approvedByName ? `<div class="small muted">${esc(l.approvedByName)}</div>` : ""}</td>
                    <td class="nowrap">
                      ${l.status === "PENDING" ? `
                        <button class="btn sm primary" data-approve="${esc(l.id)}">Duyệt</button>
                        <button class="btn sm danger" data-reject="${esc(l.id)}">Từ chối</button>` : `<span class="small muted">Đã xử lý</span>`}
                    </td>
                  </tr>`).join("")}
              </tbody>
            </table>` : `<div class="empty" style="border:0"><b>Không có đơn xin nghỉ nào</b>Thử đổi bộ lọc trạng thái.</div>`}
        </div>

        <div class="card" style="padding:0;overflow:hidden">
          <div class="row" style="padding:14px 16px;border-bottom:1px solid var(--line);justify-content:space-between">
            <b>Lịch hẹn CONFIRMED bị trùng ca nghỉ (v_appointment_leave_conflict)</b>
            <span class="small muted">${conflicts.length} lịch cần dời</span>
          </div>
          ${conflicts.length ? `
            <table class="table">
              <thead><tr><th>Mã lịch</th><th>Bệnh nhân</th><th>SĐT</th><th>Bác sĩ nghỉ</th><th>Giờ hẹn</th><th>Ca nghỉ</th><th></th></tr></thead>
              <tbody>
                ${conflicts.map((c) => `
                  <tr>
                    <td><b class="mono">${esc(c.appointmentCode)}</b></td>
                    <td>${esc(c.patientName)}</td>
                    <td>${esc(c.phone)}</td>
                    <td>${esc(c.doctorName)}</td>
                    <td>${fmtDate(c.dateTime)} · <b>${fmtTime(c.dateTime)}</b></td>
                    <td class="small">${esc(c.leaveStartTime)}–${esc(c.leaveEndTime)} (${esc(c.leaveReason)})</td>
                    <td class="nowrap"><a class="btn sm primary" href="#/l3?date=${esc(c.leaveDate)}&conflict=1">Dời lịch tại L3</a></td>
                  </tr>`).join("")}
              </tbody>
            </table>` : `<div class="empty" style="border:0"><b>Không có xung đột lịch hẹn</b>Tất cả lịch đã xác nhận đều an toàn.</div>`}
        </div>
      ` : `
        <div class="grid-form">
          <section class="card">
            <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px">
              <div class="card-title" style="margin:0">Danh sách ca làm việc (${schedules.length})</div>
              <div class="row" style="gap:8px">
                <select data-filter-doc style="width:170px;height:34px">
                  <option value="">Tất cả bác sĩ</option>
                  ${doctors.map((d) => `<option value="${esc(d.id)}" ${filterDoc === d.id ? "selected" : ""}>${esc(d.name)}</option>`).join("")}
                </select>
                <input type="date" data-filter-from value="${esc(fromDate)}" style="width:150px;height:34px" title="Từ ngày">
              </div>
            </div>
            ${schedules.length ? `
              <table class="table">
                <thead><tr><th>Bác sĩ</th><th>Ngày làm việc</th><th>Khung giờ ca</th><th>Trạng thái</th></tr></thead>
                <tbody>
                  ${schedules.map((s) => `
                    <tr>
                      <td><b>${esc(s.doctorName || `BS #${s.staffId}`)}</b></td>
                      <td>${fmtDate(s.shiftDate + "T00:00:00")}</td>
                      <td>${esc(s.startTime)} – ${esc(s.endTime)}</td>
                      <td><span class="tag confirmed">${esc(s.status || "ACTIVE")}</span></td>
                    </tr>`).join("")}
                </tbody>
              </table>` : `<div class="empty" style="border:0"><b>Chưa có ca làm việc nào phù hợp</b>Tạo ca làm việc mới ở biểu mẫu bên phải.</div>`}
          </section>

          <section class="card">
            <div class="card-title">Thêm ca làm việc mới cho bác sĩ</div>
            <p class="small muted" style="margin-top:0">Ca làm việc được dùng để tính khung giờ trống động trên K4 và L2.</p>
            <form data-sched-form>
              <label class="field"><span class="lbl">Bác sĩ <span class="req">*</span></span>
                <select name="staffId" required>
                  <option value="">— Chọn bác sĩ —</option>
                  ${doctors.map((d) => `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("")}
                </select>
              </label>
              <label class="field"><span class="lbl">Ngày làm việc <span class="req">*</span></span>
                <input type="date" name="shiftDate" value="${todayKey()}" required>
              </label>
              <div class="grid-2">
                <label class="field"><span class="lbl">Giờ bắt đầu <span class="req">*</span></span>
                  <input type="time" name="startTime" value="08:00" required>
                </label>
                <label class="field"><span class="lbl">Giờ kết thúc <span class="req">*</span></span>
                  <input type="time" name="endTime" value="17:00" required>
                </label>
              </div>
              <div data-sched-err></div>
              <button class="btn primary block" type="submit" data-sched-submit>Tạo ca làm việc</button>
            </form>
          </section>
        </div>
      `}`;
  },
  mount(root, ctx) {
    root.querySelectorAll("[data-tab]").forEach((b) => {
      b.addEventListener("click", () => ctx.navigate("q1", { tab: b.dataset.tab }));
    });

    root.querySelector("[data-status]")?.addEventListener("change", (e) => {
      ctx.navigate("q1", { tab: "leaves", status: e.target.value });
    });

    const filterDoc = root.querySelector("[data-filter-doc]");
    const filterFrom = root.querySelector("[data-filter-from]");
    const applySchedFilter = () => ctx.navigate("q1", {
      tab: "schedules",
      doctorId: filterDoc?.value || "",
      fromDate: filterFrom?.value || "",
    });
    filterDoc?.addEventListener("change", applySchedFilter);
    filterFrom?.addEventListener("change", applySchedFilter);

    const schedForm = root.querySelector("[data-sched-form]");
    if (schedForm) {
      const errBox = root.querySelector("[data-sched-err]");
      const btn = root.querySelector("[data-sched-submit]");
      schedForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        errBox.innerHTML = "";
        const fd = new FormData(schedForm);
        const staffId = String(fd.get("staffId") || "");
        const shiftDate = String(fd.get("shiftDate") || "");
        const startTime = String(fd.get("startTime") || "");
        const endTime = String(fd.get("endTime") || "");
        if (!staffId || !shiftDate || !startTime || !endTime) {
          errBox.innerHTML = `<div class="banner danger">Vui lòng nhập đầy đủ thông tin ca làm việc.</div>`;
          return;
        }
        if (endTime <= startTime) {
          errBox.innerHTML = `<div class="banner danger">Giờ kết thúc phải lớn hơn giờ bắt đầu.</div>`;
          return;
        }
        btn.disabled = true;
        btn.textContent = "Đang tạo...";
        try {
          await api.createSchedule({
            staffId,
            shiftDate,
            startTime: startTime.length === 5 ? `${startTime}:00` : startTime,
            endTime: endTime.length === 5 ? `${endTime}:00` : endTime,
          });
          toast("Đã tạo ca làm việc thành công.", "ok");
          ctx.refresh();
        } catch (ex) {
          errBox.innerHTML = `<div class="banner danger">${esc(ex.message)}</div>`;
          btn.disabled = false;
          btn.textContent = "Tạo ca làm việc";
        }
      });
    }

    root.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-approve],[data-reject]");
      if (!btn) return;
      const isApprove = !!btn.dataset.approve;
      const id = btn.dataset.approve || btn.dataset.reject;

      const ok = await confirmDanger({
        title: isApprove ? "Phê duyệt đơn xin nghỉ?" : "Từ chối đơn xin nghỉ?",
        text: isApprove
          ? "Hệ thống sẽ kiểm tra các lịch CONFIRMED trùng khung giờ nghỉ và cảnh báo ngay cho Lễ tân."
          : "Đơn xin nghỉ sẽ chuyển sang trạng thái Từ chối.",
        confirmLabel: isApprove ? "Duyệt nghỉ" : "Từ chối",
      });
      if (!ok) return;

      try {
        const res = await api.approveLeave(id, isApprove ? "APPROVED" : "REJECTED");
        if (isApprove && res?.conflictCount > 0) {
          toast(`Đã duyệt nghỉ — CẢNH BÁO có ${res.conflictCount} lịch CONFIRMED bị trùng!`, "err");
        } else {
          toast(isApprove ? "Đã duyệt đơn xin nghỉ." : "Đã từ chối đơn xin nghỉ.", "ok");
        }
        ctx.refresh();
      } catch (ex) {
        toast(ex.message, "err");
      }
    });

    return null;
  },
};
