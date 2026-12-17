# KantinKu

Aplikasi web pre-order makanan kantin kampus (Tugas 9–14 Komputasi Awan).

## Struktur Proyek
- `backend/` — REST API menggunakan Python Flask dengan penyimpanan in-memory JSON/Dictionary (tanpa database).
- `frontend/` — Antarmuka statis HTML, CSS, dan JavaScript yang berkomunikasi dengan backend melalui protokol HTTP.
- `scripts/` — Script bash untuk pengecekan instance EC2 Linux (Tugas 11).

## Cara Menjalankan Lokal
Backend dan frontend dijalankan di dua terminal terpisah, keduanya mulai dari folder utama proyek.

### 1. Jalankan backend

**Mac/Linux**
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python app.py
```

**Windows (PowerShell)**
```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python app.py
```

Jika `Activate.ps1` ditolak karena *execution policy*, jalankan perintah ini lalu ulangi aktivasi (hanya berlaku untuk terminal yang sedang dibuka):
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

### 2. Jalankan frontend

**Mac/Linux**
```bash
cd frontend
python3 -m http.server 8080
```

**Windows (PowerShell)**
```powershell
cd frontend
python -m http.server 8080
```

Lalu buka `http://localhost:8080`.

## Menjalankan Tes Backend

**Mac/Linux**
```bash
cd backend
source venv/bin/activate
pip install -r requirements-dev.txt
python -m pytest
```

**Windows (PowerShell)**
```powershell
cd backend
.\venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
python -m pytest
```
