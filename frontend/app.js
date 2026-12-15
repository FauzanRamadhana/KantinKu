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

function renderMenus() {
  const grid = document.getElementById("menu-grid");
  grid.innerHTML = state.menus
    .map(
      (m) => `
      <div class="menu-card">
        <span class="badge">${m.is_available ? "Tersedia" : "Habis"}</span>
        <h3>${m.name}</h3>
        <div class="menu-price">Rp ${m.price.toLocaleString("id-ID")}</div>
        <label>Jumlah</label>
        <input type="number" min="1" value="1" id="qty-${m.id}" />
        <label>Jam Ambil</label>
        <input type="text" value="12:00" id="time-${m.id}" />
        <button class="btn primary full" onclick="placeOrder(${m.id})">Pesan Sekarang</button>
      </div>`
    )
    .join("");
}

function renderOrders() {
  const body = document.getElementById("orders-body");
  body.innerHTML = state.orders
    .map(
      (o) => `
      <tr>
        <td>#${o.id}</td>
        <td>${o.user_name || "Student"}</td>
        <td>${o.menu_name || "Menu"}</td>
        <td>${o.qty}</td>
        <td>Rp ${(o.total_price || 0).toLocaleString("id-ID")}</td>
        <td>${o.pickup_time}</td>
        <td>${o.status}</td>
        <td>
          ${o.status === "pending" ? `<button class="btn danger" onclick="cancelOrder(${o.id})">Batalkan</button>` : "—"}
          ${state.user && state.user.role !== "student" && o.status === "pending" ? `<button class="btn dark" onclick="markReady(${o.id})">Siap</button>` : ""}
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
        <span><b>${m.name}</b> — Rp ${m.price.toLocaleString("id-ID")} (${m.category})</span>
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
