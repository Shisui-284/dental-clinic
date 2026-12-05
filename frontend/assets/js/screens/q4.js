/** Q4 — Quản trị Danh mục Dịch vụ, Cấu hình Phòng khám, Ngày nghỉ lễ & Ghế nha (Chỉ Quản lý — UC-03, FR-34, FR-35). */
import { api } from "../api/index.js";
import { saveScreenFilters, getScreenFilters } from "../core/session.js";
import { esc, toast, drawer, confirmSheet, emptyState, errorState, setFieldError, clearFieldErrors } from "../core/ui.js";
import { fmtDate, money } from "../core/format.js";
import { ico } from "../core/icons.js";

const CONFIG_LABELS = {
  clinic_open_time: { label: "Giờ mở cửa phòng khám (HH:mm)", type: "time" },
  clinic_close_time: { label: "Giờ đóng cửa phòng khám (HH:mm)", type: "time" },
  chair_buffer_minutes: { label: "Thời gian đệm vệ sinh ghế nha (phút)", type: "number" },
  new_patient_buffer_minutes: { label: "Thời gian đệm hồ sơ bệnh nhân mới (phút)", type: "number" },
  booking_min_lead_hours: { label: "Khách tự đặt trước tối thiểu (giờ)", type: "number" },
  booking_max_lead_days: { label: "Khách tự đặt trước tối đa (ngày)", type: "number" },
  customer_change_min_hours: { label: "Cửa sổ khách tự đổi/hủy trước giờ hẹn (giờ)", type: "number" },
  late_noshow_minutes: { label: "Ngưỡng trễ đánh dấu Không đến (phút)", type: "number" },
  blacklist_threshold: { label: "Số lần Không đến để khóa Blacklist", type: "number" },
  blacklist_window_months: { label: "Cửa sổ đếm Không đến (tháng)", type: "number" },
  care_sla_hours: { label: "Hạn cam kết xử lý SLA CSKH (giờ)", type: "number" },
};

