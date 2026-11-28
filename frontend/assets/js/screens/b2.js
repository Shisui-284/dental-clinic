/** B2 — Bác sĩ: Khám điều trị & Hoàn tất khám (UC-14) + Phản hồi Hỗ trợ chuyên môn CSKH. */
import { api } from "../api/index.js";
import { hasStaffRole } from "../core/session.js";
import { esc, toast, drawer } from "../core/ui.js";
import { fmtDate, fmtDateTime, fmtRange, shortPhone } from "../core/format.js";

const TASK_TYPE = {
  POST_VISIT_CHECK: "Hỏi thăm sau khám",
  RECALL: "Nhắc tái khám",
  CONFIRM_CALL: "Gọi xác nhận lịch",
  REMINDER: "Nhắc lịch hẹn",
};

export default {
  id: "b2",
  title: "Khám điều trị & Hỗ trợ chuyên môn (B2)",
  staff: true,
  async render(ctx) {
    const tab = ctx.params.get("tab") === "support" ? "support" : "exam";
    const isDoctor = hasStaffRole("DOCTOR");
    let checkedIn = [];
    let supportTasks = [];
    let services = [];
    let error = null;

    try {
      const [apRes, spRes, svRes] = await Promise.all([
        api.staffAppointments({ status: "CHECKED_IN" }),
        isDoctor ? api.doctorCareTasks().catch(() => []) : Promise.resolve([]),
        api.services().catch(() => []),
      ]);
      checkedIn = apRes.items || [];
      supportTasks = Array.isArray(spRes) ? spRes : [];
      services = Array.isArray(svRes) ? svRes : [];
    } catch (ex) {
      error = ex.message;
    }

    ctx._b2Cache = { checkedIn, supportTasks, services };

    const overdue = supportTasks.filter((t) => t.overdue).length;

    return `
      <div class="page-head">
        <div>
          <h1>Khám điều trị & Hỗ trợ chuyên môn (B2)</h1>
          <div class="sub">Ghi nhận kết quả điều trị, xác nhận cảnh báo đỏ tiền sử y tế (AES-256), cập nhật tiến trình Buổi X/Y và phản hồi yêu cầu CSKH.</div>
        </div>
        <div class="spacer"></div>
        <a class="btn sm" href="#/b1">← Lịch khám cá nhân (B1)</a>
      </div>

      ${error ? `<div class="banner danger">${esc(error)}</div>` : ""}

      <div class="kpi">
        <div class="k"><span>Ca đang chờ hoàn tất khám</span><b>${checkedIn.length}</b></div>
        <div class="k"><span>Việc CSKH chờ bác sĩ phản hồi</span><b>${supportTasks.length}</b></div>
        <div class="k"><span>Việc CSKH quá hạn SLA</span><b style="color:var(--danger)">${overdue}</b></div>
      </div>

      <div class="tabs" style="margin-bottom:14px">
        <button data-tab="exam" class="${tab === "exam" ? "on" : ""}">Ca khám chờ hoàn tất (${checkedIn.length})</button>
        <button data-tab="support" class="${tab === "support" ? "on" : ""}">Hỗ trợ chuyên môn CSKH (${supportTasks.length})</button>
      </div>

      ${tab === "exam" ? `
        <div class="card" style="padding:0;overflow:hidden">
          <table class="table">
            <thead><tr><th>Thời gian</th><th>Mã lịch</th><th>Bệnh nhân</th><th>Dịch vụ</th><th>Ghế</th><th></th></tr></thead>
            <tbody>
              ${checkedIn.length ? checkedIn.map((a) => `<tr>
                <td class="small"><b>${fmtDate(a.start)}</b><div>${fmtRange(a.start, a.duration)}</div></td>
                <td class="mono small">${esc(a.code)}</td>
                <td><b>${esc(a.patientName)}</b><div class="small muted">${esc(shortPhone(a.phone))}</div></td>
                <td class="small">${a.services.map((s) => `${esc(s.name)}${s.isTemporary ? ' <span class="tag pending">Tạm</span>' : ""}`).join("<br>")}</td>
                <td class="small">${esc(a.chairId || "—")}</td>
                <td class="nowrap"><button class="btn sm primary" data-exam="${esc(a.id)}">Khám & Hoàn tất</button></td>
              </tr>`).join("") : `<tr><td colspan="6"><div class="empty" style="border:0"><b>Không có bệnh nhân đang ở trạng thái Đã đến (CHECKED_IN).</b>Khi Lễ tân check-in tại L3, ca khám sẽ xuất hiện tại đây.</div></td></tr>`}
            </tbody>
          </table>
        </div>
      ` : `
        <div class="card" style="padding:0;overflow:hidden">
          <table class="table">
            <thead><tr><th>Bệnh nhân</th><th>Loại việc</th><th>Lịch hẹn</th><th>Yêu cầu của lễ tân</th><th>Hạn SLA</th><th>Phụ trách</th><th></th></tr></thead>
            <tbody>
              ${supportTasks.length ? supportTasks.map((t) => `<tr>
                <td><b>${esc(t.patientName || "—")}</b><div class="small muted">${esc(shortPhone(t.phone) || "")}</div></td>
                <td><b>${esc(TASK_TYPE[t.taskType] || t.taskType)}</b><div class="small muted">${esc(t.doctorName || "")}</div></td>
                <td class="small">${t.appointmentTime ? fmtDateTime(t.appointmentTime) : "—"}</td>
                <td class="small">${esc(t.medicalRequestNote || "—")}</td>
                <td class="small">${t.slaDeadline ? fmtDateTime(t.slaDeadline) : "—"}${t.overdue ? `<div class="small" style="color:var(--danger)">Quá hạn</div>` : ""}</td>
                <td class="small">${esc(t.assigneeName || "Chưa gán")}</td>
                <td class="nowrap"><button class="btn sm primary" data-respond="${esc(t.taskId)}">Phản hồi</button></td>
              </tr>`).join("") : `<tr><td colspan="7"><div class="empty" style="border:0"><b>Không có việc CSKH nào chờ phản hồi chuyên môn.</b></div></td></tr>`}
            </tbody>
          </table>
        </div>
      `}`;
  },
  mount(root, ctx) {
    root.querySelectorAll("[data-tab]").forEach((b) => {
      b.onclick = () => ctx.navigate("b2", { tab: b.dataset.tab });
    });

    const openExamById = async (apptId) => {
      try {
        const examCtx = await api.doctorExamContext(apptId);
        const services = ctx._b2Cache?.services || [];
        openExamDrawer(examCtx, services, ctx);
      } catch (ex) {
        toast(ex.message, "err");
      }
    };

    const autoExamId = ctx.params.get("exam");
    if (autoExamId) {
      setTimeout(() => openExamById(autoExamId), 60);
    }

    root.addEventListener("click", async (e) => {
      const exBtn = e.target.closest("[data-exam]");
      if (exBtn) {
        await openExamById(exBtn.dataset.exam);
        return;
      }
      const btn = e.target.closest("[data-respond]");
      if (!btn) return;
      const task = (ctx._b2Cache?.supportTasks || []).find((t) => String(t.taskId) === btn.dataset.respond);
      if (task) openResponse(task, ctx);
    });
  },
};

