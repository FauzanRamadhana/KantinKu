# KantinKu

Aplikasi web pre-order makanan kantin kampus (Tugas 9–14 Komputasi Awan).

## Struktur Proyek
- `backend/` — REST API menggunakan Python Flask dengan penyimpanan in-memory JSON/Dictionary (tanpa database).
- `frontend/` — Antarmuka statis HTML, CSS, dan JavaScript yang berkomunikasi dengan backend melalui protokol HTTP.
- `scripts/` — Script bash untuk pengecekan instance EC2 Linux (Tugas 11).

## Cara Menjalankan Lokal
1. Jalankan backend:
   ```bash
   cd backend
   python3 -m venv venv
   source venv/bin/activate
   pip install -r requirements.txt
   cp .env.example .env
   python app.py
   ```
2. Jalankan frontend (buka `frontend/index.html` atau serve via HTTP):
   ```bash
   cd frontend
   python3 -m http.server 8080
   ```
   Lalu buka `http://localhost:8080`.

## Menjalankan Tes Backend
```bash
cd backend
source venv/bin/activate   # Windows: .\venv\Scripts\activate
pip install -r requirements-dev.txt
python -m pytest
```
