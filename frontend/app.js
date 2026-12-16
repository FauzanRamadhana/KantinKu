const API = (window.APP_CONFIG && window.APP_CONFIG.API_BASE_URL) || "http://127.0.0.1:5000";
const API_TIMEOUT_MS = 8000;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const CATEGORY_REGEX = /^[A-Za-z0-9\s&/-]{2,40}$/;
const ALLOWED_ROLES = ["student", "vendor", "admin"];
const ALLOWED_ORDER_TRANSITIONS = {
  pending: ["ready"],
  ready: ["completed"],
  completed: [],
};
const MIN_PICKUP_MINUTES = 7 * 60;   // 07:00
const MAX_PICKUP_MINUTES = 21 * 60;  // 21:00

const INITIAL_DEMO_USERS = [
  { id: 1, name: "Budi Santoso", email: "budi@student.telkomuniversity.ac.id", password: "123", role: "student" },
  { id: 2, name: "Warung Bu Siti", email: "siti@kantin.ac.id", password: "123", role: "vendor" },
  { id: 3, name: "Admin KantinKu", email: "admin@kantinku.ac.id", password: "123", role: "admin" },
];

let state = {
  user: null,
  mode: "login",
  editingMenuId: null,
  editingUserId: null,
  users: INITIAL_DEMO_USERS.map(({ password, ...rest }) => rest),
  offlinePasswords: {
    "budi@student.telkomuniversity.ac.id": "123",
    "siti@kantin.ac.id": "123",
    "admin@kantinku.ac.id": "123",
  },
  menus: [
    { id: 1, vendor_id: 2, name: "Nasi Goreng Spesial", price: 15000, category: "Makanan", is_available: true },
    { id: 2, vendor_id: 2, name: "Ayam Geprek", price: 14000, category: "Makanan", is_available: true },
    { id: 3, vendor_id: 2, name: "Es Teh Manis", price: 5000, category: "Minuman", is_available: true },
  ],
  orders: [
    {
      id: 101,
      user_id: 1,
      menu_id: 1,
      user_name: "Budi Santoso",
      menu_name: "Nasi Goreng Spesial",
      qty: 1,
      total_price: 15000,
      pickup_time: "12:00",
      status: "pending",
    },
  ],
  offlineFallback: false,
  busyActions: new Set(),
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function nextId(items) {
  return items.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
}

function countAdmins() {
  return state.users.filter((u) => u.role === "admin").length;
}

function showBanner(msg, type = "info") {
  const b = document.getElementById("status-banner");
  const textEl = document.getElementById("status-banner-text");
  textEl.textContent = msg;
  b.classList.remove("hidden", "info", "error", "success");
  b.classList.add(type);
}

function hideBanner() {
  document.getElementById("status-banner").classList.add("hidden");
}

function setFieldError(inputId, errorId, message) {
  const inputEl = document.getElementById(inputId);
  const errorEl = document.getElementById(errorId);
  if (inputEl) {
    const target = inputEl.closest(".qty-stepper") || inputEl;
    target.classList.toggle("input-error", Boolean(message));
  }
  if (errorEl) {
    errorEl.textContent = message || "";
  }
}

function clearAuthErrors() {
  setFieldError("auth-name", "err-auth-name", "");
  setFieldError("auth-email", "err-auth-email", "");
  setFieldError("auth-password", "err-auth-password", "");
}

function clearMenuFormErrors() {
  setFieldError("menu-name", "err-menu-name", "");
  setFieldError("menu-price", "err-menu-price", "");
  setFieldError("menu-cat", "err-menu-cat", "");
}

function clearUserFormErrors() {
  setFieldError("user-name", "err-user-name", "");
  setFieldError("user-email", "err-user-email", "");
  setFieldError("user-password", "err-user-password", "");
}

function blockNonIntegerKeys(e) {
  if (["e", "E", "+", "-", ".", ","].includes(e.key)) {
    e.preventDefault();
  }
}

function sanitizeDigits(inputEl, maxVal) {
  const digits = inputEl.value.replace(/[^\d]/g, "");
  if (digits === "") {
    inputEl.value = "";
    return;
  }
  const num = parseInt(digits, 10);
  inputEl.value = maxVal && num > maxVal ? String(maxVal) : String(num);
}

function validatePickupTime(rawTime) {
  const cleaned = String(rawTime || "").trim();
  const match = cleaned.match(TIME_REGEX);
  if (!match) {
    return { valid: false, error: "Jam ambil wajib format HH:MM (contoh: 12:00)." };
  }
  const hour = parseInt(match[1], 10);
  const minute = parseInt(match[2], 10);
  const totalMinutes = hour * 60 + minute;
  if (totalMinutes < MIN_PICKUP_MINUTES || totalMinutes > MAX_PICKUP_MINUTES) {
    return { valid: false, error: "Jam ambil harus antara 07:00 sampai 21:00." };
  }
  return { valid: true, value: cleaned };
}

async function runLocked(lockKey, buttonEl, fn) {
  if (state.busyActions.has(lockKey)) return;
  state.busyActions.add(lockKey);
  const prevDisabled = buttonEl ? buttonEl.disabled : false;
  if (buttonEl) buttonEl.disabled = true;
  try {
    await fn();
  } finally {
    state.busyActions.delete(lockKey);
    if (buttonEl) buttonEl.disabled = prevDisabled;
  }
}

function setAuthMode(mode) {
  state.mode = mode;
  const isRegister = mode === "register";
  document.getElementById("tab-login").classList.toggle("active", !isRegister);
  document.getElementById("tab-register").classList.toggle("active", isRegister);
  document.getElementById("register-fields").classList.toggle("hidden", !isRegister);
  document.getElementById("auth-heading").textContent = isRegister ? "Create Account" : "Sign In";
  document.getElementById("auth-submit").textContent = isRegister ? "Register" : "Login";
  document.getElementById("auth-switch-label").textContent = isRegister ? "Sudah punya akun?" : "Belum punya akun?";
  document.getElementById("auth-switch-link").textContent = isRegister ? "Klik Login" : "Klik Register";
  document.getElementById("nav-auth-switch").textContent = isRegister ? "Login" : "Register";
  document.getElementById("guest-btn-auth").textContent = isRegister ? "Register" : "Sign In";
  clearAuthErrors();
  hideBanner();
}

function applyRoleUI() {
  const isLoggedIn = Boolean(state.user);
  document.getElementById("nav-guest").classList.toggle("hidden", isLoggedIn);
  document.getElementById("nav-links").classList.toggle("hidden", !isLoggedIn);

  if (!isLoggedIn) return;

  const role = state.user.role;
  const isStudent = role === "student";
  const isVendor = role === "vendor";
  const isAdmin = role === "admin";

  const btnMenus = document.getElementById("btn-menus");
  const btnOrders = document.getElementById("btn-orders");
  const btnDashboard = document.getElementById("btn-dashboard");

  // Navbar per role (tanpa Profil Tim setelah login)
  btnMenus.classList.toggle("hidden", !isStudent);
  btnOrders.classList.toggle("hidden", isAdmin);
  btnDashboard.classList.toggle("hidden", isStudent);

  btnOrders.textContent = isVendor ? "Transaksi" : "My Orders";
  btnDashboard.textContent = isAdmin ? "Manage Users" : "Dashboard";

  // Section Dashboard per role
  document.getElementById("incoming-orders-section").classList.toggle("hidden", !isVendor);
  document.getElementById("manage-menus-section").classList.toggle("hidden", !isVendor);
  document.getElementById("admin-users-section").classList.toggle("hidden", !isAdmin);

  const dashHeading = document.getElementById("dashboard-heading");
  const dashSubtitle = document.getElementById("dashboard-subtitle");
  if (isAdmin) {
    dashHeading.textContent = "Admin Dashboard";
    dashSubtitle.textContent = "Kelola akun pengguna (Student, Vendor, Admin)";
  } else {
    dashHeading.textContent = "Vendor Dashboard";
    dashSubtitle.textContent = "Kelola pesanan masuk dan katalog menu kantin";
  }

  const chip = document.getElementById("nav-user-chip");
  chip.innerHTML = `${escapeHtml(state.user.name)} <span class="role-pill role-${escapeHtml(role)}">${escapeHtml(role)}</span>`;
}

function showView(name) {
  if (!state.user) {
    if (name !== "auth" && name !== "profile") name = "auth";
  } else {
    const role = state.user.role;
    if (role === "student" && (name === "dashboard" || name === "profile")) name = "menus";
    if (role === "vendor" && (name === "menus" || name === "profile")) name = "dashboard";
    if (role === "admin" && name !== "dashboard") name = "dashboard";
  }

  ["auth", "menus", "orders", "dashboard", "profile"].forEach((v) => {
    document.getElementById(`view-${v}`).classList.toggle("hidden", v !== name);
  });

  document.querySelectorAll(".nav-btn[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === name);
  });
  document.querySelectorAll(".nav-btn[data-guest-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.guestView === name);
  });
}