function openExamDrawer(ec, allServices, ctx) {
  const existingProg = (ec.activeProgresses || []).find((p) => p.status === "IN_PROGRESS") || null;
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  const d = drawer({
    title: `Khám & Hoàn tất — ${esc(ec.patientName)}`,
    sub: `${esc(ec.appointmentCode || "")} · ${esc(ec.patientCode || "")} · Năm sinh ${esc(ec.birthYear || "—")}`,
    body: `
      ${ec.hasMedicalAlert ? `
        <div class="banner danger">
          <div>
            <b>⚠ CẢNH BÁO ĐỎ TIỀN SỬ Y TẾ (AES-256):</b>
            <div style="margin:4px 0 8px">${esc(ec.medicalHistory || "Bệnh nhân có tiền sử bệnh cần lưu ý")}</div>
            <label class="check" style="margin:0;color:#7F1D1D">
              <input type="checkbox" data-ack-alert>
              <span><b>Tôi xác nhận đã đọc và nắm rõ cảnh báo tiền sử y tế này trước khi điều trị</b> <span class="req">*</span></span>
            </label>
          </div>
        </div>` : `<div class="banner info small">Bệnh nhân chưa có cảnh báo đỏ tiền sử y tế.</div>`}

      <label class="field" style="margin-top:10px">
        <span class="lbl">Bổ sung / cập nhật tiền sử y tế (tùy chọn — tự mã hóa AES-256)</span>
        <input type="text" data-new-med maxlength="4000" placeholder="Để trống nếu không thay đổi tiền sử hiện tại">
      </label>

      <hr class="sep">
      <div class="card-title">Dịch vụ thực tế đã thực hiện <span class="req">*</span></div>
      <div class="stack" style="margin-bottom:12px" data-exam-svcs>
        ${(ec.services || []).map((s) => `
          <div style="border:1px solid var(--line);border-radius:8px;padding:8px 10px" data-svc-row="${esc(s.apptServiceId)}">
            <label class="check" style="margin:0">
              <input type="checkbox" data-svc-chk checked>
              <span><b>${esc(s.serviceName)}</b>${s.isTemporary ? ' <span class="tag pending">Dịch vụ tạm vãng lai</span>' : ""}</span>
            </label>
            ${s.isTemporary ? `
              <label class="field" style="margin:8px 0 0"><span class="lbl">Thay thế bằng dịch vụ chính thức <span class="req">*</span></span>
                <select data-svc-replace>
                  <option value="">— Chọn dịch vụ thực tế —</option>
                  ${allServices.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} (${x.duration} phút)</option>`).join("")}
                </select>
              </label>` : `<input type="hidden" data-svc-id value="${esc(s.serviceId || "")}">`}
          </div>`).join("")}
      </div>

      <label class="field"><span class="lbl">Ghi chú lâm sàng nội bộ (chỉ bác sĩ xem, không hiện trên cổng K8)</span>
        <textarea data-clinical rows="2" maxlength="4000" placeholder="Chẩn đoán, thuốc kê, lưu ý kỹ thuật..."></textarea>
      </label>
      <label class="field"><span class="lbl">Kết quả điều trị (hiển thị cho khách hàng) <span class="req">*</span></span>
        <textarea data-result rows="3" maxlength="4000" placeholder="VD: Đã nhổ răng số 48 an toàn, khâu 2 mũi, hướng dẫn chườm lạnh..."></textarea>
      </label>
      <label class="field"><span class="lbl">Ngày tái khám đề xuất (tự động sinh việc RECALL)</span>
        <input type="date" data-next-date min="${tomorrow}">
      </label>

      <hr class="sep">
      <label class="check" style="margin-bottom:8px">
        <input type="checkbox" data-use-prog ${existingProg ? "checked" : ""}>
        <span><b>Cập nhật tiến trình điều trị nhiều buổi (Buổi X/Y)</b></span>
      </label>
      <div data-prog-box class="${existingProg ? "" : "hidden"}" style="padding:10px 12px;border:1px dashed var(--teal);border-radius:10px;background:#F0FDFA">
        ${existingProg ? `<div class="small muted" style="margin-bottom:8px">Đang có: <b>${esc(existingProg.serviceName)}</b> (${esc(existingProg.progressDisplay)})</div>` : ""}
        <label class="field"><span class="lbl">Dịch vụ liệu trình</span>
          <select data-prog-svc>
            ${allServices.map((x) => `<option value="${esc(x.id)}" ${existingProg && String(existingProg.serviceId) === String(x.id) ? "selected" : ""}>${esc(x.name)}</option>`).join("")}
          </select>
        </label>
        <div class="grid-2">
          <label class="field" style="margin:0"><span class="lbl">Buổi hiện tại (X)</span>
            <input type="number" data-prog-cur min="1" max="100" value="${existingProg ? Math.min(Number(existingProg.totalSessions), Number(existingProg.currentSession) + 1) : 1}"></label>
          <label class="field" style="margin:0"><span class="lbl">Tổng số buổi (Y)</span>
            <input type="number" data-prog-tot min="1" max="100" value="${existingProg ? existingProg.totalSessions : 6}"></label>
        </div>
      </div>`,
    footer: `<button class="btn" data-dismiss>Đóng</button><div class="spacer"></div>
      <button class="btn primary" data-complete>Hoàn tất khám & Khóa hồ sơ</button>`,
  });

  d.root.querySelector("[data-dismiss]").onclick = () => d.close();
  const useProg = d.root.querySelector("[data-use-prog]");
  const progBox = d.root.querySelector("[data-prog-box]");
  useProg.onchange = () => progBox.classList.toggle("hidden", !useProg.checked);

  const btn = d.root.querySelector("[data-complete]");
  btn.onclick = async () => {
    const ack = d.root.querySelector("[data-ack-alert]");
    if (ec.hasMedicalAlert && (!ack || !ack.checked)) {
      toast("Bắt buộc tích xác nhận đã đọc Cảnh báo đỏ tiền sử y tế.", "err");
      return;
    }
    const treatmentResult = d.root.querySelector("[data-result]").value.trim();
    if (!treatmentResult) {
      toast("Bắt buộc nhập kết quả điều trị.", "err");
      return;
    }

    const performedServices = [];
    let missingTempReplace = false;
    d.root.querySelectorAll("[data-svc-row]").forEach((row) => {
      const checked = row.querySelector("[data-svc-chk]").checked;
      const replaceSel = row.querySelector("[data-svc-replace]");
      const fixedId = row.querySelector("[data-svc-id]")?.value;
      const svcId = replaceSel ? replaceSel.value : fixedId;
      if (checked && replaceSel && !svcId) missingTempReplace = true;
      performedServices.push({
        apptServiceId: Number(row.dataset.svcRow),
        ...(svcId ? { serviceId: Number(svcId) } : {}),
        isPerformed: checked,
      });
    });
    if (missingTempReplace) {
      toast("Vui lòng chọn dịch vụ chính thức thay thế cho dịch vụ tạm.", "err");
      return;
    }
    if (!performedServices.some((x) => x.isPerformed)) {
      toast("Cần chọn ít nhất 1 dịch vụ đã thực hiện.", "err");
      return;
    }

    const updatedMedicalHistory = d.root.querySelector("[data-new-med]").value.trim();
    const clinicalNote = d.root.querySelector("[data-clinical]").value.trim();
    const nextAppointmentDate = d.root.querySelector("[data-next-date]").value || null;

    let treatmentProgress = null;
    if (useProg.checked) {
      const cur = Number(d.root.querySelector("[data-prog-cur]").value);
      const tot = Number(d.root.querySelector("[data-prog-tot]").value);
      const svcId = Number(d.root.querySelector("[data-prog-svc]").value);
      if (!tot || cur < 1 || cur > tot) {
        toast("Buổi hiện tại (X) phải nằm trong khoảng 1..Y.", "err");
        return;
      }
      treatmentProgress = {
        ...(existingProg ? { progressId: existingProg.progressId } : {}),
        serviceId: svcId,
        currentSession: cur,
        totalSessions: tot,
      };
    }

    btn.disabled = true;
    btn.textContent = "Đang lưu & khóa hồ sơ...";
    try {
      const res = await api.doctorCompleteTreatment(ec.appointmentId, {
        acknowledgedMedicalAlert: ec.hasMedicalAlert ? true : undefined,
        ...(updatedMedicalHistory ? { updatedMedicalHistory } : {}),
        ...(clinicalNote ? { clinicalNote } : {}),
        treatmentResult,
        ...(nextAppointmentDate ? { nextAppointmentDate } : {}),
        performedServices,
        ...(treatmentProgress ? { treatmentProgress } : {}),
      });
      const taskCount = (res?.generatedCareTasks || []).length;
      toast(`Đã hoàn tất khám & khóa hồ sơ! Tự sinh ${taskCount} công việc CSKH.`, "ok");
      d.close();
      ctx.navigate("b2");
    } catch (ex) {
      toast(ex.message, "err");
      btn.disabled = false;
      btn.textContent = "Hoàn tất khám & Khóa hồ sơ";
    }
  };
}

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
