const API = (window.APP_CONFIG && window.APP_CONFIG.API_BASE_URL) || "http://127.0.0.1:5000";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const CATEGORY_REGEX = /^[A-Za-z0-9\s&/-]{2,40}$/;
const MIN_PICKUP_MINUTES = 7 * 60;   // 07:00
const MAX_PICKUP_MINUTES = 21 * 60;  // 21:00

const DEMO_USERS = [
  { id: 1, name: "Budi Santoso", email: "budi@student.telkomuniversity.ac.id", password: "123", role: "student" },
  { id: 2, name: "Warung Bu Siti", email: "siti@kantin.ac.id", password: "123", role: "vendor" },
  { id: 3, name: "Admin KantinKu", email: "admin@kantinku.ac.id", password: "123", role: "admin" },
];

let state = {
  user: null,
  mode: "login",
  menus: [
    { id: 1, name: "Nasi Goreng Spesial", price: 15000, category: "Makanan", is_available: true },
    { id: 2, name: "Ayam Geprek", price: 14000, category: "Makanan", is_available: true },
    { id: 3, name: "Es Teh Manis", price: 5000, category: "Minuman", is_available: true },
  ],
  orders: [],
  offlineFallback: false,
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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

function showView(name) {
  ["auth", "menus", "orders", "dashboard"].forEach((v) => {
    document.getElementById(`view-${v}`).classList.toggle("hidden", v !== name);
  });
  document.querySelectorAll(".nav-btn[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === name);
  });
}

async function apiFetch(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok) {
    const err = new Error((payload && payload.error) || `HTTP ${res.status}`);
    err.isHttpError = true;
    err.status = res.status;
    throw err;
  }
  return payload;
}

async function loadData() {
  try {
    state.menus = await apiFetch("/api/menus");
    state.orders = await apiFetch("/api/orders");
    state.offlineFallback = false;
  } catch (err) {
    if (!err.isHttpError) {
      state.offlineFallback = true;
      showBanner("Backend tidak terhubung — menampilkan data contoh (mode offline).", "info");
    } else {
      showBanner(`Gagal memuat data: ${err.message}`, "error");
    }
  }
  renderMenus();
  renderOrders();
  renderAdminMenus();
}

window.adjustQty = (menuId, delta) => {
  const input = document.getElementById(`qty-${menuId}`);
  if (!input || input.disabled) return;
  const current = parseInt(input.value || "1", 10);
  const base = Number.isNaN(current) || current < 1 ? 1 : current;
  const next = Math.min(99, Math.max(1, base + delta));
  input.value = next;
  setFieldError(`qty-${menuId}`, `err-menu-${menuId}`, "");
};

window.onQtyKeyDown = (e) => blockNonIntegerKeys(e);

window.onQtyInput = (menuId) => {
  const input = document.getElementById(`qty-${menuId}`);
  if (!input) return;
  sanitizeDigits(input, 99);
  setFieldError(`qty-${menuId}`, `err-menu-${menuId}`, "");
};

window.onTimeInput = (menuId) => {
  setFieldError(`time-${menuId}`, `err-menu-${menuId}`, "");
};

function renderMenus() {
  const grid = document.getElementById("menu-grid");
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
          <span class="field-error card-error" id="err-menu-${m.id}"></span>
        </div>
        <div class="menu-card-footer">
          <button class="btn primary full" onclick="placeOrder(${m.id})" ${disabledAttr}>
            ${m.is_available ? "Pesan Sekarang" : "Stok Habis"}
          </button>
        </div>
      </div>`;
    })
    .join("");
}

function renderOrders() {
  const body = document.getElementById("orders-body");
  if (!state.orders.length) {
    body.innerHTML = `<tr><td colspan="8" class="empty-row">Belum ada pesanan.</td></tr>`;
    return;
  }
  body.innerHTML = state.orders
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
            ${o.status === "pending" ? `<button class="btn danger" onclick="cancelOrder(${o.id})">Batalkan</button>` : "—"}
            ${state.user && state.user.role !== "student" && o.status === "pending" ? `<button class="btn dark" onclick="markReady(${o.id})">Siap</button>` : ""}
          </div>
        </td>
      </tr>`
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
          </span>
        </div>
        <button class="btn danger" onclick="deleteMenu(${m.id})">Hapus</button>
      </li>`
    )
    .join("");
}

window.placeOrder = async (menuId) => {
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
      id: Date.now() % 1000,
      user_name: state.user.name,
      menu_name: menu.name,
      qty,
      total_price: menu.price * qty,
      pickup_time: timeCheck.value,
      status: "pending",
    });
    renderOrders();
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
};

window.cancelOrder = async (id) => {
  try {
    if (!state.offlineFallback) {
      await apiFetch(`/api/orders/${id}`, { method: "DELETE" });
      await loadData();
    } else {
      state.orders = state.orders.filter((o) => o.id !== id);
      renderOrders();
    }
    showBanner(`Pesanan #${id} berhasil dibatalkan.`, "success");
  } catch (err) {
    showBanner(`Gagal membatalkan pesanan: ${err.message}`, "error");
  }
};