async function apiFetch(path, options = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  let res;
  try {
    res = await fetch(`${API}${path}`, {
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      ...options,
    });
  } catch (networkErr) {
    const err = new Error(
      networkErr && networkErr.name === "AbortError"
        ? "Koneksi ke server melebihi batas waktu (timeout)."
        : "Tidak dapat terhubung ke server backend."
    );
    err.isHttpError = false;
    err.isTimeout = Boolean(networkErr && networkErr.name === "AbortError");
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok) {
    const err = new Error((payload && payload.error) || `Permintaan gagal (HTTP ${res.status}).`);
    err.isHttpError = true;
    err.status = res.status;
    throw err;
  }
  return payload;
}

async function loadData() {
  try {
    const [menusData, ordersData] = await Promise.all([
      apiFetch("/api/menus"),
      apiFetch("/api/orders"),
    ]);
    state.menus = menusData;
    state.orders = ordersData;
    if (state.user && state.user.role === "admin") {
      state.users = await apiFetch("/api/users");
    }
    state.offlineFallback = false;
  } catch (err) {
    if (!err.isHttpError) {
      state.offlineFallback = true;
      showBanner("Backend tidak terhubung — menampilkan data contoh (mode offline).", "info");
    } else {
      showBanner(`Gagal memuat data: ${err.message}`, "error");
    }
  }
  renderAll();
}

