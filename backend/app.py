import os
from flask import Flask, jsonify, request
from flask_cors import CORS
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
CORS(app)

# In-memory JSON/Dictionary persistence (tanpa database sesuai ketentuan mata kuliah)
users = [
    {"id": 1, "name": "Budi Santoso", "email": "budi@student.telkomuniversity.ac.id", "password": "123", "role": "student"},
    {"id": 2, "name": "Warung Bu Siti", "email": "siti@kantin.ac.id", "password": "123", "role": "vendor"},
    {"id": 3, "name": "Admin KantinKu", "email": "admin@kantinku.ac.id", "password": "123", "role": "admin"},
]

menus = [
    {"id": 1, "vendor_id": 2, "name": "Nasi Goreng Spesial", "price": 15000, "category": "Makanan", "is_available": True},
    {"id": 2, "vendor_id": 2, "name": "Ayam Geprek", "price": 14000, "category": "Makanan", "is_available": True},
    {"id": 3, "vendor_id": 2, "name": "Es Teh Manis", "price": 5000, "category": "Minuman", "is_available": True},
]

orders = [
    {"id": 101, "user_id": 1, "menu_id": 1, "qty": 1, "total_price": 15000, "pickup_time": "12:00", "status": "pending"},
]


ORDER_STATUSES = ("pending", "ready", "completed")


class ValidationError(Exception):
    pass


@app.errorhandler(ValidationError)
def handle_validation_error(err):
    return jsonify({"error": str(err)}), 400


def next_id(items):
    return max((item["id"] for item in items), default=0) + 1


def get_body():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        raise ValidationError("Body harus berupa objek JSON")
    return data


def parse_int(value, field, minimum=None):
    """Terima integer atau string angka ("15000"); tolak boolean, pecahan, dan teks."""
    is_fraction = isinstance(value, float) and not value.is_integer()
    if isinstance(value, bool) or is_fraction:
        raise ValidationError(f"{field} harus berupa bilangan bulat")
    try:
        number = int(value)
    except (TypeError, ValueError):
        raise ValidationError(f"{field} harus berupa bilangan bulat")
    if minimum is not None and number < minimum:
        raise ValidationError(f"{field} minimal {minimum}")
    return number


def parse_bool(value, field):
    if not isinstance(value, bool):
        raise ValidationError(f"{field} harus berupa true atau false")
    return value


def email_taken(email, exclude_id=None):
    """Cek email tanpa membedakan huruf besar/kecil; exclude_id untuk user yang sedang diedit."""
    target = str(email).strip().lower()
    return any(str(u["email"]).strip().lower() == target and u["id"] != exclude_id for u in users)


@app.get("/api/health")
def health():
    return jsonify({"status": "ok", "app": os.getenv("APP_NAME", "KantinKu")})


# --- AUTH & USERS CRUD ---
@app.post("/api/auth/login")
def login():
    data = get_body()
    email = data.get("email", "")
    password = data.get("password", "")
    user = next((u for u in users if u["email"] == email and u["password"] == password), None)
    if not user:
        return jsonify({"error": "Email atau password salah"}), 401
    return jsonify({"user": {k: v for k, v in user.items() if k != "password"}})


@app.get("/api/users")
def get_users():
    return jsonify([{k: v for k, v in u.items() if k != "password"} for u in users])


@app.post("/api/users")
def create_user():
    data = get_body()
    if not data.get("name") or not data.get("email"):
        return jsonify({"error": "Name dan email wajib diisi"}), 400
    if email_taken(data["email"]):
        return jsonify({"error": "Email sudah terdaftar"}), 409
    new_user = {
        "id": next_id(users),
        "name": data["name"],
        "email": data["email"],
        "password": data.get("password", "123"),
        "role": data.get("role", "student"),
    }
    users.append(new_user)
    return jsonify({k: v for k, v in new_user.items() if k != "password"}), 201


@app.put("/api/users/<int:user_id>")
def update_user(user_id):
    data = get_body()
    user = next((u for u in users if u["id"] == user_id), None)
    if not user:
        return jsonify({"error": "User tidak ditemukan"}), 404
    # Validasi dulu agar user tidak berubah sebagian saat ada input salah
    if "email" in data and email_taken(data["email"], exclude_id=user_id):
        return jsonify({"error": "Email sudah terdaftar"}), 409
    if "password" in data and (not isinstance(data["password"], str) or not data["password"].strip()):
        raise ValidationError("password tidak boleh kosong")
    for field in ("name", "email", "role", "password"):
        if field in data:
            user[field] = data[field]
    return jsonify({k: v for k, v in user.items() if k != "password"})


