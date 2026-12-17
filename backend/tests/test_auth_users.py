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


def test_update_password_replaces_old_one(client):
    res = client.put("/api/users/1", json={"password": "baru123"})
    assert res.status_code == 200
    assert "password" not in res.json
    assert client.post("/api/auth/login", json={"email": BUDI, "password": "baru123"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": BUDI, "password": "123"}).status_code == 401


def test_update_without_password_keeps_old_one(client):
    client.put("/api/users/1", json={"name": "Budi Baru"})
    assert client.post("/api/auth/login", json={"email": BUDI, "password": "123"}).status_code == 200


@pytest.mark.parametrize("password", ["", "   ", None, 123])
def test_invalid_password_leaves_user_unchanged(client, password):
    res = client.put("/api/users/1", json={"name": "Nama Baru", "password": password})
    assert res.status_code == 400
    assert client.get("/api/users").json[0]["name"] == "Budi Santoso"
    assert client.post("/api/auth/login", json={"email": BUDI, "password": "123"}).status_code == 200


@pytest.mark.parametrize("email", ["siti@kantin.ac.id", "SITI@Kantin.ac.id"])
def test_create_user_rejects_duplicate_email(client, email):
    res = client.post("/api/users", json={"name": "Duplikat", "email": email})
    assert res.status_code == 409
    assert res.json["error"] == "Email sudah terdaftar"
    assert len(client.get("/api/users").json) == 3


def test_update_user_rejects_email_of_other_user(client):
    res = client.put("/api/users/1", json={"name": "Nama Baru", "email": "siti@kantin.ac.id"})
    assert res.status_code == 409
    user = client.get("/api/users").json[0]
    assert (user["name"], user["email"]) == ("Budi Santoso", BUDI)


def test_update_user_can_keep_own_email(client):
    assert client.put("/api/users/1", json={"name": "Budi Baru", "email": BUDI}).status_code == 200


def test_delete_user(client):
    res = client.delete("/api/users/1")
    assert res.status_code == 200
    assert res.json == {"deleted": 1}
    assert [u["id"] for u in client.get("/api/users").json] == [2, 3]


def test_unknown_user_returns_404(client):
    assert client.put("/api/users/999", json={"name": "X"}).status_code == 404
    assert client.delete("/api/users/999").status_code == 404
