import pytest


def test_list_orders_includes_user_and_menu_names(client):
    res = client.get("/api/orders")
    assert res.status_code == 200
    assert len(res.json) == 1
    assert res.json[0]["user_name"] == "Budi Santoso"
    assert res.json[0]["menu_name"] == "Nasi Goreng Spesial"


def test_list_orders_after_user_and_menu_deleted(client):
    client.delete("/api/users/1")
    client.delete("/api/menus/1")
    order = client.get("/api/orders").json[0]
    assert order["user_name"] == "Unknown"
    assert order["menu_name"] == "Unknown"


def test_create_order_calculates_total(client):
    res = client.post("/api/orders", json={"user_id": 1, "menu_id": 2, "qty": 2, "pickup_time": "12:30"})
    assert res.status_code == 201
    assert res.json == {
        "id": 102, "user_id": 1, "menu_id": 2, "qty": 2, "total_price": 28000,
        "pickup_time": "12:30", "status": "pending",
        "user_name": "Budi Santoso", "menu_name": "Ayam Geprek",
    }
    assert len(client.get("/api/orders").json) == 2


@pytest.mark.parametrize("bad", [
    {"qty": "abc"}, {"qty": None}, {"qty": 1.5}, {"qty": 0}, {"qty": -1},
    {"user_id": "abc"}, {"menu_id": "abc"},
])
def test_create_order_rejects_invalid_numbers(client, bad):
    res = client.post("/api/orders", json={"user_id": 1, "menu_id": 2, "qty": 1, **bad})
    assert res.status_code == 400
    assert res.json["error"]
    assert len(client.get("/api/orders").json) == 1


@pytest.mark.parametrize("body", [
    {"user_id": 999, "menu_id": 1},
    {"user_id": 1, "menu_id": 999},
    {},
])
def test_create_order_unknown_user_or_menu(client, body):
    assert client.post("/api/orders", json=body).status_code == 404


def test_create_order_unavailable_menu(client):
    client.put("/api/menus/1", json={"is_available": False})
    res = client.post("/api/orders", json={"user_id": 1, "menu_id": 1})
    assert res.status_code == 400
    assert "tidak tersedia" in res.json["error"]


def test_update_order_status(client):
    res = client.put("/api/orders/101", json={"status": "ready"})
    assert res.status_code == 200
    assert client.get("/api/orders").json[0]["status"] == "ready"


def test_complete_ready_order(client):
    client.put("/api/orders/101", json={"status": "ready"})
    res = client.put("/api/orders/101", json={"status": "completed"})
    assert res.status_code == 200
    assert client.get("/api/orders").json[0]["status"] == "completed"


@pytest.mark.parametrize("status", ["ngawur", "", None, 1, ["ready"]])
def test_update_order_rejects_invalid_status(client, status):
    assert client.put("/api/orders/101", json={"status": status}).status_code == 400
    assert client.get("/api/orders").json[0]["status"] == "pending"


def test_delete_order(client):
    assert client.delete("/api/orders/101").status_code == 200
    assert client.get("/api/orders").json == []


def test_unknown_order_returns_404(client):
    assert client.put("/api/orders/999", json={"status": "ready"}).status_code == 404
    assert client.delete("/api/orders/999").status_code == 404