@app.delete("/api/users/<int:user_id>")
def delete_user(user_id):
    global users
    before = len(users)
    users = [u for u in users if u["id"] != user_id]
    if len(users) == before:
        return jsonify({"error": "User tidak ditemukan"}), 404
    return jsonify({"deleted": user_id})


# --- MENUS CRUD ---
@app.get("/api/menus")
def get_menus():
    return jsonify(menus)


@app.post("/api/menus")
def create_menu():
    data = get_body()
    if not data.get("name") or data.get("price") is None:
        return jsonify({"error": "Nama menu dan harga wajib diisi"}), 400
    new_menu = {
        "id": next_id(menus),
        "vendor_id": parse_int(data.get("vendor_id", 2), "vendor_id"),
        "name": data["name"],
        "price": parse_int(data["price"], "price", minimum=0),
        "category": data.get("category", "Makanan"),
        "is_available": parse_bool(data.get("is_available", True), "is_available"),
    }
    menus.append(new_menu)
    return jsonify(new_menu), 201


@app.put("/api/menus/<int:menu_id>")
def update_menu(menu_id):
    data = get_body()
    menu = next((m for m in menus if m["id"] == menu_id), None)
    if not menu:
        return jsonify({"error": "Menu tidak ditemukan"}), 404
    # Validasi semua field dulu agar menu tidak berubah sebagian saat ada input salah
    changes = {field: data[field] for field in ("name", "category") if field in data}
    if "price" in data:
        changes["price"] = parse_int(data["price"], "price", minimum=0)
    if "is_available" in data:
        changes["is_available"] = parse_bool(data["is_available"], "is_available")
    menu.update(changes)
    return jsonify(menu)


@app.delete("/api/menus/<int:menu_id>")
def delete_menu(menu_id):
    global menus
    before = len(menus)
    menus = [m for m in menus if m["id"] != menu_id]
    if len(menus) == before:
        return jsonify({"error": "Menu tidak ditemukan"}), 404
    return jsonify({"deleted": menu_id})


# --- ORDERS CRUD (Cross-entity: User + Menu + Order) ---
@app.get("/api/orders")
def get_orders():
    enriched = []
    for o in orders:
        user = next((u for u in users if u["id"] == o["user_id"]), None)
        menu = next((m for m in menus if m["id"] == o["menu_id"]), None)
        enriched.append({
            **o,
            "user_name": user["name"] if user else "Unknown",
            "menu_name": menu["name"] if menu else "Unknown",
        })
    return jsonify(enriched)


@app.post("/api/orders")
def create_order():
    data = get_body()
    user_id = parse_int(data.get("user_id", 0), "user_id")
    menu_id = parse_int(data.get("menu_id", 0), "menu_id")
    qty = parse_int(data.get("qty", 1), "qty")

    user = next((u for u in users if u["id"] == user_id), None)
    menu = next((m for m in menus if m["id"] == menu_id), None)
    if not user or not menu:
        return jsonify({"error": "User atau Menu tidak ditemukan"}), 404
    if not menu["is_available"]:
        return jsonify({"error": "Menu sedang tidak tersedia"}), 400
    if qty < 1:
        return jsonify({"error": "Jumlah pesanan minimal 1"}), 400

    new_order = {
        "id": next_id(orders),
        "user_id": user_id,
        "menu_id": menu_id,
        "qty": qty,
        "total_price": menu["price"] * qty,
        "pickup_time": data.get("pickup_time", "12:00"),
        "status": "pending",
    }
    orders.append(new_order)
    return jsonify({**new_order, "user_name": user["name"], "menu_name": menu["name"]}), 201


@app.put("/api/orders/<int:order_id>")
def update_order(order_id):
    data = get_body()
    order = next((o for o in orders if o["id"] == order_id), None)
    if not order:
        return jsonify({"error": "Order tidak ditemukan"}), 404
    if "status" in data:
        if data["status"] not in ORDER_STATUSES:
            raise ValidationError(f"status harus salah satu dari: {', '.join(ORDER_STATUSES)}")
        order["status"] = data["status"]
    return jsonify(order)


@app.delete("/api/orders/<int:order_id>")
def delete_order(order_id):
    global orders
    before = len(orders)
    orders = [o for o in orders if o["id"] != order_id]
    if len(orders) == before:
        return jsonify({"error": "Order tidak ditemukan"}), 404
    return jsonify({"deleted": order_id})


if __name__ == "__main__":
    port = int(os.getenv("PORT", 5000))
    debug = os.getenv("FLASK_DEBUG", "true").lower() == "true"
    app.run(host="0.0.0.0", port=port, debug=debug)
