const API = (window.APP_CONFIG && window.APP_CONFIG.API_BASE_URL) || "http://127.0.0.1:5000";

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

function showBanner(msg) {
  const b = document.getElementById("status-banner");
  b.textContent = msg;
  b.classList.remove("hidden");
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
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function loadData() {
  try {
    state.menus = await apiFetch("/api/menus");
    state.orders = await apiFetch("/api/orders");
    state.offlineFallback = false;
  } catch {
    state.offlineFallback = true;
    showBanner("Backend tidak terhubung — menampilkan data contoh (mode offline).");
  }
  renderMenus();
  renderOrders();
  renderAdminMenus();
}

window.adjustQty = (menuId, delta) => {
  const input = document.getElementById(`qty-${menuId}`);
  if (!input) return;
  const current = parseInt(input.value || "1", 10);
  const next = Math.max(1, (Number.isNaN(current) ? 1 : current) + delta);
  input.value = next;
};

function renderMenus() {
  const grid = document.getElementById("menu-grid");
  grid.innerHTML = state.menus
    .map(
      (m) => `
      <div class="menu-card">
        <div class="menu-card-body">
          <div class="menu-card-top">
            <span class="badge ${m.is_available ? "" : "unavailable"}">${m.is_available ? "Tersedia" : "Habis"}</span>
          </div>
          <h3>${m.name}</h3>
          <div class="menu-price">Rp ${m.price.toLocaleString("id-ID")}</div>
          <hr class="menu-divider" />
          <div class="order-fields">
            <div class="field-group">
              <label for="qty-${m.id}">Jumlah</label>
              <div class="qty-stepper">
                <button type="button" class="qty-btn" aria-label="Kurangi jumlah" onclick="adjustQty(${m.id}, -1)">−</button>
                <input type="number" min="1" value="1" id="qty-${m.id}" />
                <button type="button" class="qty-btn" aria-label="Tambah jumlah" onclick="adjustQty(${m.id}, 1)">+</button>
              </div>
            </div>
            <div class="field-group">
              <label for="time-${m.id}">Jam Ambil</label>
              <input type="text" class="time-input" value="12:00" id="time-${m.id}" />
            </div>
          </div>
        </div>
        <div class="menu-card-footer">
          <button class="btn primary full" onclick="placeOrder(${m.id})">Pesan Sekarang</button>
        </div>
      </div>`
    )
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
        <td><span class="order-id">#${o.id}</span></td>
        <td>${o.user_name || "Student"}</td>
        <td><b>${o.menu_name || "Menu"}</b></td>
        <td>${o.qty}</td>
        <td class="order-total">Rp ${(o.total_price || 0).toLocaleString("id-ID")}</td>
        <td>${o.pickup_time}</td>
        <td><span class="status-pill status-${o.status}">${o.status}</span></td>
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
  list.innerHTML = state.menus
    .map(
      (m) => `
      <li>
        <div class="admin-menu-info">
          <span class="list-dot" aria-hidden="true"></span>
          <span class="list-divider" aria-hidden="true"></span>
          <span class="admin-menu-text">
            <b>${m.name}</b> — <span class="admin-menu-price">Rp ${m.price.toLocaleString("id-ID")}</span>
            <span class="admin-menu-cat">(${m.category})</span>
          </span>
        </div>
        <button class="btn danger" onclick="deleteMenu(${m.id})">Hapus</button>
      </li>`
    )
    .join("");
}

window.placeOrder = async (menuId) => {
  const qty = parseInt(document.getElementById(`qty-${menuId}`).value || "1", 10);
  const pickup_time = document.getElementById(`time-${menuId}`).value || "12:00";
  if (state.offlineFallback) {
    const m = state.menus.find((x) => x.id === menuId);
    state.orders.push({ id: Date.now() % 1000, user_name: state.user.name, menu_name: m.name, qty, total_price: m.price * qty, pickup_time, status: "pending" });
    renderOrders();
    showView("orders");
    return;
  }
  await apiFetch("/api/orders", {
    method: "POST",
    body: JSON.stringify({ user_id: state.user.id, menu_id: menuId, qty, pickup_time }),
  });
  await loadData();
  showView("orders");
};

window.cancelOrder = async (id) => {
  if (!state.offlineFallback) await apiFetch(`/api/orders/${id}`, { method: "DELETE" });
  state.orders = state.orders.filter((o) => o.id !== id);
  await loadData();
};

window.markReady = async (id) => {
  if (!state.offlineFallback) {
    await apiFetch(`/api/orders/${id}`, { method: "PUT", body: JSON.stringify({ status: "ready" }) });
  }
  await loadData();
};

window.deleteMenu = async (id) => {
  if (!state.offlineFallback) await apiFetch(`/api/menus/${id}`, { method: "DELETE" });
  state.menus = state.menus.filter((m) => m.id !== id);
  await loadData();
};

document.getElementById("tab-login").onclick = () => {
  state.mode = "login";
  document.getElementById("tab-login").classList.add("active");
  document.getElementById("tab-register").classList.remove("active");
  document.getElementById("register-fields").classList.add("hidden");
  document.getElementById("auth-submit").textContent = "Login";
};

document.getElementById("tab-register").onclick = () => {
  state.mode = "register";
  document.getElementById("tab-register").classList.add("active");
  document.getElementById("tab-login").classList.remove("active");
  document.getElementById("register-fields").classList.remove("hidden");
  document.getElementById("auth-submit").textContent = "Register";
};

document.getElementById("auth-form").onsubmit = async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value;
  const password = document.getElementById("auth-password").value;
  try {
    if (state.mode === "register") {
      const name = document.getElementById("auth-name").value || "Mahasiswa";
      const role = document.getElementById("auth-role").value;
      state.user = await apiFetch("/api/users", { method: "POST", body: JSON.stringify({ name, email, password, role }) });
    } else {
      const res = await apiFetch("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      state.user = res.user;
    }
  } catch {
    state.user = { id: 1, name: "Budi Santoso", email, role: "student" };
  }
  document.getElementById("nav-links").classList.remove("hidden");
  await loadData();
  showView("menus");
};

document.getElementById("menu-form").onsubmit = async (e) => {
  e.preventDefault();
  const name = document.getElementById("menu-name").value;
  const price = parseInt(document.getElementById("menu-price").value, 10);
  const category = document.getElementById("menu-cat").value;
  if (!state.offlineFallback) {
    await apiFetch("/api/menus", { method: "POST", body: JSON.stringify({ name, price, category }) });
  } else {
    state.menus.push({ id: Date.now() % 1000, name, price, category, is_available: true });
  }
  e.target.reset();
  await loadData();
};

document.querySelectorAll(".nav-btn[data-view]").forEach((btn) => {
  btn.onclick = () => showView(btn.dataset.view);
});

document.getElementById("btn-logout").onclick = () => {
  state.user = null;
  document.getElementById("nav-links").classList.add("hidden");
  showView("auth");
};