window.markReady = async (id) => {
  try {
    if (!state.offlineFallback) {
      await apiFetch(`/api/orders/${id}`, { method: "PUT", body: JSON.stringify({ status: "ready" }) });
      await loadData();
    } else {
      const target = state.orders.find((o) => o.id === id);
      if (target) target.status = "ready";
      renderOrders();
    }
    showBanner(`Status pesanan #${id} diperbarui menjadi Ready.`, "success");
  } catch (err) {
    showBanner(`Gagal memperbarui status: ${err.message}`, "error");
  }
};

window.deleteMenu = async (id) => {
  try {
    if (!state.offlineFallback) {
      await apiFetch(`/api/menus/${id}`, { method: "DELETE" });
      await loadData();
    } else {
      state.menus = state.menus.filter((m) => m.id !== id);
      renderMenus();
      renderAdminMenus();
    }
    showBanner("Menu berhasil dihapus.", "success");
  } catch (err) {
    showBanner(`Gagal menghapus menu: ${err.message}`, "error");
  }
};

document.getElementById("status-banner-close").onclick = hideBanner;

document.getElementById("tab-login").onclick = () => {
  state.mode = "login";
  document.getElementById("tab-login").classList.add("active");
  document.getElementById("tab-register").classList.remove("active");
  document.getElementById("register-fields").classList.add("hidden");
  document.getElementById("auth-submit").textContent = "Login";
  clearAuthErrors();
  hideBanner();
};

document.getElementById("tab-register").onclick = () => {
  state.mode = "register";
  document.getElementById("tab-register").classList.add("active");
  document.getElementById("tab-login").classList.remove("active");
  document.getElementById("register-fields").classList.remove("hidden");
  document.getElementById("auth-submit").textContent = "Register";
  clearAuthErrors();
  hideBanner();
};

document.getElementById("auth-form").onsubmit = async (e) => {
  e.preventDefault();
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
    // Hanya masuk ke mode offline jika backend memang tidak terjangkau (network error)
    if (state.mode === "register") {
      state.user = { id: Date.now() % 1000, name, email, role };
    } else {
      const demo = DEMO_USERS.find((u) => u.email === email && u.password === password);
      if (!demo) {
        showBanner("Backend offline & kredensial tidak cocok dengan akun demo.", "error");
        return;
      }
      state.user = { id: demo.id, name: demo.name, email: demo.email, role: demo.role };
    }
  }

  document.getElementById("nav-links").classList.remove("hidden");
  await loadData();
  showView("menus");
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

document.getElementById("menu-form").onsubmit = async (e) => {
  e.preventDefault();
  clearMenuFormErrors();

  const name = document.getElementById("menu-name").value.trim();
  const rawPrice = document.getElementById("menu-price").value.trim();
  const category = document.getElementById("menu-cat").value.trim();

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

  try {
    if (!state.offlineFallback) {
      await apiFetch("/api/menus", { method: "POST", body: JSON.stringify({ name, price, category }) });
      await loadData();
    } else {
      state.menus.push({ id: Date.now() % 1000, name, price, category, is_available: true });
      renderMenus();
      renderAdminMenus();
    }
    e.target.reset();
    document.getElementById("menu-cat").value = "Makanan";
    showBanner(`Menu "${name}" berhasil ditambahkan.`, "success");
  } catch (err) {
    showBanner(`Gagal menyimpan menu: ${err.message}`, "error");
  }
};

document.querySelectorAll(".nav-btn[data-view]").forEach((btn) => {
  btn.onclick = () => showView(btn.dataset.view);
});

document.getElementById("btn-logout").onclick = () => {
  state.user = null;
  document.getElementById("nav-links").classList.add("hidden");
  hideBanner();
  clearAuthErrors();
  showView("auth");
};
