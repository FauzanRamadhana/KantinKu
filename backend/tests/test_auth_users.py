import pytest

BUDI = "budi@student.telkomuniversity.ac.id"


def test_health(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json["status"] == "ok"


def test_login_success_hides_password(client):
    res = client.post("/api/auth/login", json={"email": BUDI, "password": "123"})
    assert res.status_code == 200
    assert res.json["user"]["id"] == 1
    assert "password" not in res.json["user"]


@pytest.mark.parametrize("body", [
    {"email": BUDI, "password": "salah"},
    {"email": "tidakada@test.com", "password": "123"},
    {},
])
def test_login_failure(client, body):
    assert client.post("/api/auth/login", json=body).status_code == 401


def test_list_users_hides_password(client):
    res = client.get("/api/users")
    assert res.status_code == 200
    assert [u["id"] for u in res.json] == [1, 2, 3]
    assert all("password" not in u for u in res.json)


def test_created_user_can_login(client):
    body = {"name": "Andi", "email": "andi@test.com", "password": "rahasia"}
    res = client.post("/api/users", json=body)
    assert res.status_code == 201
    assert res.json == {"id": 4, "name": "Andi", "email": "andi@test.com", "role": "student"}

    login = client.post("/api/auth/login", json={"email": "andi@test.com", "password": "rahasia"})
    assert login.status_code == 200


@pytest.mark.parametrize("body", [{"name": "Andi"}, {"email": "andi@test.com"}, {}])
def test_create_user_requires_name_and_email(client, body):
    assert client.post("/api/users", json=body).status_code == 400
    assert len(client.get("/api/users").json) == 3


def test_update_user(client):
    res = client.put("/api/users/1", json={"name": "Budi Baru"})
    assert res.status_code == 200
    assert res.json["name"] == "Budi Baru"
    assert res.json["email"] == BUDI


def test_delete_user(client):
    res = client.delete("/api/users/1")
    assert res.status_code == 200
    assert res.json == {"deleted": 1}
    assert [u["id"] for u in client.get("/api/users").json] == [2, 3]


def test_unknown_user_returns_404(client):
    assert client.put("/api/users/999", json={"name": "X"}).status_code == 404
    assert client.delete("/api/users/999").status_code == 404
