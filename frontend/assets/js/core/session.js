/** Phiên làm việc: khách (phone + JWT), nhân sự (JWT + role + permissions), draft đặt lịch, sidebar & bộ lọc bảng theo phiên. */
const SKEY = "qldapm_session_72";

function load() {
  try {
    const raw = sessionStorage.getItem(SKEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        customer: null,
        staff: null,
        draft: null,
        sidebarCollapsed: false,
        filters: {},
        ...parsed,
      };
    }
  } catch { /* ignore */ }
  return { customer: null, staff: null, draft: null, sidebarCollapsed: false, filters: {} };
}

const state = load();

function save() {
  try { sessionStorage.setItem(SKEY, JSON.stringify(state)); } catch { /* ignore */ }
}

export const session = state;

export function getToken() {
  return state.staff?.token || state.customer?.token || null;
}

export function setStaffLogin(data) {
  const staff = data.staff || {};
  state.staff = {
    token: data.token,
    ...staff,
    permissions: Array.isArray(staff.permissions) ? staff.permissions : (Array.isArray(data.permissions) ? data.permissions : []),
  };
  state.customer = null;
  save();
}

export function updateStaffSession(patch) {
  if (!state.staff) return;
  state.staff = { ...state.staff, ...patch };
  save();
}

export function setStaffLogout() {
  state.staff = null;
  save();
}

export function setCustomerPhone(phone) {
  state.customer = { ...(state.customer || {}), phone };
  save();
}

export function setCustomerAuth(data) {
  state.customer = { ...(state.customer || {}), token: data.token, ...data.customer };
  save();
}

export function customerLogout() {
  state.customer = null;
  save();
}

export function hasStaffRole(...roles) {
  return !!state.staff && (!roles.length || roles.includes(state.staff.role));
}

export function hasStaffPermission(perm) {
  if (!state.staff) return false;
  if (state.staff.role === "MANAGER") return true;
  return Array.isArray(state.staff.permissions) && state.staff.permissions.includes(perm);
}

export function setDraft(patch) {
  state.draft = { ...(state.draft || {}), ...patch };
  save();
}

export function getDraft() {
  return state.draft || {};
}

export function clearDraft() {
  state.draft = null;
  save();
}

export function isSidebarCollapsed() {
  return !!state.sidebarCollapsed;
}

export function setSidebarCollapsed(collapsed) {
  state.sidebarCollapsed = !!collapsed;
  save();
}

/** Ghi nhớ bộ lọc bảng theo màn hình trong phiên (giữ nguyên khi mở/đóng Drawer hoặc quay lại — 5.2 §4.3) */
export function saveScreenFilters(screenId, filters) {
  state.filters = state.filters || {};
  state.filters[screenId] = { ...(filters || {}) };
  save();
}

export function getScreenFilters(screenId, fallback = {}) {
  return { ...fallback, ...(state.filters?.[screenId] || {}) };
}
