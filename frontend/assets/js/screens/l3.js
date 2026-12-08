/** L3 — Điều phối lịch trong ngày + Đã đến / Không đến / Hoàn tác / Lọc ghế & ca nghỉ */
import { api } from "../api/index.js";
import { hasStaffRole } from "../core/session.js";
import { esc, toast, drawer, confirmDanger, ticker, todayKey } from "../core/ui.js";
import { ico } from "../core/icons.js";
import { fmtDate, fmtTime, fmtRange, statusTag, sourceLabel, money, statusMeta, shortPhone } from "../core/format.js";

export default {
  id: "l3",
  title: "Điều phối lịch trong ngày",
  staff: true,
  async render(ctx) {
    const allDays = ctx.params.get("allDays") === "1";
    const date = allDays ? "" : (ctx.params.get("date") || todayKey());
    const doctorId = ctx.params.get("doctorId") || "";
    const status = ctx.params.get("status") || "";
    const chairId = ctx.params.get("chairId") || "";
    const onlyConflict = ctx.params.get("conflict") === "1";
    const q = (ctx.params.get("q") || "").trim();
    const readOnly = hasStaffRole("MANAGER");

    let items = [];
    let doctors = [];
    let chairs = [];
    let leaves = [];
    let error = null;
    try {
      const [r, ds, ch, sch] = await Promise.all([
        api.staffAppointments(date ? { date } : {}),
        api.doctors(),
        api.staffChairs().catch(() => []),
        api.schedules(date || todayKey()).catch(() => ({ leaves: [] })),
      ]);
      items = r.items || [];
      doctors = ds.filter((d) => d.isActive);
      chairs = Array.isArray(ch) ? ch : [];
      leaves = sch.leaves || [];
    } catch (ex) { error = ex.message; }

    ctx._l3Cache = { items, doctors, chairs };

    const qLower = q.toLowerCase();
    const filtered = items
      .filter((a) => (doctorId ? a.doctorId === doctorId : true))
      .filter((a) => (status ? a.status === status : true))
      .filter((a) => (chairId ? (a.chairIdNum === chairId || a.chairId === chairId) : true))
      .filter((a) => (onlyConflict ? (a.hasLeaveConflict || leaves.some((l) => l.doctorId === a.doctorId)) : true))
      .filter((a) => (!qLower ? true : (
        String(a.patientName || "").toLowerCase().includes(qLower)
        || String(a.phone || "").toLowerCase().includes(qLower)
        || String(a.code || "").toLowerCase().includes(qLower)
      )));

    const kpi = {
      total: items.filter((a) => a.status !== "CANCELLED").length,
      confirmed: items.filter((a) => a.status === "CONFIRMED").length,
      checked: items.filter((a) => a.status === "CHECKED_IN").length,
      noshow: items.filter((a) => a.status === "NO_SHOW").length,
    };

    return `
      <div class="page-head">
        <div><h1>Điều phối lịch trong ngày</h1>
          <div class="sub">Cập nhật Đã đến / Không đến, hoàn tác trong cùng ngày, theo dõi lịch bị ảnh hưởng do bác sĩ nghỉ.</div></div>
        <div class="spacer"></div>
        <label class="row small">Ngày <input type="date" value="${esc(date)}" data-date style="width:160px;height:36px"></label>
        <button type="button" class="btn sm ${allDays ? "primary" : ""}" data-all-days>Tất cả ngày</button>
      </div>

      ${readOnly ? `<div class="banner info"><span class="b-ico">${ico("eye", 17)}</span><div><b>Chế độ giám sát (chỉ đọc):</b> Quản lý chỉ theo dõi điều phối trong ngày; thao tác Đã đến / Không đến / Đổi / Hủy thuộc vai trò Lễ tân.</div></div>` : ""}
      ${error ? `<div class="banner danger">${esc(error)}</div>` : ""}
      ${leaves.length ? `<div class="banner danger"><b>${leaves.length} bác sĩ có lịch nghỉ trong ngày:</b>
        ${leaves.map((l) => esc(l.doctorName)).join(", ")}. Các lịch bị ảnh hưởng <b>không tự hủy/dời</b> — lễ tân liên hệ khách đổi lịch.</div>` : ""}

      <div class="kpi">
        <div class="k"><span>Tổng lịch (không tính đã hủy)</span><b>${kpi.total}</b></div>
        <div class="k"><span>Đã xác nhận</span><b>${kpi.confirmed}</b></div>
        <div class="k"><span>Đã đến</span><b>${kpi.checked}</b></div>
        <div class="k"><span>Không đến</span><b style="color:var(--danger)">${kpi.noshow}</b></div>
      </div>

      <div class="card" style="padding:14px 16px;margin-bottom:14px">
        <div class="row" style="flex-wrap:wrap;gap:10px">
          <input type="search" data-q value="${esc(q)}" placeholder="Tìm tên, SĐT, mã lịch..." style="width:210px;height:34px">
          <button type="button" class="btn sm primary" data-search-btn>Tìm</button>
          <label class="row small">Bác sĩ
            <select data-doctor style="width:170px;height:34px">
              <option value="">Tất cả</option>
              ${doctors.map((d) => `<option value="${esc(d.id)}" ${doctorId === d.id ? "selected" : ""}>${esc(d.name)}</option>`).join("")}
            </select></label>
          <label class="row small">Ghế nha
            <select data-chair style="width:140px;height:34px">
              <option value="">Tất cả ghế</option>
              ${chairs.map((c) => `<option value="${esc(c.id)}" ${chairId === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
            </select></label>
          <label class="row small">Trạng thái
            <select data-status style="width:155px;height:34px">
              <option value="">Tất cả</option>
              ${Object.entries({ PENDING: "Chờ xác nhận", CONFIRMED: "Đã xác nhận", CHECKED_IN: "Đã đến", NO_SHOW: "Không đến", COMPLETED: "Đã hoàn tất" }).map(([k, v]) => `<option value="${k}" ${status === k ? "selected" : ""}>${v}</option>`).join("")}
            </select></label>
          <label class="check small" style="margin:0"><input type="checkbox" data-conflict ${onlyConflict ? "checked" : ""}> Trùng ca nghỉ BS</label>
          <div class="spacer"></div>
          ${!readOnly ? `<a class="btn sm" href="#/l2">+ Tạo lịch</a>` : ""}
          <a class="btn sm" href="#/l1">Duyệt lịch chờ</a>
        </div>
      </div>

      ${filtered.length ? `
        <div class="card">
          <div class="tl">
            ${filtered.map((a) => {
              const lateMins = a.status === "CONFIRMED" ? Math.floor((Date.now() - new Date(a.start).getTime()) / 60000) : 0;
              const late = a.status === "CONFIRMED" && lateMins > 15;
              const onLeave = a.hasLeaveConflict || leaves.some((l) => l.doctorId === a.doctorId);
              const canEdit = a.status === "PENDING" || a.status === "CONFIRMED";
              return `<div class="row-item" data-appt="${esc(a.id)}">
                <div class="time">${fmtTime(a.start)}</div>
                <div class="dot" style="border-color:${a.status === "NO_SHOW" ? "var(--danger)" : a.status === "CHECKED_IN" ? "#1D4ED8" : "var(--teal)"}"></div>
                <div class="appt ${late || onLeave ? "warn" : ""}">
                  <div class="row">
                    <b>${esc(a.patientName)}</b>
                    ${statusTag(a.status)}
                    ${a.isPriority ? '<span class="tag priority">Cấp cứu</span>' : ""}
                    ${a.status === "CONFIRMED" ? `<span class="tag noshow ${late ? "" : "hidden"}" data-late-start="${esc(a.start)}">Trễ ${lateMins} phút</span>` : ""}
                    ${onLeave ? '<span class="tag noshow">Trùng ca nghỉ BS</span>' : ""}
                    <div class="spacer"></div>
                    <span class="small muted mono">${esc(a.code)}</span>
                  </div>
                  <div class="small muted" style="margin-top:4px">
                    ${fmtRange(a.start, a.duration)} · ${esc(a.doctorName || "Chưa chốt bác sĩ")} · Ghế ${esc(a.chairId || "—")} · ${esc(sourceLabel(a.source))} · ${esc(shortPhone(a.phone))}
                  </div>
                  <div class="small" style="margin-top:4px">${a.services.map((s) => esc(s.name)).join(" · ")}</div>
                  <div class="row" style="margin-top:8px;gap:6px;flex-wrap:wrap">
                    ${!readOnly && a.status === "CONFIRMED" ? `
                      <button class="btn sm primary" data-checkin="${esc(a.id)}">Đã đến</button>
                      <button class="btn sm danger" data-noshow="${esc(a.id)}">Không đến</button>` : ""}
                    ${!readOnly && canEdit ? `<button class="btn sm" data-reschedule="${esc(a.id)}">Đổi lịch</button>` : ""}
                    ${!readOnly && canEdit ? `<button class="btn sm ghost" data-cancel="${esc(a.id)}">Hủy lịch</button>` : ""}
                    ${!readOnly && a.status === "NO_SHOW" ? `<button class="btn sm" data-reverse="${esc(a.id)}">Hoàn tác Không đến</button>` : ""}
                    ${!readOnly && a.status === "PENDING" ? `<a class="btn sm" href="#/l1?date=${esc(date)}">Sang L1 để duyệt</a>` : ""}
                    <button class="btn sm ghost" data-detail="${esc(a.id)}">Chi tiết</button>
                  </div>
                </div>
              </div>`;
            }).join("")}
          </div>
        </div>` : `<div class="empty"><b>Không có lịch hẹn phù hợp bộ lọc.</b>Thử bỏ bộ lọc hoặc chọn ngày khác.</div>`}

      <div class="help" style="margin-top:10px">${date ? fmtDate(date + "T00:00:00") : "Tất cả các ngày"} · ${filtered.length}/${items.length} lịch · Quy tắc: Đã xác nhận → Đã đến; Không đến → hoàn tác trong cùng ngày (bắt buộc lý do).</div>`;
  },
  mount(root, ctx) {
    const getFilters = (override = {}) => {
      const dateVal = override.allDays === "1" ? "" : (override.date !== undefined ? override.date : root.querySelector("[data-date]").value);
      return {
        ...(dateVal ? { date: dateVal } : { allDays: "1" }),
        doctorId: root.querySelector("[data-doctor]").value,
        chairId: root.querySelector("[data-chair]").value,
        status: root.querySelector("[data-status]").value,
        conflict: root.querySelector("[data-conflict]").checked ? "1" : "",
        q: root.querySelector("[data-q]").value.trim(),
      };
    };
    const applyFilters = (override) => ctx.navigate("l3", getFilters(override));

    root.querySelector("[data-date]").addEventListener("change", (e) => applyFilters({ date: e.target.value, allDays: "" }));
    root.querySelector("[data-all-days]").addEventListener("click", () => applyFilters({ allDays: "1" }));
    root.querySelector("[data-search-btn]").addEventListener("click", () => applyFilters());
    root.querySelector("[data-doctor]").addEventListener("change", () => applyFilters());
    root.querySelector("[data-chair]").addEventListener("change", () => applyFilters());
    root.querySelector("[data-status]").addEventListener("change", () => applyFilters());
    root.querySelector("[data-conflict]").addEventListener("change", () => applyFilters());
    root.querySelector("[data-q]").addEventListener("keydown", (e) => { if (e.key === "Enter") applyFilters(); });

    const stop = ticker(() => {
      root.querySelectorAll("[data-late-start]").forEach((badge) => {
        const mins = Math.floor((Date.now() - new Date(badge.dataset.lateStart).getTime()) / 60000);
        if (mins > 15) {
          badge.textContent = `Trễ ${mins} phút`;
          badge.classList.remove("hidden");
          badge.closest(".appt")?.classList.add("warn");
        }
      });
    }, 30000);

    root.addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-checkin],[data-noshow],[data-reverse],[data-reschedule],[data-cancel],[data-detail]");
      if (!btn) return;
      const id = btn.dataset.checkin || btn.dataset.noshow || btn.dataset.reverse || btn.dataset.reschedule || btn.dataset.cancel || btn.dataset.detail;
      const cache = ctx._l3Cache || { items: [], doctors: [], chairs: [] };

      if (btn.dataset.checkin) {
        try { await api.checkIn(id); toast("Đã ghi nhận khách đến.", "ok"); ctx.refresh(); }
        catch (ex) { toast(ex.message, "err"); }
        return;
      }

      if (btn.dataset.noshow) {
        const ok = await confirmDanger({
          title: "Đánh dấu Không đến?",
          text: "Chỉ áp dụng khi khách đã trễ quá 15 phút. Khách sẽ bị tính 1 lần vắng; từ 3 lần trong 12 tháng sẽ bị khóa tự đặt lịch.",
          confirmLabel: "Không đến",
        });
        if (!ok) return;
        try { await api.noShow(id); toast("Đã đánh dấu Không đến.", "ok"); ctx.refresh(); }
        catch (ex) { toast(ex.message, "err"); }
        return;
      }

      if (btn.dataset.reverse) {
        const reason = await confirmDanger({
          title: "Hoàn tác Không đến?",
          text: "Chỉ áp dụng trong cùng ngày khám. Bộ đếm vắng sẽ được hoàn lại.",
          confirmLabel: "Hoàn tác",
          requireReason: true,
          reasonLabel: "Lý do hoàn tác",
        });
        if (!reason) return;
        try { await api.reverseNoShow(id, reason); toast("Đã hoàn tác, lịch chuyển sang Đã đến.", "ok"); ctx.refresh(); }
        catch (ex) { toast(ex.message, "err"); }
        return;
      }

      if (btn.dataset.cancel) {
        const reason = await confirmDanger({
          title: "Hủy lịch hẹn này?",
          text: "Khung giờ sẽ được giải phóng ngay. Bắt buộc nhập lý do hủy.",
          confirmLabel: "Hủy lịch",
          requireReason: true,
          reasonLabel: "Lý do hủy lịch",
        });
        if (!reason) return;
        try { await api.staffCancel(id, reason); toast("Đã hủy lịch hẹn.", "ok"); ctx.refresh(); }
        catch (ex) { toast(ex.message, "err"); }
        return;
      }

      if (btn.dataset.reschedule) {
        const a = cache.items.find((x) => x.id === id);
        if (a) openRescheduleDrawer(a, cache.doctors, cache.chairs, ctx);
        return;
      }

      if (btn.dataset.detail) {
        const a = cache.items.find((x) => x.id === id);
        if (a) showDetail(a, ctx);
      }
    });

    return () => stop();
  },
};

function openRescheduleDrawer(a, doctors, chairs, ctx) {
  const dt = new Date(a.start);
  const initDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  const initTime = `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
  const currentChair = a.chairIdNum || a.chairId || "";
  const d = drawer({
    title: `Đổi lịch — ${esc(a.patientName)}`,
    sub: `${esc(a.code)} · Không bị giới hạn mốc 4 giờ`,
    body: `
      <div class="banner info small">Lễ tân có thể đổi ngày giờ, bác sĩ hoặc ghế nha tự do (kể cả xử lý lịch bị trùng ca nghỉ của bác sĩ).</div>
      <div class="grid-2">
        <label class="field"><span class="lbl">Ngày hẹn mới <span class="req">*</span></span>
          <input type="date" data-new-date value="${esc(initDate)}">
        </label>
        <label class="field"><span class="lbl">Giờ hẹn mới <span class="req">*</span></span>
          <input type="time" data-new-time value="${esc(initTime)}">
        </label>
      </div>
      <label class="field"><span class="lbl">Bác sĩ phụ trách</span>
        <select data-new-doc>
          ${doctors.map((x) => `<option value="${esc(x.id)}" ${a.doctorId === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}
        </select>
      </label>
      <label class="field"><span class="lbl">Ghế nha</span>
        <select data-new-chair>
          <option value="">— Tự động chọn ghế trống —</option>
          ${(chairs || []).map((c) => `<option value="${esc(c.id)}" ${currentChair === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
        </select>
      </label>
      <label class="field"><span class="lbl">Ghi chú cập nhật</span>
        <input type="text" data-new-note value="${esc(a.note || "")}" maxlength="500" placeholder="VD: Dời lịch do bác sĩ nghỉ đột xuất">
      </label>
      <div data-rerr></div>`,
    footer: `<button class="btn" data-close>Đóng</button><div class="spacer"></div>
      <button class="btn primary" data-save>Lưu thay đổi</button>`,
  });

  d.root.querySelector("[data-close]").onclick = () => d.close();
  d.root.querySelector("[data-save]").onclick = async () => {
    const newDate = d.root.querySelector("[data-new-date]").value;
    const newTime = d.root.querySelector("[data-new-time]").value;
    const doctorId = d.root.querySelector("[data-new-doc]").value;
    const chairId = d.root.querySelector("[data-new-chair]").value;
    const note = d.root.querySelector("[data-new-note]").value.trim();
    const errBox = d.root.querySelector("[data-rerr]");
    errBox.innerHTML = "";
    if (!newDate || !newTime) {
      errBox.innerHTML = `<div class="banner danger">Vui lòng chọn đủ ngày và giờ hẹn mới.</div>`;
      return;
    }
    const iso = `${newDate}T${newTime}:00+07:00`;
    try {
      await api.staffReschedule(a.id, {
        start: iso,
        doctorId: doctorId || undefined,
        chairId: chairId || undefined,
        note: note || undefined,
      });
      toast("Đã đổi lịch hẹn thành công.", "ok");
      d.close();
      ctx.navigate("l3", { date: newDate });
    } catch (ex) {
      errBox.innerHTML = `<div class="banner danger">${esc(ex.message)}</div>`;
    }
  };
}

function showDetail(a, ctx) {
  const m = statusMeta(a.status);
  const d = drawer({
    title: esc(a.patientName),
    sub: `${esc(a.code)} · ${statusTag(a.status)}`,
    body: `
      <dl class="kv">
        <dt>Ngày giờ</dt><dd>${fmtDate(a.start)} · ${fmtRange(a.start, a.duration)}</dd>
        <dt>Bác sĩ</dt><dd>${esc(a.doctorName || "Chưa chốt")}</dd>
        <dt>Ghế</dt><dd>${esc(a.chairId || "—")}</dd>
        <dt>SĐT</dt><dd>${esc(a.phone)}</dd>
        <dt>Nguồn</dt><dd>${esc(sourceLabel(a.source))}</dd>
        <dt>Dịch vụ</dt><dd>${a.services.map((s) => esc(s.name)).join("<br>")}</dd>
        <dt>Thời lượng</dt><dd>${a.duration} phút</dd>
        <dt>Tạm tính</dt><dd>${money(a.services.reduce((t, s) => t + s.price, 0))}</dd>
        <dt>Ghi chú</dt><dd>${esc(a.note || "—")}</dd>
      </dl>
      <div class="banner info small" style="margin-top:14px">${esc(m.note)}</div>
      ${a.cancelReason ? `<div class="banner danger small">Lý do hủy: ${esc(a.cancelReason)}</div>` : ""}
      ${a.reversedReason ? `<div class="banner warn small">Hoàn tác Không đến: ${esc(a.reversedReason)}</div>` : ""}`,
    footer: `<button class="btn" data-close>Đóng</button><div class="spacer"></div>
      ${a.status === "CONFIRMED" ? `<button class="btn primary" data-ci>Đã đến</button>` : ""}`,
  });

  d.root.querySelector("[data-close]").onclick = () => d.close();
  const ci = d.root.querySelector("[data-ci]");
  if (ci) ci.onclick = async () => {
    try { await api.checkIn(a.id); d.close(); toast("Đã ghi nhận khách đến.", "ok"); ctx.refresh(); }
    catch (ex) { toast(ex.message, "err"); }
  };
}