function renderAll() {
  renderMenus();
  renderOrders();
  renderIncomingOrders();
  renderAdminMenus();
  renderAdminUsers();
}

function updateMenuTotal(menuId) {
  const menu = state.menus.find((x) => x.id === menuId);
  const input = document.getElementById(`qty-${menuId}`);
  const totalEl = document.getElementById(`total-${menuId}`);
  if (!menu || !input || !totalEl) return;
  const raw = input.value.trim();
  const qty = /^\d+$/.test(raw) ? parseInt(raw, 10) : 0;
  totalEl.textContent = qty > 0 ? `Rp ${(menu.price * qty).toLocaleString("id-ID")}` : "Rp 0";
}

window.adjustQty = (menuId, delta) => {
  const input = document.getElementById(`qty-${menuId}`);
  if (!input || input.disabled) return;
  const current = parseInt(input.value || "1", 10);
  const base = Number.isNaN(current) || current < 1 ? 1 : current;
  const next = Math.min(99, Math.max(1, base + delta));
  input.value = next;
  updateMenuTotal(menuId);
  setFieldError(`qty-${menuId}`, `err-menu-${menuId}`, "");
};

window.onQtyKeyDown = (e) => blockNonIntegerKeys(e);

window.onQtyInput = (menuId) => {
  const input = document.getElementById(`qty-${menuId}`);
  if (!input) return;
  sanitizeDigits(input, 99);
  updateMenuTotal(menuId);
  setFieldError(`qty-${menuId}`, `err-menu-${menuId}`, "");
};

window.onTimeInput = (menuId) => {
  setFieldError(`time-${menuId}`, `err-menu-${menuId}`, "");
};

function renderMenus() {
  const grid = document.getElementById("menu-grid");
  if (!state.menus.length) {
    grid.innerHTML = `<div class="card asym-card"><p class="empty-row">Belum ada menu tersedia saat ini.</p></div>`;
    return;
  }

  grid.innerHTML = state.menus
    .map((m) => {
      const disabledAttr = m.is_available ? "" : "disabled";
      return `
      <div class="menu-card ${m.is_available ? "" : "is-unavailable"}">
        <div class="menu-card-body">
          <div class="menu-card-top">
            <span class="badge ${m.is_available ? "" : "unavailable"}">${m.is_available ? "Tersedia" : "Habis"}</span>
          </div>
          <h3>${escapeHtml(m.name)}</h3>
          <div class="menu-price">Rp ${Number(m.price).toLocaleString("id-ID")}</div>
          <hr class="menu-divider" />
          <div class="order-fields">
            <div class="field-group">
              <label for="qty-${m.id}">Jumlah</label>
              <div class="qty-stepper">
                <button type="button" class="qty-btn" aria-label="Kurangi jumlah" onclick="adjustQty(${m.id}, -1)" ${disabledAttr}>−</button>
                <input
                  type="number"
                  min="1"
                  max="99"
                  step="1"
                  inputmode="numeric"
                  value="1"
                  id="qty-${m.id}"
                  onkeydown="onQtyKeyDown(event)"
                  oninput="onQtyInput(${m.id})"
                  ${disabledAttr}
                />
                <button type="button" class="qty-btn" aria-label="Tambah jumlah" onclick="adjustQty(${m.id}, 1)" ${disabledAttr}>+</button>
              </div>
            </div>
            <div class="field-group">
              <label for="time-${m.id}">Jam Ambil</label>
              <input
                type="time"
                class="time-input"
                min="07:00"
                max="21:00"
                value="12:00"
                id="time-${m.id}"
                oninput="onTimeInput(${m.id})"
                required
                ${disabledAttr}
              />
            </div>
          </div>
          <div class="menu-total-row">
            <span>Total</span>
            <span class="menu-total-val" id="total-${m.id}">Rp ${Number(m.price).toLocaleString("id-ID")}</span>
          </div>
          <span class="field-error card-error" id="err-menu-${m.id}"></span>
        </div>
        <div class="menu-card-footer">
          <button id="order-btn-${m.id}" class="btn primary full" onclick="placeOrder(${m.id})" ${disabledAttr}>
            ${m.is_available ? "Pesan Sekarang" : "Stok Habis"}
          </button>
        </div>
      </div>`;
    })
    .join("");
}

