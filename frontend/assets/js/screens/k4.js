/** K4 — Chọn ngày giờ (khung trống động) + chế độ đổi lịch (?id=) */
import { api } from "../api/index.js";
import { getDraft, setDraft, session } from "../core/session.js";
import { navigate } from "../core/router.js";
import { esc, toast } from "../core/ui.js";
import { money, fmtTime, fmtDate, weekday, pad } from "../core/format.js";

function key(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default {
  id: "k4",
  title: "Chọn ngày giờ",
  step: 4,
  async render(ctx) {
    const d = getDraft();
    const changeId = ctx.params.get("id");
    let targetAppt = null;
    let serviceIds = d.serviceIds || [];
    let doctorId = ctx.params.has("doctorId") ? (ctx.params.get("doctorId") || null) : (d.doctorId || null);

    // Chế độ đổi lịch đi từ K7: tự tải lịch hẹn hiện tại để lấy serviceIds & doctorId
    if (changeId) {
      try {
        const listRes = await api.myAppointments({ phone: session.customer?.phone || d.phone, scope: "upcoming" });
        targetAppt = (listRes.items || []).find((x) => x.id === changeId) || null;
        if (targetAppt) {
          serviceIds = targetAppt.serviceIds?.length ? targetAppt.serviceIds : serviceIds;
          if (!ctx.params.has("doctorId")) {
            doctorId = targetAppt.doctorId || null;
          }
        }
      } catch { /* ignore */ }
    }

    if (!serviceIds.length) {
      return `<div class="empty"><b>${changeId ? "Không tìm thấy lịch hẹn cần đổi" : "Chưa chọn dịch vụ"}</b>
        ${changeId ? "Vui lòng quay lại danh sách lịch hẹn của bạn." : "Vui lòng quay lại bước chọn dịch vụ."}
        <div style="margin-top:12px"><a class="btn primary" href="#/${changeId ? "k7" : "k3"}">${changeId ? "Về lịch hẹn của tôi" : "Chọn dịch vụ"}</a></div></div>`;
    }

    const defaultDate = targetAppt?.start
      ? key(new Date(targetAppt.start))
      : key(new Date(Date.now() + 86400000));
    const date = ctx.params.get("date") || defaultDate;

    const [res, services, doctors] = await Promise.all([
      api.slots({
        date,
        serviceIds,
        doctorId,
        phone: d.phone || session.customer?.phone,
        patientFullName: targetAppt?.patientName || d.patient?.fullName,
        birthYear: d.patient?.birthYear,
      }),
      api.services(),
      api.doctors(),
    ]);

    const days = Array.from({ length: 30 }, (_, i) => {
      const x = new Date();
      x.setDate(x.getDate() + i);
      return { k: key(x), d: x };
    });
    const morning = res.slots.filter((s) => new Date(s.start).getHours() < 12);
    const afternoon = res.slots.filter((s) => new Date(s.start).getHours() >= 12);
    const selected = changeId ? null : (d.start || null);

    const price = services.filter((s) => serviceIds.includes(s.id)).reduce((t, s) => t + s.price, 0);
    const priceText = price ? money(price) : "";
    const activeDoctors = doctors.filter((x) => x.isActive);

    return `
      <div class="cust-grid">
        <section class="stack">
          ${changeId ? `
            <div class="banner info">
              <div>
                Bạn đang <b>đổi lịch hẹn ${esc(targetAppt?.code || "")}</b> (${esc(targetAppt?.patientName || "")} · cũ: ${targetAppt?.start ? `${fmtDate(targetAppt.start)} ${fmtTime(targetAppt.start)}` : "—"}).
                Sau khi đổi, lịch sẽ chuyển về trạng thái <b>Chờ xác nhận</b>.
              </div>
            </div>
            <div class="card">
              <div class="grid-2">
                <label class="field" style="margin:0"><span class="lbl">Bác sĩ (có thể đổi)</span>
                  <select data-resched-doc>
                    <option value="">— Để hệ thống phân bổ —</option>
                    ${activeDoctors.map((x) => `<option value="${esc(x.id)}" ${doctorId === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}
                  </select>
                </label>
                <label class="field" style="margin:0"><span class="lbl">Ghi chú đổi lịch (không bắt buộc)</span>
                  <input type="text" data-resched-note maxlength="500" value="${esc(targetAppt?.note || "")}" placeholder="VD: Đổi sang buổi chiều do bận họp">
                </label>
              </div>
            </div>` : ""}

          <div class="card">
            <div class="row" style="justify-content:space-between;margin-bottom:10px">
              <h2>Chọn ngày</h2>
              <span class="small muted">Chỉ đặt trước 2 giờ – 30 ngày</span>
            </div>
            <div class="days">
              ${days.map((x) => `<button type="button" class="day ${x.k === date ? "on" : ""}" data-date="${x.k}">
                <b>${pad(x.d.getDate())}</b>${weekday(x.d)}<br><span class="small">${pad(x.d.getMonth() + 1)}</span></button>`).join("")}
            </div>
          </div>

          <div class="card">
            ${res.holiday ? `<div class="banner warn"><b>Phòng khám nghỉ lễ${res.holidayName ? `: ${esc(res.holidayName)}` : ""}.</b> Vui lòng chọn ngày làm việc khác.</div>` : ""}
            <div class="card-title">Buổi sáng <span class="count">08:00–11:30</span></div>
            <div class="slots">${morning.map((s) => slot(s, selected)).join("") || '<div class="small muted">Không có khung buổi sáng.</div>'}</div>
            <div class="card-title" style="margin-top:18px">Buổi chiều <span class="count">13:30–17:30</span></div>
            <div class="slots">${afternoon.map((s) => slot(s, selected)).join("") || '<div class="small muted">Không có khung buổi chiều.</div>'}</div>
            <div class="help" style="margin-top:12px">Giờ gạch = đã kín hoặc ngoài thời gian cho phép. Hệ thống tự gán ghế nha, bạn không cần chọn ghế.</div>
          </div>
        </section>

        <aside class="summary">
          <div class="card">
            <div class="card-title">Tóm tắt</div>
            <div class="line"><span>Số dịch vụ</span><b>${serviceIds.length}</b></div>
            <div class="line"><span>Thời lượng</span><b data-dur="${res.duration}">${res.duration} phút</b></div>
            <div class="line"><span class="small muted">Đã gồm đệm ghế${res.isNewPatient ? " + 15 phút hồ sơ mới" : ""}</span></div>
            <div class="line"><span>Ngày</span><b>${esc(date.split("-").reverse().join("/"))}</b></div>
            <div class="line"><span>Giờ</span><b data-picked>${selected ? fmtTime(selected) : "Chưa chọn"}</b></div>
            ${priceText ? `<div class="line"><span>Giá tham khảo</span><b>${priceText}</b></div>` : ""}
            <hr class="sep">
            <button class="btn primary block" data-next ${selected ? "" : "disabled"}>${changeId ? "Xác nhận đổi lịch" : "Tiếp tục xác thực"}</button>
            <a class="btn block" href="#/${changeId ? "k7" : "k3"}" style="margin-top:8px">Quay lại</a>
          </div>
        </aside>
      </div>`;
  },
  mount(root, ctx) {
    const d = getDraft();
    const changeId = ctx.params.get("id");
    const date = ctx.params.get("date");
    const docSel = root.querySelector("[data-resched-doc]");
    let picked = changeId ? null : (d.start || null);
    const btn = root.querySelector("[data-next]");

    const reloadParams = (nextDate, nextDoc) => {
      const p = new URLSearchParams();
      if (nextDate) p.set("date", nextDate);
      if (changeId) {
        p.set("id", changeId);
        p.set("doctorId", nextDoc ?? "");
      }
      navigate("k4", p);
    };

    root.querySelectorAll("[data-date]").forEach((b) => {
      b.addEventListener("click", () => {
        if (!changeId) setDraft({ start: null });
        reloadParams(b.dataset.date, docSel?.value);
      });
    });

    if (docSel) {
      docSel.addEventListener("change", () => {
        reloadParams(date || root.querySelector(".day.on")?.dataset.date, docSel.value);
      });
    }

    root.querySelectorAll("[data-slot]").forEach((b) => {
      if (b.disabled) return;
      b.addEventListener("click", () => {
        picked = b.dataset.slot;
        root.querySelectorAll("[data-slot]").forEach((x) => x.classList.toggle("on", x === b));
        const label = root.querySelector("[data-picked]");
        if (label) label.textContent = fmtTime(picked);
        if (btn) btn.disabled = false;
      });
    });

    if (btn) btn.addEventListener("click", async () => {
      if (!picked) return;
      btn.disabled = true;
      btn.textContent = "Đang kiểm tra...";
      try {
        if (changeId) {
          const newDoctorId = docSel ? (docSel.value || undefined) : (d.doctorId || undefined);
          const note = root.querySelector("[data-resched-note]")?.value?.trim() || undefined;
          await api.reschedule(changeId, { start: picked, doctorId: newDoctorId, note });
          toast("Đã cập nhật lịch hẹn. Vui lòng chờ lễ tân xác nhận lại.", "ok");
          navigate("k7");
        } else {
          const durEl = root.querySelector("[data-dur]");
          const durationHint = durEl ? Number(durEl.dataset.dur) || undefined : undefined;
          setDraft({ start: picked, ...(durationHint ? { durationHint } : {}) });
          navigate("k5");
        }
      } catch (ex) {
        root.querySelector(".stack")?.insertAdjacentHTML("afterbegin",
          `<div class="banner danger">${esc(ex.message)} <a href="#/k4${changeId ? "?id=" + encodeURIComponent(changeId) : ""}">Chọn giờ khác</a></div>`);
        btn.disabled = false;
        btn.textContent = changeId ? "Xác nhận đổi lịch" : "Tiếp tục xác thực";
      }
    });

    return null;
  },
};

function slot(s, selected) {
  return `<button type="button" class="slot ${s.start === selected ? "on" : ""}" data-slot="${s.start}" ${s.available ? "" : "disabled"}>${fmtTime(s.start)}</button>`;
}
