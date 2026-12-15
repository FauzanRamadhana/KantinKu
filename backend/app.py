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


def next_id(items):
    return max((item["id"] for item in items), default=0) + 1


@app.get("/api/health")
def health():
    return jsonify({"status": "ok", "app": os.getenv("APP_NAME", "KantinKu")})


# --- AUTH & USERS CRUD ---
@app.post("/api/auth/login")
def login():
    data = request.get_json(silent=True) or {}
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
    data = request.get_json(silent=True) or {}
    if not data.get("name") or not data.get("email"):
        return jsonify({"error": "Name dan email wajib diisi"}), 400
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
    data = request.get_json(silent=True) or {}
    user = next((u for u in users if u["id"] == user_id), None)
    if not user:
        return jsonify({"error": "User tidak ditemukan"}), 404
    for field in ("name", "email", "role"):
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
    data = request.get_json(silent=True) or {}
    if not data.get("name") or data.get("price") is None:
        return jsonify({"error": "Nama menu dan harga wajib diisi"}), 400
    new_menu = {
        "id": next_id(menus),
        "vendor_id": int(data.get("vendor_id", 2)),
        "name": data["name"],
        "price": int(data["price"]),
        "category": data.get("category", "Makanan"),
        "is_available": bool(data.get("is_available", True)),
    }
    menus.append(new_menu)
    return jsonify(new_menu), 201


@app.put("/api/menus/<int:menu_id>")
def update_menu(menu_id):
    data = request.get_json(silent=True) or {}
    menu = next((m for m in menus if m["id"] == menu_id), None)
    if not menu:
        return jsonify({"error": "Menu tidak ditemukan"}), 404
    for field in ("name", "category"):
        if field in data:
            menu[field] = data[field]
    if "price" in data:
        menu["price"] = int(data["price"])
    if "is_available" in data:
        menu["is_available"] = bool(data["is_available"])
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
    data = request.get_json(silent=True) or {}
    user_id = int(data.get("user_id", 0))
    menu_id = int(data.get("menu_id", 0))
    qty = int(data.get("qty", 1))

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
    data = request.get_json(silent=True) or {}
    order = next((o for o in orders if o["id"] == order_id), None)
    if not order:
        return jsonify({"error": "Order tidak ditemukan"}), 404
    if "status" in data:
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
