import pytest

BAD_PRICES = ["abc", "", -1, 1.5, True, [1]]


def get_menu(client, menu_id):
    return next(m for m in client.get("/api/menus").json if m["id"] == menu_id)


def test_list_menus(client):
    res = client.get("/api/menus")
    assert res.status_code == 200
    assert [m["id"] for m in res.json] == [1, 2, 3]


def test_create_menu_with_defaults(client):
    res = client.post("/api/menus", json={"name": "Mie Ayam", "price": 12000})
    assert res.status_code == 201
    assert res.json == {
        "id": 4, "vendor_id": 2, "name": "Mie Ayam", "price": 12000,
        "category": "Makanan", "is_available": True,
    }
    assert get_menu(client, 4) == res.json


def test_create_menu_accepts_numeric_string_price(client):
    res = client.post("/api/menus", json={"name": "Mie Ayam", "price": "12000"})
    assert res.status_code == 201
    assert res.json["price"] == 12000


@pytest.mark.parametrize("body", [
    {"name": "Mie Ayam"},
    {"price": 12000},
    {"name": "Mie Ayam", "price": None},
    {"name": "Mie Ayam", "price": 12000, "vendor_id": "abc"},
    {"name": "Mie Ayam", "price": 12000, "is_available": "false"},
    ["bukan", "objek"],
])
def test_create_menu_rejects_invalid_body(client, body):
    res = client.post("/api/menus", json=body)
    assert res.status_code == 400
    assert res.json["error"]
    assert len(client.get("/api/menus").json) == 3


@pytest.mark.parametrize("price", BAD_PRICES)
def test_create_menu_rejects_invalid_price(client, price):
    res = client.post("/api/menus", json={"name": "Mie Ayam", "price": price})
    assert res.status_code == 400
    assert "price" in res.json["error"]


def test_update_menu(client):
    res = client.put("/api/menus/1", json={"price": 16000, "is_available": False})
    assert res.status_code == 200
    assert res.json["price"] == 16000
    assert res.json["is_available"] is False
    assert res.json["name"] == "Nasi Goreng Spesial"


@pytest.mark.parametrize("bad", [{"price": p} for p in BAD_PRICES + [None]] + [{"is_available": "false"}])
def test_invalid_update_leaves_menu_unchanged(client, bad):
    before = get_menu(client, 1)
    res = client.put("/api/menus/1", json={"name": "Nama Baru", **bad})
    assert res.status_code == 400
    assert get_menu(client, 1) == before


def test_delete_menu(client):
    assert client.delete("/api/menus/1").status_code == 200
    assert [m["id"] for m in client.get("/api/menus").json] == [2, 3]


def test_unknown_menu_returns_404(client):
    assert client.put("/api/menus/999", json={"price": 1}).status_code == 404
    assert client.delete("/api/menus/999").status_code == 404