export default {
  id: "q4",
  title: "Dịch vụ & Cấu hình (Q4)",
  staff: true,
  async render(ctx) {
    const saved = getScreenFilters("q4", { tab: "services" });
    const tab = ctx.params.get("tab") || saved.tab || "services";
    saveScreenFilters("q4", { tab });

    let services = [];
    let configs = [];
    let holidays = [];
    let chairs = [];
    let error = null;

    try {
      if (tab === "services") services = await api.managerServices();
      else if (tab === "configs") configs = await api.managerConfigs();
      else if (tab === "holidays") holidays = await api.managerHolidays();
      else if (tab === "chairs") chairs = await api.managerChairs();
    } catch (ex) {
      error = ex.message;
    }

    return `
      <div class="page-head">
        <div>
          <h1>Dịch vụ nha khoa &amp; Cấu hình hệ thống</h1>
          <div class="sub">Thiết lập danh mục dịch vụ (FR-34), giờ làm việc, thời gian đệm, ngưỡng Blacklist, ngày nghỉ lễ &amp; ghế nha (FR-35). Mọi thay đổi tự động ghi Audit Log.</div>
        </div>
        <div class="spacer"></div>
        ${tab === "services" ? `<button type="button" class="btn sm primary" data-add-service>+ Thêm dịch vụ</button>` : ""}
        ${tab === "holidays" ? `<button type="button" class="btn sm primary" data-add-holiday>+ Thêm ngày lễ</button>` : ""}
        ${tab === "chairs" ? `<button type="button" class="btn sm primary" data-add-chair>+ Thêm ghế nha</button>` : ""}
      </div>

      <div class="tabs" role="tablist">
        <button type="button" class="${tab === "services" ? "on" : ""}" data-tab="services">Danh mục dịch vụ</button>
        <button type="button" class="${tab === "configs" ? "on" : ""}" data-tab="configs">Cấu hình vận hành</button>
        <button type="button" class="${tab === "holidays" ? "on" : ""}" data-tab="holidays">Ngày nghỉ lễ</button>
        <button type="button" class="${tab === "chairs" ? "on" : ""}" data-tab="chairs">Ghế nha</button>
      </div>

      ${error ? errorState({ message: error }) : ""}
      ${tab === "services" ? renderServices(services) : ""}
      ${tab === "configs" ? renderConfigs(configs) : ""}
      ${tab === "holidays" ? renderHolidays(holidays) : ""}
      ${tab === "chairs" ? renderChairs(chairs) : ""}`;
  },
  mount(root, ctx) {
    root.querySelector("[data-retry]")?.addEventListener("click", () => ctx.refresh());
    root.querySelectorAll("[data-tab]").forEach((b) => {
      b.onclick = () => {
        saveScreenFilters("q4", { tab: b.dataset.tab });
        ctx.navigate("q4", { tab: b.dataset.tab });
      };
    });

    // Services
    root.querySelector("[data-add-service]")?.addEventListener("click", () => openServiceDrawer(null, ctx));
    root.addEventListener("click", async (e) => {
      const editSvc = e.target.closest("[data-edit-service]");
      if (editSvc) {
        const list = await api.managerServices().catch(() => []);
        const item = list.find((s) => String(s.serviceId) === editSvc.dataset.editService);
        if (item) openServiceDrawer(item, ctx);
        return;
      }
      const toggleSvc = e.target.closest("[data-toggle-service]");
      if (toggleSvc) {
        const id = toggleSvc.dataset.toggleService;
        const active = toggleSvc.dataset.active === "1";
        try {
          await api.toggleService(id, !active);
          toast(active ? "Đã tạm ngừng dịch vụ." : "Đã kích hoạt lại dịch vụ.", "ok");
          ctx.refresh();
        } catch (ex) { toast(ex.message, "err"); }
        return;
      }

      // Holidays
      const delHol = e.target.closest("[data-del-holiday]");
      if (delHol) {
        const ok = await confirmSheet({
          title: `Xóa ngày nghỉ lễ ${delHol.dataset.name}?`,
          text: "Sau khi xóa, hệ thống sẽ mở lại khung giờ trống cho ngày này.",
          confirmLabel: "Xóa ngày lễ",
          confirmKind: "danger",
        });
        if (!ok) return;
        try {
          await api.deleteHoliday(delHol.dataset.delHoliday);
          toast("Đã xóa ngày nghỉ lễ.", "ok");
          ctx.refresh();
        } catch (ex) { toast(ex.message, "err"); }
        return;
      }

      // Chairs
      const editChair = e.target.closest("[data-edit-chair]");
      if (editChair) {
        const list = await api.managerChairs().catch(() => []);
        const item = list.find((c) => String(c.chairId) === editChair.dataset.editChair);
        if (item) openChairDrawer(item, ctx);
      }
    });

    root.querySelector("[data-add-holiday]")?.addEventListener("click", () => openHolidayDrawer(ctx));
    root.querySelector("[data-add-chair]")?.addEventListener("click", () => openChairDrawer(null, ctx));

    // Configs form
    const cfgForm = root.querySelector("[data-config-form]");
    if (cfgForm) {
      cfgForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        clearFieldErrors(cfgForm);
        const errBox = cfgForm.querySelector("[data-cfg-err]");
        errBox.innerHTML = "";

        const items = [];
        let openVal = "";
        let closeVal = "";
        let valid = true;

        cfgForm.querySelectorAll("[data-cfg-key]").forEach((inp) => {
          const key = inp.dataset.cfgKey;
          const group = inp.dataset.cfgGroup || "general";
          const type = inp.dataset.cfgType || "text";
          const raw = inp.value.trim();

          if (type === "number") {
            const num = Number(raw);
            if (!Number.isInteger(num) || num < 0) {
              setFieldError(inp, "Giá trị phải là số nguyên không âm.");
              valid = false;
              return;
            }
            items.push({ configKey: key, configValue: num, configGroup: group });
          } else if (type === "time") {
            if (!/^\d{2}:\d{2}$/.test(raw)) {
              setFieldError(inp, "Định dạng giờ HH:mm.");
              valid = false;
              return;
            }
            if (key === "clinic_open_time") openVal = raw;
            if (key === "clinic_close_time") closeVal = raw;
            items.push({ configKey: key, configValue: raw, configGroup: group });
          } else {
            let parsed = raw;
            try { parsed = JSON.parse(raw); } catch { /* giữ nguyên string */ }
            items.push({ configKey: key, configValue: parsed, configGroup: group });
          }
        });

        if (openVal && closeVal && closeVal <= openVal) {
          setFieldError(cfgForm.querySelector('[data-cfg-key="clinic_close_time"]'), "Giờ đóng cửa phải muộn hơn giờ mở cửa.");
          valid = false;
        }
        if (!valid) return;

        const btn = cfgForm.querySelector("[data-save-cfg]");
        btn.disabled = true;
        btn.textContent = "Đang lưu...";
        try {
          await api.updateConfigs(items);
          toast("Đã lưu cấu hình phòng khám (ghi Audit Log).", "ok");
          ctx.refresh();
        } catch (ex) {
          errBox.innerHTML = `<div class="banner danger">${esc(ex.message)}</div>`;
          btn.disabled = false;
          btn.textContent = "Lưu cấu hình";
        }
      });
    }

    return null;
  },
};