function renderOrders() {
  const body = document.getElementById("orders-body");
  const isStudent = state.user && state.user.role === "student";
  const heading = document.getElementById("orders-heading");
  const subtitle = document.getElementById("orders-subtitle");

  if (heading) heading.textContent = isStudent ? "My Orders (Student)" : "Riwayat Transaksi";
  if (subtitle) {
    subtitle.textContent = isStudent
      ? "Menampilkan pesanan milik Anda — pesanan pending dapat dibatalkan kapan saja"
      : "Menampilkan seluruh riwayat transaksi pesanan kantin termasuk pesanan yang sudah selesai";
  }

  const visibleOrders = isStudent
    ? state.orders.filter((o) => Number(o.user_id) === Number(state.user.id))
    : state.orders;

  if (!visibleOrders.length) {
    body.innerHTML = `<tr><td colspan="8" class="empty-row">Belum ada pesanan.</td></tr>`;
    return;
  }

  const isStaff = state.user && state.user.role !== "student";
  body.innerHTML = visibleOrders
    .map(
      (o) => `
      <tr>
        <td><span class="order-id">#${escapeHtml(o.id)}</span></td>
        <td>${escapeHtml(o.user_name || "Student")}</td>
        <td><b>${escapeHtml(o.menu_name || "Menu")}</b></td>
        <td>${escapeHtml(o.qty)}</td>
        <td class="order-total">Rp ${(Number(o.total_price) || 0).toLocaleString("id-ID")}</td>
        <td>${escapeHtml(o.pickup_time)}</td>
        <td><span class="status-pill status-${escapeHtml(o.status)}">${escapeHtml(o.status)}</span></td>
        <td>
          <div class="action-cell">
            ${o.status === "pending" ? `<button class="btn danger" onclick="cancelOrder(${o.id})">Batalkan</button>` : ""}
            ${isStaff && o.status === "pending" ? `<button class="btn dark" onclick="updateOrderStatus(${o.id}, 'ready')">Mark Ready</button>` : ""}
            ${isStaff && o.status === "ready" ? `<button class="btn info" onclick="updateOrderStatus(${o.id}, 'completed')">Selesai</button>` : ""}
            ${o.status === "completed" || (!isStaff && o.status !== "pending") ? "—" : ""}
          </div>
        </td>
      </tr>`
    )
    .join("");
}

function renderIncomingOrders() {
  const container = document.getElementById("incoming-orders-list");
  const countEl = document.getElementById("incoming-count");
  if (!container) return;

  const statusOrder = { pending: 0, ready: 1 };
  const activeOrders = state.orders
    .filter((o) => o.status !== "completed")
    .sort((a, b) => {
      const diff = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
      return diff !== 0 ? diff : Number(b.id) - Number(a.id);
    });

  if (countEl) countEl.textContent = `${activeOrders.length} pesanan aktif`;

  if (!activeOrders.length) {
    container.innerHTML = `<div class="incoming-empty">Tidak ada pesanan aktif saat ini. Pesanan selesai dapat dilihat di menu Transaksi.</div>`;
    return;
  }

  container.innerHTML = activeOrders
    .map(
      (o) => `
      <div class="incoming-item">
        <div class="incoming-main">
          <div class="incoming-title">
            <span class="order-id">#${escapeHtml(o.id)}</span>
            <span>${escapeHtml(o.menu_name || "Menu")} (x${escapeHtml(o.qty)}) — ${escapeHtml(o.user_name || "Student")}</span>
          </div>
          <div class="incoming-meta">
            <span>Pickup: <b>${escapeHtml(o.pickup_time)}</b></span>
            <span>·</span>
            <span class="order-total">Rp ${(Number(o.total_price) || 0).toLocaleString("id-ID")}</span>
            <span>·</span>
            <span class="status-pill status-${escapeHtml(o.status)}">${escapeHtml(o.status)}</span>
          </div>
        </div>
        <div class="item-actions">
          ${o.status === "pending" ? `<button class="btn dark" onclick="updateOrderStatus(${o.id}, 'ready')">Mark Ready</button>` : ""}
          ${o.status === "ready" ? `<button class="btn info" onclick="updateOrderStatus(${o.id}, 'completed')">Selesai</button>` : ""}
          ${o.status === "pending" ? `<button class="btn danger" onclick="cancelOrder(${o.id})">Batalkan</button>` : ""}
        </div>
      </div>`
    )
    .join("");
}

function renderAdminMenus() {
  const list = document.getElementById("admin-menu-list");
  if (!state.menus.length) {
    list.innerHTML = `<li><span class="admin-menu-cat">Belum ada menu yang terdaftar.</span></li>`;
    return;
  }
  list.innerHTML = state.menus
    .map(
      (m) => `
      <li>
        <div class="admin-menu-info">
          <span class="list-dot" aria-hidden="true"></span>
          <span class="list-divider" aria-hidden="true"></span>
          <span class="admin-menu-text">
            <b>${escapeHtml(m.name)}</b> — <span class="admin-menu-price">Rp ${Number(m.price).toLocaleString("id-ID")}</span>
            <span class="admin-menu-cat">(${escapeHtml(m.category)})</span>
            <span class="badge ${m.is_available ? "" : "unavailable"}">${m.is_available ? "Tersedia" : "Habis"}</span>
          </span>
        </div>
        <div class="item-actions">
          <button type="button" class="btn info" onclick="startEditMenu(${m.id})">Edit</button>
          <button type="button" class="btn danger" onclick="deleteMenu(${m.id})">Hapus</button>
        </div>
      </li>`
    )
    .join("");
}

