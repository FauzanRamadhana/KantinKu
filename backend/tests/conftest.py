from copy import deepcopy

import pytest

import app as backend


@pytest.fixture
def client(monkeypatch):
    """Test client dengan salinan data awal, supaya setiap tes saling terisolasi."""
    for name in ("users", "menus", "orders"):
        monkeypatch.setattr(backend, name, deepcopy(getattr(backend, name)))
    # TESTING dibiarkan mati supaya exception tak tertangani muncul sebagai respons 500
    return backend.app.test_client()