function renderServices(services) {
  if (!services.length) {
    return emptyState({ icon: "tooth", title: "Chưa có dịch vụ nào", text: "Thêm dịch vụ nha khoa để khách hàng có thể đặt lịch.", ctaLabel: "+ Thêm dịch vụ", ctaAttr: "data-add-service" });
  }
  return `
    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Tên dịch vụ</th><th>Thời lượng</th><th>Giá tham khảo</th><th>Tái khám định kỳ</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>
            ${services.map((s) => `<tr>
              <td><b>${esc(s.name)}</b></td>
              <td>${esc(s.duration)} phút</td>
              <td>${s.price != null ? money(s.price) : '<span class="muted">Liên hệ</span>'}</td>
              <td class="small">${s.followupCycleDays ? `${s.followupCycleDays} ngày` : "—"}</td>
              <td>${s.isActive
                ? `<span class="tag done"><span class="tag-ico">${ico("check", 12)}</span>Đang hoạt động</span>`
                : `<span class="tag cancelled"><span class="tag-ico">${ico("x", 12)}</span>Ngừng hoạt động</span>`}</td>
              <td class="nowrap">
                <button type="button" class="btn sm" data-edit-service="${esc(s.serviceId)}">Sửa</button>
                <button type="button" class="btn sm ${s.isActive ? "danger" : "secondary"}" data-toggle-service="${esc(s.serviceId)}" data-active="${s.isActive ? "1" : "0"}">
                  ${s.isActive ? "Ngừng" : "Kích hoạt"}
                </button>
              </td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>`;
}

function renderConfigs(configs) {
  return `
    <div class="banner info"><span class="b-ico">${ico("info", 17)}</span><div>Khóa bí mật (JWT Secret, AES-256 Key, Zalo/SMS API Key) được nạp từ biến môi trường máy chủ, không lưu hay hiển thị tại đây.</div></div>
    <div class="card">
      <form data-config-form>
        <div class="grid-2">
          ${configs.map((c) => {
            const meta = CONFIG_LABELS[c.configKey] || { label: c.configKey, type: typeof c.configValue === "number" ? "number" : "text" };
            const val = typeof c.configValue === "object" && c.configValue !== null
              ? JSON.stringify(c.configValue)
              : String(c.configValue ?? "");
            return `<label class="field">
              <span class="lbl">${esc(meta.label)} <span class="small muted mono">(${esc(c.configKey)})</span></span>
              <input type="${meta.type === "time" ? "time" : meta.type === "number" ? "number" : "text"}"
                     data-cfg-key="${esc(c.configKey)}" data-cfg-group="${esc(c.configGroup || "general")}" data-cfg-type="${meta.type}"
                     value="${esc(val)}">
            </label>`;
          }).join("")}
        </div>
        <div data-cfg-err></div>
        <div class="row" style="margin-top:8px">
          <div class="spacer"></div>
          <button type="submit" class="btn primary" data-save-cfg>Lưu cấu hình</button>
        </div>
      </form>
    </div>`;
}

function renderHolidays(holidays) {
  if (!holidays.length) {
    return emptyState({ icon: "calendar", title: "Chưa có ngày nghỉ lễ", text: "Thêm ngày nghỉ lễ để hệ thống tự động chặn lịch đặt vào ngày nghỉ.", ctaLabel: "+ Thêm ngày lễ", ctaAttr: "data-add-holiday" });
  }
  return `
    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Ngày nghỉ lễ</th><th>Tên ngày lễ</th><th></th></tr></thead>
          <tbody>
            ${holidays.map((h) => `<tr>
              <td><b>${fmtDate(h.holidayDate)}</b></td>
              <td>${esc(h.name)}</td>
              <td class="nowrap" style="text-align:right">
                <button type="button" class="btn sm danger" data-del-holiday="${esc(h.holidayId)}" data-name="${esc(h.name)}">Xóa</button>
              </td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>`;
}

function renderChairs(chairs) {
  if (!chairs.length) {
    return emptyState({ icon: "settings", title: "Chưa có ghế nha nào", text: "Thêm ghế nha để hệ thống phân bổ khung giờ trống.", ctaLabel: "+ Thêm ghế nha", ctaAttr: "data-add-chair" });
  }
  return `
    <div class="card" style="padding:0;overflow:hidden">
      <div class="table-wrap">
        <table class="table">
          <thead><tr><th>Tên ghế nha</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>
            ${chairs.map((c) => `<tr>
              <td><b>${esc(c.chairName)}</b></td>
              <td>${c.status === "ACTIVE"
                ? `<span class="tag done"><span class="tag-ico">${ico("check", 12)}</span>Đang hoạt động (ACTIVE)</span>`
                : `<span class="tag pending"><span class="tag-ico">${ico("clock", 12)}</span>Bảo trì (MAINTENANCE)</span>`}</td>
              <td class="nowrap" style="text-align:right">
                <button type="button" class="btn sm" data-edit-chair="${esc(c.chairId)}">Cập nhật</button>
              </td>
            </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>`;
}

function openServiceDrawer(svc, ctx) {
  const isEdit = !!svc;
  const d = drawer({
    title: isEdit ? `Sửa dịch vụ: ${esc(svc.name)}` : "Thêm dịch vụ nha khoa",
    body: `
      <form data-svc-form>
        <label class="field"><span class="lbl">Tên dịch vụ <span class="req">*</span></span>
          <input type="text" name="name" value="${esc(svc?.name || "")}" placeholder="Ví dụ: Cạo vôi răng"></label>
        <label class="field"><span class="lbl">Thời lượng dự kiến (phút) <span class="req">*</span></span>
          <input type="number" name="duration" min="5" max="480" value="${esc(svc?.duration ?? 30)}"></label>
        <label class="field"><span class="lbl">Giá tham khảo (VNĐ)</span>
          <input type="number" name="price" min="0" step="10000" value="${esc(svc?.price ?? "")}" placeholder="Để trống nếu liên hệ"></label>
        <label class="field"><span class="lbl">Chu kỳ tái khám mặc định (ngày)</span>
          <input type="number" name="followupCycleDays" min="1" value="${esc(svc?.followupCycleDays ?? "")}" placeholder="Ví dụ: 180"></label>
        <div data-err></div>
      </form>`,
    footer: `<button type="button" class="btn" data-cancel>Hủy</button><div class="spacer"></div>
      <button type="button" class="btn primary" data-save>Lưu dịch vụ</button>`,
  });
  d.root.querySelector("[data-cancel]").onclick = () => d.close();
  const form = d.root.querySelector("[data-svc-form]");
  const btn = d.root.querySelector("[data-save]");
  const errBox = d.root.querySelector("[data-err]");
  btn.onclick = async () => {
    clearFieldErrors(form);
    errBox.innerHTML = "";
    const fd = new FormData(form);
    const name = String(fd.get("name") || "").trim();
    const duration = Number(fd.get("duration"));
    const priceRaw = String(fd.get("price") || "").trim();
    const cycleRaw = String(fd.get("followupCycleDays") || "").trim();
    let ok = true;
    if (name.length < 2) { setFieldError(form.querySelector('[name="name"]'), "Tên dịch vụ tối thiểu 2 ký tự."); ok = false; }
    if (!Number.isInteger(duration) || duration < 5) { setFieldError(form.querySelector('[name="duration"]'), "Thời lượng phải lớn hơn hoặc bằng 5 phút."); ok = false; }
    if (!ok) return;

    const payload = {
      name,
      duration,
      price: priceRaw === "" ? null : Number(priceRaw),
      followupCycleDays: cycleRaw === "" ? null : Number(cycleRaw),
      isActive: svc ? svc.isActive : true,
    };
    btn.disabled = true;
    try {
      if (isEdit) await api.updateService(svc.serviceId, payload);
      else await api.createService(payload);
      toast(isEdit ? "Đã cập nhật dịch vụ." : "Đã thêm dịch vụ mới.", "ok");
      d.close();
      ctx.refresh();
    } catch (ex) {
      errBox.innerHTML = `<div class="banner danger">${esc(ex.message)}</div>`;
      btn.disabled = false;
    }
  };
}

function openHolidayDrawer(ctx) {
  const d = drawer({
    title: "Thêm ngày nghỉ lễ phòng khám",
    body: `
      <form data-hol-form>
        <label class="field"><span class="lbl">Ngày nghỉ lễ <span class="req">*</span></span>
          <input type="date" name="holidayDate"></label>
        <label class="field"><span class="lbl">Tên ngày lễ <span class="req">*</span></span>
          <input type="text" name="name" placeholder="Ví dụ: Quốc khánh 2/9"></label>
        <div data-err></div>
      </form>`,
    footer: `<button type="button" class="btn" data-cancel>Hủy</button><div class="spacer"></div>
      <button type="button" class="btn primary" data-save>Thêm ngày lễ</button>`,
  });
  d.root.querySelector("[data-cancel]").onclick = () => d.close();
  const form = d.root.querySelector("[data-hol-form]");
  const btn = d.root.querySelector("[data-save]");
  const errBox = d.root.querySelector("[data-err]");
  btn.onclick = async () => {
    clearFieldErrors(form);
    errBox.innerHTML = "";
    const fd = new FormData(form);
    const holidayDate = String(fd.get("holidayDate") || "").trim();
    const name = String(fd.get("name") || "").trim();
    let ok = true;
    if (!holidayDate) { setFieldError(form.querySelector('[name="holidayDate"]'), "Chọn ngày nghỉ lễ."); ok = false; }
    if (name.length < 2) { setFieldError(form.querySelector('[name="name"]'), "Nhập tên ngày lễ."); ok = false; }
    if (!ok) return;
    btn.disabled = true;
    try {
      await api.createHoliday({ holidayDate, name });
      toast("Đã thêm ngày nghỉ lễ.", "ok");
      d.close();
      ctx.refresh();
    } catch (ex) {
      errBox.innerHTML = `<div class="banner danger">${esc(ex.message)}</div>`;
      btn.disabled = false;
    }
  };
}

function openChairDrawer(chair, ctx) {
  const isEdit = !!chair;
  const d = drawer({
    title: isEdit ? `Cập nhật ghế nha: ${esc(chair.chairName)}` : "Thêm ghế nha mới",
    body: `
      <form data-chair-form>
        <label class="field"><span class="lbl">Tên ghế nha <span class="req">*</span></span>
          <input type="text" name="chairName" value="${esc(chair?.chairName || "")}" placeholder="Ví dụ: Ghế 04"></label>
        <label class="field"><span class="lbl">Trạng thái <span class="req">*</span></span>
          <select name="status">
            <option value="ACTIVE" ${(chair?.status || "ACTIVE") === "ACTIVE" ? "selected" : ""}>Đang hoạt động (ACTIVE)</option>
            <option value="MAINTENANCE" ${chair?.status === "MAINTENANCE" ? "selected" : ""}>Đang bảo trì (MAINTENANCE)</option>
          </select>
        </label>
        <div data-err></div>
      </form>`,
    footer: `<button type="button" class="btn" data-cancel>Hủy</button><div class="spacer"></div>
      <button type="button" class="btn primary" data-save>Lưu ghế nha</button>`,
  });
  d.root.querySelector("[data-cancel]").onclick = () => d.close();
  const form = d.root.querySelector("[data-chair-form]");
  const btn = d.root.querySelector("[data-save]");
  const errBox = d.root.querySelector("[data-err]");
  btn.onclick = async () => {
    clearFieldErrors(form);
    errBox.innerHTML = "";
    const fd = new FormData(form);
    const chairName = String(fd.get("chairName") || "").trim();
    const status = String(fd.get("status") || "ACTIVE");
    if (chairName.length < 2) { setFieldError(form.querySelector('[name="chairName"]'), "Nhập tên ghế nha."); return; }
    btn.disabled = true;
    try {
      if (isEdit) await api.updateChair(chair.chairId, { chairName, status });
      else await api.createChair({ chairName, status });
      toast(isEdit ? "Đã cập nhật ghế nha." : "Đã thêm ghế nha mới.", "ok");
      d.close();
      ctx.refresh();
    } catch (ex) {
      errBox.innerHTML = `<div class="banner danger">${esc(ex.message)}</div>`;
      btn.disabled = false;
    }
  };
}