function renderAdminUsers() {
  const list = document.getElementById("admin-user-list");
  const countEl = document.getElementById("users-count");
  if (!list) return;

  if (countEl) countEl.textContent = `${state.users.length} user`;

  if (!state.users.length) {
    list.innerHTML = `<li><span class="admin-menu-cat">Belum ada user terdaftar.</span></li>`;
    return;
  }

  list.innerHTML = state.users
    .map((u) => {
      const isSelf = state.user && Number(u.id) === Number(state.user.id);
      return `
      <li>
        <div class="admin-menu-info">
          <span class="list-dot" aria-hidden="true"></span>
          <span class="list-divider" aria-hidden="true"></span>
          <span class="admin-menu-text">
            <b>${escapeHtml(u.name)}</b>
            <span class="role-pill role-${escapeHtml(u.role)}">${escapeHtml(u.role)}</span>
            <span class="admin-menu-cat">· ${escapeHtml(u.email)}</span>
          </span>
        </div>
        <div class="item-actions">
          <button type="button" class="btn info" onclick="startEditUser(${u.id})">Edit</button>
          <button type="button" class="btn danger" onclick="deleteUser(${u.id})" ${isSelf ? "disabled title='Tidak bisa menghapus akun sendiri'" : ""}>Delete</button>
        </div>
      </li>`;
    })
    .join("");
}

function resetMenuForm() {
  state.editingMenuId = null;
  document.getElementById("menu-form").reset();
  document.getElementById("menu-cat").value = "Makanan";
  document.getElementById("menu-available").value = "true";
  document.getElementById("menu-form-title").textContent = "2. Manage Menus (CRUD) — Tambah Menu Baru";
  document.getElementById("menu-submit-btn").textContent = "Simpan Menu";
  document.getElementById("btn-cancel-menu-edit").classList.add("hidden");
  clearMenuFormErrors();
}

function resetUserForm() {
  state.editingUserId = null;
  document.getElementById("user-form").reset();
  const roleSelect = document.getElementById("user-role");
  roleSelect.value = "student";
  roleSelect.disabled = false;
  document.getElementById("user-form-title").textContent = "Tambah User Baru";
  document.getElementById("user-submit-btn").textContent = "Add User";
  document.getElementById("user-password-label").textContent = "Password";
  document.getElementById("user-password").placeholder = "Min. 3 karakter";
  document.getElementById("btn-cancel-user-edit").classList.add("hidden");
  clearUserFormErrors();
}

window.startEditMenu = (id) => {
  const menu = state.menus.find((m) => m.id === id);
  if (!menu) return;
  state.editingMenuId = id;
  document.getElementById("menu-name").value = menu.name;
  document.getElementById("menu-price").value = menu.price;
  document.getElementById("menu-cat").value = menu.category;
  document.getElementById("menu-available").value = String(Boolean(menu.is_available));
  document.getElementById("menu-form-title").textContent = `2. Manage Menus (CRUD) — Edit "${menu.name}"`;
  document.getElementById("menu-submit-btn").textContent = "Update Menu";
  document.getElementById("btn-cancel-menu-edit").classList.remove("hidden");
  clearMenuFormErrors();
  document.getElementById("menu-form").scrollIntoView({ behavior: "smooth", block: "center" });
};

window.startEditUser = (id) => {
  const user = state.users.find((u) => u.id === id);
  if (!user) return;
  state.editingUserId = id;
  const isSelf = state.user && Number(user.id) === Number(state.user.id);
  document.getElementById("user-name").value = user.name;
  document.getElementById("user-email").value = user.email;
  document.getElementById("user-password").value = "";
  const roleSelect = document.getElementById("user-role");
  roleSelect.value = user.role;
  roleSelect.disabled = isSelf;
  document.getElementById("user-form-title").textContent = `Edit User — ${user.name}`;
  document.getElementById("user-submit-btn").textContent = "Update User";
  document.getElementById("user-password-label").textContent = "Password (opsional)";
  document.getElementById("user-password").placeholder = "Kosongkan jika tidak diubah";
  document.getElementById("btn-cancel-user-edit").classList.remove("hidden");
  clearUserFormErrors();
  document.getElementById("user-form").scrollIntoView({ behavior: "smooth", block: "center" });
};

window.placeOrder = async (menuId) => {
  const orderBtn = document.getElementById(`order-btn-${menuId}`);
  await runLocked(`order-${menuId}`, orderBtn, async () => {
    if (!state.user) {
      showBanner("Silakan login terlebih dahulu sebelum memesan.", "error");
      showView("auth");
      return;
    }

    const menu = state.menus.find((x) => x.id === menuId);
    if (!menu || !menu.is_available) {
      showBanner("Menu ini sedang tidak tersedia.", "error");
      return;
    }

    const qtyEl = document.getElementById(`qty-${menuId}`);
    const timeEl = document.getElementById(`time-${menuId}`);
    const rawQty = (qtyEl ? qtyEl.value : "").trim();
    const rawTime = (timeEl ? timeEl.value : "").trim();

    setFieldError(`qty-${menuId}`, `err-menu-${menuId}`, "");
    setFieldError(`time-${menuId}`, `err-menu-${menuId}`, "");

    if (!/^\d+$/.test(rawQty)) {
      setFieldError(`qty-${menuId}`, `err-menu-${menuId}`, "Jumlah harus berupa angka bulat (minimal 1).");
      return;
    }
    const qty = parseInt(rawQty, 10);
    if (qty < 1 || qty > 99) {
      setFieldError(`qty-${menuId}`, `err-menu-${menuId}`, "Jumlah pesanan harus antara 1 sampai 99.");
      return;
    }

    const timeCheck = validatePickupTime(rawTime);
    if (!timeCheck.valid) {
      setFieldError(`time-${menuId}`, `err-menu-${menuId}`, timeCheck.error);
      return;
    }

    if (state.offlineFallback) {
      state.orders.push({
        id: nextId(state.orders),
        user_id: state.user.id,
        menu_id: menuId,
        user_name: state.user.name,
        menu_name: menu.name,
        qty,
        total_price: menu.price * qty,
        pickup_time: timeCheck.value,
        status: "pending",
      });
      renderAll();
      showBanner(`Pesanan ${menu.name} (${qty}x) berhasil dibuat (mode offline).`, "success");
      showView("orders");
      return;
    }

    try {
      await apiFetch("/api/orders", {
        method: "POST",
        body: JSON.stringify({ user_id: state.user.id, menu_id: menuId, qty, pickup_time: timeCheck.value }),
      });
      await loadData();
      showBanner(`Pesanan ${menu.name} (${qty}x) berhasil dibuat.`, "success");
      showView("orders");
    } catch (err) {
      setFieldError(`qty-${menuId}`, `err-menu-${menuId}`, err.message);
      showBanner(`Gagal membuat pesanan: ${err.message}`, "error");
    }
  });
};

window.cancelOrder = async (id) => {
  await runLocked(`cancel-${id}`, null, async () => {
    try {
      if (!state.offlineFallback) {
        await apiFetch(`/api/orders/${id}`, { method: "DELETE" });
        await loadData();
      } else {
        const target = state.orders.find((o) => o.id === id);
        if (!target) {
          showBanner("Order tidak ditemukan.", "error");
          return;
        }
        if (target.status !== "pending") {
          showBanner("Hanya pesanan berstatus pending yang dapat dibatalkan.", "error");
          return;
        }
        state.orders = state.orders.filter((o) => o.id !== id);
        renderAll();
      }
      showBanner(`Pesanan #${id} berhasil dibatalkan.`, "success");
    } catch (err) {
      showBanner(`Gagal membatalkan pesanan: ${err.message}`, "error");
    }
  });
};

window.updateOrderStatus = async (id, nextStatus) => {
  await runLocked(`status-${id}`, null, async () => {
    try {
      if (!state.offlineFallback) {
        await apiFetch(`/api/orders/${id}`, {
          method: "PUT",
          body: JSON.stringify({ status: nextStatus }),
        });
        await loadData();
      } else {
        const target = state.orders.find((o) => o.id === id);
        if (!target) {
          showBanner("Order tidak ditemukan.", "error");
          return;
        }
        const allowed = ALLOWED_ORDER_TRANSITIONS[target.status] || [];
        if (target.status !== nextStatus && !allowed.includes(nextStatus)) {
          showBanner(`Transisi status tidak valid dari '${target.status}' ke '${nextStatus}'.`, "error");
          return;
        }
        target.status = nextStatus;
        renderAll();
      }
      showBanner(
        nextStatus === "completed"
          ? `Pesanan #${id} selesai dan dipindahkan ke Riwayat Transaksi.`
          : `Status pesanan #${id} diperbarui menjadi ${nextStatus}.`,
        "success"
      );
    } catch (err) {
      showBanner(`Gagal memperbarui status: ${err.message}`, "error");
    }
  });
};

window.markReady = (id) => window.updateOrderStatus(id, "ready");

window.deleteMenu = async (id) => {
  await runLocked(`del-menu-${id}`, null, async () => {
    try {
      if (!state.offlineFallback) {
        await apiFetch(`/api/menus/${id}`, { method: "DELETE" });
        await loadData();
      } else {
        state.menus = state.menus.filter((m) => m.id !== id);
        renderAll();
      }
      if (state.editingMenuId === id) resetMenuForm();
      showBanner("Menu berhasil dihapus.", "success");
    } catch (err) {
      showBanner(`Gagal menghapus menu: ${err.message}`, "error");
    }
  });
};

window.deleteUser = async (id) => {
  if (state.user && Number(id) === Number(state.user.id)) {
    showBanner("Tidak dapat menghapus akun yang sedang digunakan.", "error");
    return;
  }
  await runLocked(`del-user-${id}`, null, async () => {
    try {
      if (!state.offlineFallback) {
        await apiFetch(`/api/users/${id}`, { method: "DELETE" });
        await loadData();
      } else {
        const target = state.users.find((u) => u.id === id);
        if (!target) {
          showBanner("User tidak ditemukan.", "error");
          return;
        }
        if (target.role === "admin" && countAdmins() <= 1) {
          showBanner("Tidak dapat menghapus satu-satunya akun admin.", "error");
          return;
        }
        delete state.offlinePasswords[target.email.toLowerCase()];
        state.users = state.users.filter((u) => u.id !== id);
        renderAll();
      }
      if (state.editingUserId === id) resetUserForm();
      showBanner("User berhasil dihapus.", "success");
    } catch (err) {
      showBanner(`Gagal menghapus user: ${err.message}`, "error");
    }
  });
};

// Event Listeners
document.getElementById("status-banner-close").onclick = hideBanner;
document.getElementById("tab-login").onclick = () => setAuthMode("login");
document.getElementById("tab-register").onclick = () => setAuthMode("register");

document.getElementById("auth-switch-link").onclick = () => {
  setAuthMode(state.mode === "login" ? "register" : "login");
};

document.getElementById("nav-auth-switch").onclick = () => {
  setAuthMode(state.mode === "login" ? "register" : "login");
  showView("auth");
};

document.querySelectorAll(".nav-btn[data-guest-view]").forEach((btn) => {
  btn.onclick = () => showView(btn.dataset.guestView);
});

document.getElementById("btn-cancel-menu-edit").onclick = resetMenuForm;
document.getElementById("btn-cancel-user-edit").onclick = resetUserForm;

document.getElementById("auth-form").onsubmit = async (e) => {
  e.preventDefault();
  const submitBtn = document.getElementById("auth-submit");
  await runLocked("auth-submit", submitBtn, async () => {
    clearAuthErrors();
    hideBanner();

    const name = document.getElementById("auth-name").value.trim();
    const role = document.getElementById("auth-role").value;
    const email = document.getElementById("auth-email").value.trim().toLowerCase();
    const password = document.getElementById("auth-password").value;

    let hasError = false;
    if (state.mode === "register" && (name.length < 2 || name.length > 80)) {
      setFieldError("auth-name", "err-auth-name", "Nama lengkap wajib diisi (2 - 80 karakter).");
      hasError = true;
    }
    if (!EMAIL_REGEX.test(email)) {
      setFieldError("auth-email", "err-auth-email", "Masukkan alamat email yang valid.");
      hasError = true;
    }
    if (!password.trim()) {
      setFieldError("auth-password", "err-auth-password", "Password wajib diisi.");
      hasError = true;
    } else if (state.mode === "register" && password.trim().length < 3) {
      setFieldError("auth-password", "err-auth-password", "Password minimal 3 karakter.");
      hasError = true;
    }

    if (hasError) return;

    try {
      if (state.mode === "register") {
        state.user = await apiFetch("/api/users", {
          method: "POST",
          body: JSON.stringify({ name, email, password, role }),
        });
      } else {
        const res = await apiFetch("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        state.user = res.user;
      }
    } catch (err) {
      if (err.isHttpError) {
        showBanner(err.message, "error");
        return;
      }
      // Mode offline saat backend tidak terjangkau
      if (state.mode === "register") {
        if (state.users.some((u) => u.email.toLowerCase() === email)) {
          showBanner("Email sudah terdaftar (mode offline).", "error");
          return;
        }
        const created = { id: nextId(state.users), name, email, role };
        state.users.push(created);
        state.offlinePasswords[email] = password;
        state.user = created;
      } else {
        const found = state.users.find((u) => u.email.toLowerCase() === email);
        if (!found || state.offlinePasswords[email] !== password) {
          showBanner("Backend offline & kredensial tidak cocok dengan akun demo.", "error");
          return;
        }
        state.user = { ...found };
      }
    }

    applyRoleUI();
    await loadData();
    if (!state.user) return;
    showView(state.user.role === "student" ? "menus" : "dashboard");
  });
};

const menuPriceInput = document.getElementById("menu-price");
menuPriceInput.addEventListener("keydown", blockNonIntegerKeys);
menuPriceInput.addEventListener("input", () => {
  sanitizeDigits(menuPriceInput, 10000000);
  setFieldError("menu-price", "err-menu-price", "");
});

document.getElementById("menu-name").addEventListener("input", () => setFieldError("menu-name", "err-menu-name", ""));
document.getElementById("menu-cat").addEventListener("input", () => setFieldError("menu-cat", "err-menu-cat", ""));
document.getElementById("auth-name").addEventListener("input", () => setFieldError("auth-name", "err-auth-name", ""));
document.getElementById("auth-email").addEventListener("input", () => setFieldError("auth-email", "err-auth-email", ""));
document.getElementById("auth-password").addEventListener("input", () => setFieldError("auth-password", "err-auth-password", ""));
document.getElementById("user-name").addEventListener("input", () => setFieldError("user-name", "err-user-name", ""));
document.getElementById("user-email").addEventListener("input", () => setFieldError("user-email", "err-user-email", ""));
document.getElementById("user-password").addEventListener("input", () => setFieldError("user-password", "err-user-password", ""));

document.getElementById("menu-form").onsubmit = async (e) => {
  e.preventDefault();
  const submitBtn = document.getElementById("menu-submit-btn");
  await runLocked("menu-submit", submitBtn, async () => {
    clearMenuFormErrors();

    const name = document.getElementById("menu-name").value.trim();
    const rawPrice = document.getElementById("menu-price").value.trim();
    const category = document.getElementById("menu-cat").value.trim();
    const is_available = document.getElementById("menu-available").value === "true";

    let hasError = false;
    if (name.length < 2 || name.length > 80) {
      setFieldError("menu-name", "err-menu-name", "Nama menu wajib 2 - 80 karakter.");
      hasError = true;
    }
    const price = /^\d+$/.test(rawPrice) ? parseInt(rawPrice, 10) : NaN;
    if (Number.isNaN(price) || price < 1 || price > 10000000) {
      setFieldError("menu-price", "err-menu-price", "Harga harus angka bulat > 0.");
      hasError = true;
    }
    if (!CATEGORY_REGEX.test(category)) {
      setFieldError("menu-cat", "err-menu-cat", "Kategori wajib 2 - 40 karakter valid.");
      hasError = true;
    }
    if (hasError) return;

    const isEditing = state.editingMenuId !== null;
    const vendor_id = state.user ? state.user.id : 2;
    try {
      if (!state.offlineFallback) {
        if (isEditing) {
          await apiFetch(`/api/menus/${state.editingMenuId}`, {
            method: "PUT",
            body: JSON.stringify({ name, price, category, is_available }),
          });
        } else {
          await apiFetch("/api/menus", {
            method: "POST",
            body: JSON.stringify({ vendor_id, name, price, category, is_available }),
          });
        }
        await loadData();
      } else {
        if (isEditing) {
          const target = state.menus.find((m) => m.id === state.editingMenuId);
          if (target) Object.assign(target, { name, price, category, is_available });
        } else {
          state.menus.push({ id: nextId(state.menus), vendor_id, name, price, category, is_available });
        }
        renderAll();
      }
      resetMenuForm();
      showBanner(isEditing ? `Menu "${name}" berhasil diperbarui.` : `Menu "${name}" berhasil ditambahkan.`, "success");
    } catch (err) {
      showBanner(`Gagal menyimpan menu: ${err.message}`, "error");
    }
  });
};

document.getElementById("user-form").onsubmit = async (e) => {
  e.preventDefault();
  const submitBtn = document.getElementById("user-submit-btn");
  await runLocked("user-submit", submitBtn, async () => {
    clearUserFormErrors();

    const name = document.getElementById("user-name").value.trim();
    const email = document.getElementById("user-email").value.trim().toLowerCase();
    const password = document.getElementById("user-password").value;
    const role = document.getElementById("user-role").value;
    const isEditing = state.editingUserId !== null;

    let hasError = false;
    if (name.length < 2 || name.length > 80) {
      setFieldError("user-name", "err-user-name", "Nama lengkap wajib 2 - 80 karakter.");
      hasError = true;
    }
    if (!EMAIL_REGEX.test(email)) {
      setFieldError("user-email", "err-user-email", "Format email tidak valid.");
      hasError = true;
    }
    if (!isEditing && password.trim().length < 3) {
      setFieldError("user-password", "err-user-password", "Password wajib minimal 3 karakter.");
      hasError = true;
    } else if (isEditing && password !== "" && password.trim().length < 3) {
      setFieldError("user-password", "err-user-password", "Password baru minimal 3 karakter.");
      hasError = true;
    }
    if (!ALLOWED_ROLES.includes(role)) {
      showBanner("Role tidak valid.", "error");
      hasError = true;
    }
    if (hasError) return;

    try {
      if (!state.offlineFallback) {
        if (isEditing) {
          const payload = { name, email, role };
          if (password !== "") payload.password = password;
          const updated = await apiFetch(`/api/users/${state.editingUserId}`, {
            method: "PUT",
            body: JSON.stringify(payload),
          });
          if (state.user && Number(updated.id) === Number(state.user.id)) {
            state.user = updated;
            applyRoleUI();
          }
        } else {
          await apiFetch("/api/users", {
            method: "POST",
            body: JSON.stringify({ name, email, password, role }),
          });
        }
        await loadData();
      } else {
        if (state.users.some((u) => u.email.toLowerCase() === email && u.id !== state.editingUserId)) {
          setFieldError("user-email", "err-user-email", "Email sudah terdaftar.");
          return;
        }
        if (isEditing) {
          const target = state.users.find((u) => u.id === state.editingUserId);
          if (target) {
            if (target.role === "admin" && role !== "admin" && countAdmins() <= 1) {
              showBanner("Tidak dapat mengubah role satu-satunya akun admin.", "error");
              return;
            }
            const oldEmail = target.email.toLowerCase();
            const savedPass = state.offlinePasswords[oldEmail] || "123";
            delete state.offlinePasswords[oldEmail];
            state.offlinePasswords[email] = password !== "" ? password : savedPass;
            Object.assign(target, { name, email, role });
            if (state.user && Number(state.user.id) === Number(target.id)) {
              state.user = { ...target };
              applyRoleUI();
            }
          }
        } else {
          state.users.push({ id: nextId(state.users), name, email, role });
          state.offlinePasswords[email] = password;
        }
        renderAll();
      }
      resetUserForm();
      showBanner(isEditing ? `User "${name}" berhasil diperbarui.` : `User "${name}" berhasil ditambahkan.`, "success");
    } catch (err) {
      showBanner(`Gagal menyimpan user: ${err.message}`, "error");
    }
  });
};

document.querySelectorAll(".nav-btn[data-view]").forEach((btn) => {
  btn.onclick = () => showView(btn.dataset.view);
});

document.getElementById("btn-logout").onclick = () => {
  state.user = null;
  resetMenuForm();
  resetUserForm();
  applyRoleUI();
  hideBanner();
  setAuthMode("login");
  showView("auth");
};
