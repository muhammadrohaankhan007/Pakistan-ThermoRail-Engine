#!/usr/bin/env python3
"""
Pakistan-ThermoRail-Engine: Operational Governance, SQLite DB, Audit/Activity Logs & Uptime/Backup Backend
Zero third-party dependencies (Python 3.11+ stdlib: http.server, sqlite3, hashlib, secrets, urllib).

Features:
1. Admin-First Authentication & Admin-Only Account Provisioning (NO public self-registration):
   - First-time Admin bootstrap via POST /api/auth/bootstrap (locks permanently once 1 admin exists),
     or automatic bootstrap via environment variables THERMORAIL_ADMIN_USER / THERMORAIL_ADMIN_PASSWORD.
   - Salted PBKDF2-HMAC-SHA256 password hashing (200,000 iterations) + random bearer tokens in SQLite.
   - Only role='admin' can provision users (POST /api/users) or change user status (PATCH /api/users/<id>/status).
2. Structured SQLite Persistence (`backend/thermorail_ops.db`):
   - `users`, `sessions`, `audit_logs`, `activity_logs`, `uptime_checks`, `backups`.
3. Live Uptime Monitoring & SHA-256 Verified Backup Snapshots:
   - Checks local `forecast.json`, `web/public/data/pk_rail_heat_v2.geojson`, SQLite DB integrity,
     and Open-Meteo API reachability; computes rolling uptime % and latency history.
   - Creates downloadable JSON snapshots in `backend/backups/`, verifies SHA-256 checksums,
     and supports Admin-only verified snapshot restoration.

Usage:
  py -3.14 backend/server.py --port 8787
  # Optional env vars for automated setup:
  # THERMORAIL_ADMIN_USER=admin THERMORAIL_ADMIN_PASSWORD=<strong-password>
"""

import argparse
import datetime
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BACKEND_DIR = os.path.join(REPO_ROOT, "backend")
DEFAULT_DB_PATH = os.path.join(BACKEND_DIR, "thermorail_ops.db")
BACKUP_DIR = os.path.join(BACKEND_DIR, "backups")

PBKDF2_ITERATIONS = 200_000
SESSION_TTL_HOURS = 24
ALLOWED_ROLES = {"admin", "operator", "viewer"}
ALLOWED_STATUSES = {"active", "suspended"}


def utc_now_iso():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def hash_password(password: str, salt_hex: str = None) -> str:
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iter_str, salt_hex, hash_hex = stored_hash.split("$")
        if algo != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), int(iter_str)
        )
        return hmac.compare_digest(dk.hex(), hash_hex)
    except Exception:
        return False


def get_db(db_path=DEFAULT_DB_PATH):
    conn = sqlite3.connect(db_path, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path=DEFAULT_DB_PATH):
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    os.makedirs(BACKUP_DIR, exist_ok=True)
    conn = get_db(db_path)
    with conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                display_name TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('admin', 'operator', 'viewer')),
                password_hash TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
                created_by TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                actor TEXT NOT NULL,
                actor_role TEXT NOT NULL,
                action TEXT NOT NULL,
                target TEXT,
                details TEXT,
                ip_addr TEXT
            );

            CREATE TABLE IF NOT EXISTS activity_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                actor TEXT NOT NULL,
                actor_role TEXT NOT NULL,
                action TEXT NOT NULL,
                corridor_or_target TEXT,
                details TEXT
            );

            CREATE TABLE IF NOT EXISTS uptime_checks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                target_name TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('UP', 'DEGRADED', 'DOWN')),
                http_status INTEGER,
                latency_ms REAL NOT NULL,
                details TEXT
            );

            CREATE TABLE IF NOT EXISTS backups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL UNIQUE,
                created_by TEXT NOT NULL,
                created_at TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                sha256 TEXT NOT NULL,
                verified_at TEXT,
                record_counts_json TEXT NOT NULL
            );
            """
        )

        # Optional environment-variable admin bootstrap (never hardcode passwords in source)
        env_pw = os.environ.get("THERMORAIL_ADMIN_PASSWORD", "").strip()
        env_user = os.environ.get("THERMORAIL_ADMIN_USER", "admin").strip() or "admin"
        admin_count = conn.execute("SELECT COUNT(*) FROM users WHERE role = 'admin'").fetchone()[0]
        if admin_count == 0 and len(env_pw) >= 8:
            now = utc_now_iso()
            conn.execute(
                """
                INSERT INTO users (username, display_name, role, password_hash, status, created_by, created_at)
                VALUES (?, ?, 'admin', ?, 'active', 'env_bootstrap', ?)
                """,
                (env_user, "System Administrator", hash_password(env_pw), now),
            )
            conn.execute(
                """
                INSERT INTO audit_logs (timestamp, actor, actor_role, action, target, details, ip_addr)
                VALUES (?, ?, 'admin', 'ADMIN_BOOTSTRAP', ?, 'Initialized admin account via environment variable', '127.0.0.1')
                """,
                (now, env_user, env_user),
            )
    conn.close()


def log_audit(conn, actor, actor_role, action, target="", details="", ip_addr="127.0.0.1"):
    conn.execute(
        """
        INSERT INTO audit_logs (timestamp, actor, actor_role, action, target, details, ip_addr)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (utc_now_iso(), actor, actor_role, action, target, details, ip_addr),
    )


def log_activity(conn, actor, actor_role, action, corridor_or_target="", details=""):
    conn.execute(
        """
        INSERT INTO activity_logs (timestamp, actor, actor_role, action, corridor_or_target, details)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (utc_now_iso(), actor, actor_role, action, corridor_or_target, details),
    )


def run_uptime_probes(conn, check_remote_api=True):
    """Runs live health/reachability checks on pipeline files, SQLite DB, and Open-Meteo."""
    now = utc_now_iso()
    results = []

    # 1. SQLite DB Integrity Check
    t0 = time.perf_counter()
    try:
        chk = conn.execute("PRAGMA quick_check;").fetchone()[0]
        lat_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        status = "UP" if chk == "ok" else "DEGRADED"
        results.append(("sqlite_ops_db", status, 200 if status == "UP" else 500, lat_ms, f"quick_check={chk}"))
    except Exception as exc:
        lat_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        results.append(("sqlite_ops_db", "DOWN", 500, lat_ms, str(exc)))

    # 2. Forecast JSON Feed Check
    fc_path = os.path.join(REPO_ROOT, "web", "public", "data", "forecast.json")
    t0 = time.perf_counter()
    try:
        with open(fc_path, "r", encoding="utf-8") as f:
            fc = json.load(f)
        lat_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        n_cells = len(fc.get("cells", {}))
        gen_at = fc.get("metadata", {}).get("generated_at", "unknown")
        status = "UP" if n_cells == 787 else "DEGRADED"
        results.append(("forecast_json_feed", status, 200, lat_ms, f"cells={n_cells}, generated_at={gen_at}"))
    except Exception as exc:
        lat_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        results.append(("forecast_json_feed", "DOWN", 404, lat_ms, str(exc)))

    # 3. Rail Network GeoJSON Asset Check
    gj_path = os.path.join(REPO_ROOT, "web", "public", "data", "pk_rail_heat_v2.geojson")
    t0 = time.perf_counter()
    try:
        size_mb = os.path.getsize(gj_path) / (1024 * 1024)
        lat_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        status = "UP" if size_mb > 1.0 else "DEGRADED"
        results.append(("rail_network_geojson", status, 200, lat_ms, f"size={size_mb:.2f} MB"))
    except Exception as exc:
        lat_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        results.append(("rail_network_geojson", "DOWN", 404, lat_ms, str(exc)))

    # 4. Open-Meteo Upstream API Reachability (lightweight 1-point 1-day probe)
    if check_remote_api:
        t0 = time.perf_counter()
        probe_url = (
            "https://api.open-meteo.com/v1/forecast"
            "?latitude=31.55&longitude=74.34&daily=temperature_2m_max&forecast_days=1&timezone=auto"
        )
        try:
            req = urllib.request.Request(probe_url, headers={"User-Agent": "Pakistan-ThermoRail-Uptime/1.0"})
            with urllib.request.urlopen(req, timeout=8) as resp:
                code = resp.getcode()
                lat_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                status = "UP" if code == 200 else "DEGRADED"
                results.append(("open_meteo_api", status, code, lat_ms, f"HTTP {code}"))
        except urllib.error.HTTPError as he:
            lat_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            status = "DEGRADED" if he.code == 429 else "DOWN"
            results.append(("open_meteo_api", status, he.code, lat_ms, f"HTTP {he.code}"))
        except Exception as exc:
            lat_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            results.append(("open_meteo_api", "DOWN", 0, lat_ms, str(exc)[:140]))

    with conn:
        for target_name, status, http_status, latency_ms, details in results:
            conn.execute(
                """
                INSERT INTO uptime_checks (timestamp, target_name, status, http_status, latency_ms, details)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (now, target_name, status, http_status, latency_ms, details),
            )

    return [
        {
            "timestamp": now,
            "target_name": r[0],
            "status": r[1],
            "http_status": r[2],
            "latency_ms": r[3],
            "details": r[4],
        }
        for r in results
    ]


def create_backup_snapshot(conn, actor_username, ip_addr="127.0.0.1"):
    """Exports users (with password hashes for restore), audit_logs, activity_logs, uptime_checks, and forecast metadata."""
    os.makedirs(BACKUP_DIR, exist_ok=True)
    ts_tag = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d_%H%M%SZ")
    filename = f"thermorail_backup_{ts_tag}_{secrets.token_hex(3)}.json"
    filepath = os.path.join(BACKUP_DIR, filename)

    users = [dict(r) for r in conn.execute("SELECT * FROM users ORDER BY id").fetchall()]
    audit_logs = [dict(r) for r in conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT 500").fetchall()]
    activity_logs = [dict(r) for r in conn.execute("SELECT * FROM activity_logs ORDER BY id DESC LIMIT 500").fetchall()]
    uptime_checks = [dict(r) for r in conn.execute("SELECT * FROM uptime_checks ORDER BY id DESC LIMIT 500").fetchall()]

    forecast_meta = {}
    fc_path = os.path.join(REPO_ROOT, "web", "public", "data", "forecast.json")
    if os.path.exists(fc_path):
        try:
            with open(fc_path, "r", encoding="utf-8") as f:
                forecast_meta = json.load(f).get("metadata", {})
        except Exception:
            forecast_meta = {}

    snapshot = {
        "schema_version": "thermorail_ops_backup_v1",
        "created_at": utc_now_iso(),
        "created_by": actor_username,
        "forecast_metadata": forecast_meta,
        "tables": {
            "users": users,
            "audit_logs": audit_logs,
            "activity_logs": activity_logs,
            "uptime_checks": uptime_checks,
        },
    }

    raw_bytes = json.dumps(snapshot, indent=2, ensure_ascii=False).encode("utf-8")
    sha256_hex = hashlib.sha256(raw_bytes).hexdigest()
    with open(filepath, "wb") as f:
        f.write(raw_bytes)

    counts = {
        "users": len(users),
        "audit_logs": len(audit_logs),
        "activity_logs": len(activity_logs),
        "uptime_checks": len(uptime_checks),
    }
    now = utc_now_iso()
    with conn:
        cur = conn.execute(
            """
            INSERT INTO backups (filename, created_by, created_at, size_bytes, sha256, verified_at, record_counts_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (filename, actor_username, now, len(raw_bytes), sha256_hex, now, json.dumps(counts)),
        )
        backup_id = cur.lastrowid
        log_audit(
            conn,
            actor_username,
            "admin",
            "BACKUP_CREATED",
            filename,
            f"size={len(raw_bytes)}B, sha256={sha256_hex[:12]}..., counts={counts}",
            ip_addr,
        )
    return {
        "id": backup_id,
        "filename": filename,
        "created_by": actor_username,
        "created_at": now,
        "size_bytes": len(raw_bytes),
        "sha256": sha256_hex,
        "verified_at": now,
        "record_counts": counts,
    }


def make_handler(db_path=DEFAULT_DB_PATH):
    class OpsAPIHandler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            # Concise server log
            print(f"[OPS-API] {self.address_string()} - {format % args}", flush=True)

        def _send_cors_headers(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

        def _send_json(self, status_code, payload):
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status_code)
            self._send_cors_headers()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _read_json_body(self):
            length = int(self.headers.get("Content-Length", "0") or "0")
            if length <= 0:
                return {}
            if length > 2 * 1024 * 1024:
                raise ValueError("Request body too large")
            raw = self.rfile.read(length)
            return json.loads(raw.decode("utf-8"))

        def _get_auth_user(self, conn):
            auth_hdr = self.headers.get("Authorization", "")
            if not auth_hdr.startswith("Bearer "):
                return None
            token = auth_hdr[7:].strip()
            if not token:
                return None
            row = conn.execute(
                """
                SELECT u.id, u.username, u.display_name, u.role, u.status, s.expires_at
                FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token = ?
                """,
                (token,),
            ).fetchone()
            if not row:
                return None
            if row["status"] != "active" or row["expires_at"] < utc_now_iso():
                return None
            return dict(row)

        def _client_ip(self):
            return self.client_address[0] if self.client_address else "127.0.0.1"

        def do_OPTIONS(self):
            self.send_response(204)
            self._send_cors_headers()
            self.end_headers()

        def do_GET(self):
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path.rstrip("/") or "/"
            qs = urllib.parse.parse_qs(parsed.query)
            conn = get_db(db_path)
            try:
                if path == "/api/health":
                    total_checks = conn.execute("SELECT COUNT(*) FROM uptime_checks").fetchone()[0]
                    up_checks = conn.execute("SELECT COUNT(*) FROM uptime_checks WHERE status = 'UP'").fetchone()[0]
                    uptime_pct = round((up_checks / total_checks) * 100.0, 2) if total_checks > 0 else 100.0
                    self._send_json(
                        200,
                        {
                            "status": "ok",
                            "timestamp": utc_now_iso(),
                            "database": "sqlite3",
                            "uptime_pct": uptime_pct,
                            "total_checks": total_checks,
                        },
                    )
                    return

                if path == "/api/auth/status":
                    admin_count = conn.execute("SELECT COUNT(*) FROM users WHERE role = 'admin'").fetchone()[0]
                    user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
                    self._send_json(
                        200,
                        {
                            "initialized": admin_count > 0,
                            "public_signup_enabled": False,
                            "total_users": user_count,
                        },
                    )
                    return

                if path == "/api/auth/me":
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Not authenticated"})
                        return
                    self._send_json(200, {"user": user})
                    return

                if path == "/api/users":
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Authentication required"})
                        return
                    if user["role"] != "admin":
                        self._send_json(403, {"error": "Admin privileges required"})
                        return
                    rows = conn.execute(
                        """
                        SELECT id, username, display_name, role, status, created_by, created_at
                        FROM users ORDER BY id ASC
                        """
                    ).fetchall()
                    self._send_json(200, {"users": [dict(r) for r in rows]})
                    return

                if path == "/api/audit-logs":
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Authentication required"})
                        return
                    if user["role"] != "admin":
                        self._send_json(403, {"error": "Admin privileges required for audit logs"})
                        return
                    action_f = (qs.get("action", [""])[0] or "").strip()
                    actor_f = (qs.get("actor", [""])[0] or "").strip()
                    limit = min(max(int(qs.get("limit", ["100"])[0] or "100"), 1), 500)

                    sql = "SELECT * FROM audit_logs WHERE 1=1"
                    params = []
                    if action_f:
                        sql += " AND action = ?"
                        params.append(action_f)
                    if actor_f:
                        sql += " AND actor LIKE ?"
                        params.append(f"%{actor_f}%")
                    sql += " ORDER BY id DESC LIMIT ?"
                    params.append(limit)
                    rows = conn.execute(sql, params).fetchall()
                    self._send_json(200, {"audit_logs": [dict(r) for r in rows]})
                    return

                if path == "/api/activity-logs":
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Authorized login required"})
                        return
                    action_f = (qs.get("action", [""])[0] or "").strip()
                    actor_f = (qs.get("actor", [""])[0] or "").strip()
                    limit = min(max(int(qs.get("limit", ["100"])[0] or "100"), 1), 500)

                    sql = "SELECT * FROM activity_logs WHERE 1=1"
                    params = []
                    if action_f:
                        sql += " AND action = ?"
                        params.append(action_f)
                    if actor_f:
                        sql += " AND actor LIKE ?"
                        params.append(f"%{actor_f}%")
                    sql += " ORDER BY id DESC LIMIT ?"
                    params.append(limit)
                    rows = conn.execute(sql, params).fetchall()
                    self._send_json(200, {"activity_logs": [dict(r) for r in rows]})
                    return

                if path == "/api/uptime":
                    total = conn.execute("SELECT COUNT(*) FROM uptime_checks").fetchone()[0]
                    up = conn.execute("SELECT COUNT(*) FROM uptime_checks WHERE status = 'UP'").fetchone()[0]
                    avg_lat = conn.execute("SELECT AVG(latency_ms) FROM uptime_checks").fetchone()[0]
                    recent = [
                        dict(r)
                        for r in conn.execute("SELECT * FROM uptime_checks ORDER BY id DESC LIMIT 40").fetchall()
                    ]
                    # Per-target summary
                    targets = [
                        dict(r)
                        for r in conn.execute(
                            """
                            SELECT target_name,
                                   COUNT(*) AS total_checks,
                                   SUM(CASE WHEN status = 'UP' THEN 1 ELSE 0 END) AS up_checks,
                                   ROUND(AVG(latency_ms), 2) AS avg_latency_ms,
                                   MAX(timestamp) AS last_checked
                            FROM uptime_checks
                            GROUP BY target_name
                            ORDER BY target_name
                            """
                        ).fetchall()
                    ]
                    self._send_json(
                        200,
                        {
                            "uptime_pct": round((up / total) * 100.0, 2) if total > 0 else 100.0,
                            "total_checks": total,
                            "avg_latency_ms": round(avg_lat, 2) if avg_lat is not None else 0.0,
                            "targets": targets,
                            "recent_checks": recent,
                        },
                    )
                    return

                if path == "/api/backups":
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Authorized login required"})
                        return
                    rows = conn.execute("SELECT * FROM backups ORDER BY id DESC LIMIT 50").fetchall()
                    items = []
                    for r in rows:
                        d = dict(r)
                        d["record_counts"] = json.loads(d.pop("record_counts_json", "{}"))
                        d["exists_on_disk"] = os.path.exists(os.path.join(BACKUP_DIR, d["filename"]))
                        items.append(d)
                    self._send_json(200, {"backups": items})
                    return

                if path.startswith("/api/backups/") and path.endswith("/download"):
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Authorized login required"})
                        return
                    bid = int(path.split("/")[3])
                    row = conn.execute("SELECT * FROM backups WHERE id = ?", (bid,)).fetchone()
                    if not row:
                        self._send_json(404, {"error": "Backup not found"})
                        return
                    fpath = os.path.join(BACKUP_DIR, row["filename"])
                    if not os.path.exists(fpath):
                        self._send_json(404, {"error": "Backup file missing on disk"})
                        return
                    with open(fpath, "rb") as f:
                        raw = f.read()
                    with conn:
                        log_activity(conn, user["username"], user["role"], "BACKUP_EXPORT", row["filename"], f"backup_id={bid}")
                    self.send_response(200)
                    self._send_cors_headers()
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self.send_header("Content-Disposition", f'attachment; filename="{row["filename"]}"')
                    self.send_header("Content-Length", str(len(raw)))
                    self.end_headers()
                    self.wfile.write(raw)
                    return

                self._send_json(404, {"error": f"Unknown endpoint: {path}"})
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            finally:
                conn.close()

        def do_POST(self):
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path.rstrip("/") or "/"
            conn = get_db(db_path)
            ip = self._client_ip()
            try:
                body = self._read_json_body()

                # First-time Admin Bootstrap ONLY (permanently disabled once an admin exists)
                if path == "/api/auth/bootstrap":
                    admin_count = conn.execute("SELECT COUNT(*) FROM users WHERE role = 'admin'").fetchone()[0]
                    if admin_count > 0:
                        self._send_json(403, {"error": "Admin already initialized. Public registration is disabled."})
                        return
                    username = str(body.get("username", "admin")).strip()
                    display_name = str(body.get("display_name", "System Administrator")).strip() or "System Administrator"
                    password = str(body.get("password", ""))
                    if len(username) < 3 or len(password) < 8:
                        self._send_json(400, {"error": "Username (>=3 chars) and password (>=8 chars) required."})
                        return
                    now = utc_now_iso()
                    with conn:
                        cur = conn.execute(
                            """
                            INSERT INTO users (username, display_name, role, password_hash, status, created_by, created_at)
                            VALUES (?, ?, 'admin', ?, 'active', 'initial_bootstrap', ?)
                            """,
                            (username, display_name, hash_password(password), now),
                        )
                        uid = cur.lastrowid
                        token = secrets.token_urlsafe(32)
                        exp = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=SESSION_TTL_HOURS)).strftime("%Y-%m-%dT%H:%M:%SZ")
                        conn.execute(
                            "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                            (token, uid, now, exp),
                        )
                        log_audit(conn, username, "admin", "ADMIN_BOOTSTRAP", username, "First-time admin account initialized", ip)
                    self._send_json(
                        201,
                        {
                            "token": token,
                            "user": {"id": uid, "username": username, "display_name": display_name, "role": "admin", "status": "active"},
                        },
                    )
                    return

                if path == "/api/auth/login":
                    username = str(body.get("username", "")).strip()
                    password = str(body.get("password", ""))
                    row = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
                    if not row or not verify_password(password, row["password_hash"]):
                        with conn:
                            log_audit(conn, username or "unknown", "anonymous", "LOGIN_FAILED", username, "Invalid credentials", ip)
                        self._send_json(401, {"error": "Invalid username or password"})
                        return
                    if row["status"] != "active":
                        with conn:
                            log_audit(conn, row["username"], row["role"], "LOGIN_BLOCKED", row["username"], "Account suspended", ip)
                        self._send_json(403, {"error": "Account is suspended. Contact administrator."})
                        return
                    token = secrets.token_urlsafe(32)
                    now = utc_now_iso()
                    exp = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=SESSION_TTL_HOURS)).strftime("%Y-%m-%dT%H:%M:%SZ")
                    with conn:
                        conn.execute(
                            "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                            (token, row["id"], now, exp),
                        )
                        log_audit(conn, row["username"], row["role"], "LOGIN_SUCCESS", row["username"], "Session issued", ip)
                    self._send_json(
                        200,
                        {
                            "token": token,
                            "user": {
                                "id": row["id"],
                                "username": row["username"],
                                "display_name": row["display_name"],
                                "role": row["role"],
                                "status": row["status"],
                            },
                        },
                    )
                    return

                if path == "/api/auth/logout":
                    auth_hdr = self.headers.get("Authorization", "")
                    token = auth_hdr[7:].strip() if auth_hdr.startswith("Bearer ") else ""
                    user = self._get_auth_user(conn)
                    with conn:
                        if token:
                            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                        if user:
                            log_audit(conn, user["username"], user["role"], "LOGOUT", user["username"], "Session revoked", ip)
                    self._send_json(200, {"ok": True})
                    return

                # Admin-Only User Provisioning (NO public sign-up)
                if path == "/api/users":
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Authentication required"})
                        return
                    if user["role"] != "admin":
                        self._send_json(403, {"error": "Only Admin can provision authorized accounts"})
                        return
                    username = str(body.get("username", "")).strip()
                    display_name = str(body.get("display_name", "")).strip() or username
                    role = str(body.get("role", "operator")).strip().lower()
                    password = str(body.get("password", ""))
                    if len(username) < 3 or len(password) < 8 or role not in ALLOWED_ROLES:
                        self._send_json(400, {"error": "Valid username (>=3), password (>=8), and role (admin|operator|viewer) required."})
                        return
                    now = utc_now_iso()
                    try:
                        with conn:
                            cur = conn.execute(
                                """
                                INSERT INTO users (username, display_name, role, password_hash, status, created_by, created_at)
                                VALUES (?, ?, ?, ?, 'active', ?, ?)
                                """,
                                (username, display_name, role, hash_password(password), user["username"], now),
                            )
                            new_id = cur.lastrowid
                            log_audit(
                                conn,
                                user["username"],
                                user["role"],
                                "USER_PROVISIONED",
                                username,
                                f"role={role}, display_name={display_name}",
                                ip,
                            )
                        self._send_json(
                            201,
                            {
                                "user": {
                                    "id": new_id,
                                    "username": username,
                                    "display_name": display_name,
                                    "role": role,
                                    "status": "active",
                                    "created_by": user["username"],
                                    "created_at": now,
                                }
                            },
                        )
                    except sqlite3.IntegrityError:
                        self._send_json(409, {"error": f"Username '{username}' already exists"})
                    return

                # Authorized User Activity Log Write
                if path == "/api/activity-logs":
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Authorized login required"})
                        return
                    action = str(body.get("action", "")).strip()[:64]
                    target = str(body.get("corridor_or_target", "")).strip()[:120]
                    details = str(body.get("details", "")).strip()[:300]
                    if not action:
                        self._send_json(400, {"error": "action is required"})
                        return
                    with conn:
                        log_activity(conn, user["username"], user["role"], action, target, details)
                    self._send_json(201, {"ok": True})
                    return

                # Run Live Uptime Probes
                if path == "/api/uptime/check":
                    user = self._get_auth_user(conn)
                    check_remote = bool(body.get("check_remote_api", True))
                    checks = run_uptime_probes(conn, check_remote_api=check_remote)
                    if user:
                        with conn:
                            log_activity(conn, user["username"], user["role"], "UPTIME_CHECK", "all_endpoints", f"probes={len(checks)}")
                    self._send_json(200, {"checks": checks})
                    return

                # Create Backup Snapshot (Admin only)
                if path == "/api/backups":
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Authentication required"})
                        return
                    if user["role"] != "admin":
                        self._send_json(403, {"error": "Only Admin can create backup snapshots"})
                        return
                    snap = create_backup_snapshot(conn, user["username"], ip)
                    self._send_json(201, {"backup": snap})
                    return

                # Verify Backup SHA-256
                if path.startswith("/api/backups/") and path.endswith("/verify"):
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Authentication required"})
                        return
                    bid = int(path.split("/")[3])
                    row = conn.execute("SELECT * FROM backups WHERE id = ?", (bid,)).fetchone()
                    if not row:
                        self._send_json(404, {"error": "Backup not found"})
                        return
                    fpath = os.path.join(BACKUP_DIR, row["filename"])
                    if not os.path.exists(fpath):
                        self._send_json(404, {"error": "Backup file missing on disk"})
                        return
                    with open(fpath, "rb") as f:
                        actual_sha = hashlib.sha256(f.read()).hexdigest()
                    valid = hmac.compare_digest(actual_sha, row["sha256"])
                    now = utc_now_iso()
                    with conn:
                        if valid:
                            conn.execute("UPDATE backups SET verified_at = ? WHERE id = ?", (now, bid))
                        log_audit(conn, user["username"], user["role"], "BACKUP_VERIFIED", row["filename"], f"valid={valid}", ip)
                    self._send_json(200, {"id": bid, "filename": row["filename"], "valid": valid, "verified_at": now})
                    return

                # Restore Backup Users/Snapshot (Admin only)
                if path.startswith("/api/backups/") and path.endswith("/restore"):
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Authentication required"})
                        return
                    if user["role"] != "admin":
                        self._send_json(403, {"error": "Only Admin can restore backup snapshots"})
                        return
                    bid = int(path.split("/")[3])
                    row = conn.execute("SELECT * FROM backups WHERE id = ?", (bid,)).fetchone()
                    if not row:
                        self._send_json(404, {"error": "Backup not found"})
                        return
                    fpath = os.path.join(BACKUP_DIR, row["filename"])
                    if not os.path.exists(fpath):
                        self._send_json(404, {"error": "Backup file missing on disk"})
                        return
                    with open(fpath, "rb") as f:
                        raw = f.read()
                    if not hmac.compare_digest(hashlib.sha256(raw).hexdigest(), row["sha256"]):
                        self._send_json(400, {"error": "Backup checksum mismatch; restore aborted"})
                        return
                    snap = json.loads(raw.decode("utf-8"))
                    restored_users = 0
                    with conn:
                        for u in snap.get("tables", {}).get("users", []):
                            conn.execute(
                                """
                                INSERT OR IGNORE INTO users (username, display_name, role, password_hash, status, created_by, created_at)
                                VALUES (?, ?, ?, ?, ?, ?, ?)
                                """,
                                (u["username"], u["display_name"], u["role"], u["password_hash"], u["status"], u["created_by"], u["created_at"]),
                            )
                            restored_users += 1
                        log_audit(
                            conn,
                            user["username"],
                            user["role"],
                            "BACKUP_RESTORED",
                            row["filename"],
                            f"verified_and_reconciled_users={restored_users}",
                            ip,
                        )
                    self._send_json(200, {"ok": True, "filename": row["filename"], "reconciled_users": restored_users})
                    return

                if path == "/api/forecast/refresh":
                    if ip not in ("127.0.0.1", "::1", "localhost"):
                        self._send_json(403, {"error": "Forecast refresh endpoint is restricted to local loopback"})
                        return
                    script_path = ROOT_DIR / "scripts" / "fetch_hybrid_forecast.py"
                    if not script_path.exists():
                        self._send_json(500, {"error": "scripts/fetch_hybrid_forecast.py not found"})
                        return
                    proc = subprocess.run(
                        [sys.executable, "-u", str(script_path)],
                        cwd=str(ROOT_DIR),
                        capture_output=True,
                        text=True,
                        timeout=180,
                    )
                    if proc.returncode != 0:
                        self._send_json(
                            502,
                            {
                                "ok": False,
                                "error": "Forecast pipeline returned non-zero status; existing cache preserved.",
                                "returncode": proc.returncode,
                                "stderr_tail": (proc.stderr or "")[-400:],
                            },
                        )
                        return
                    fc_path = ROOT_DIR / "forecast.json"
                    meta = {}
                    cell_count = 0
                    if fc_path.exists():
                        fc_data = json.loads(fc_path.read_text(encoding="utf-8"))
                        meta = fc_data.get("metadata", {})
                        cell_count = len(fc_data.get("cells", {}))
                    user = self._get_auth_user(conn)
                    if user:
                        with conn:
                            log_activity(
                                conn,
                                user["username"],
                                user["role"],
                                "FORECAST_PIPELINE_REFRESH",
                                "forecast.json",
                                f"generated_at={meta.get('generated_at', '')}, cells={cell_count}",
                                ip,
                            )
                    self._send_json(
                        200,
                        {
                            "ok": True,
                            "generated_at": meta.get("generated_at"),
                            "cell_count": cell_count,
                        },
                    )
                    return

                self._send_json(404, {"error": f"Unknown endpoint: {path}"})
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            finally:
                conn.close()

        def do_PATCH(self):
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path.rstrip("/") or "/"
            conn = get_db(db_path)
            ip = self._client_ip()
            try:
                body = self._read_json_body()
                if path.startswith("/api/users/") and path.endswith("/status"):
                    user = self._get_auth_user(conn)
                    if not user:
                        self._send_json(401, {"error": "Authentication required"})
                        return
                    if user["role"] != "admin":
                        self._send_json(403, {"error": "Only Admin can modify account status"})
                        return
                    uid = int(path.split("/")[3])
                    new_status = str(body.get("status", "")).strip().lower()
                    if new_status not in ALLOWED_STATUSES:
                        self._send_json(400, {"error": "status must be 'active' or 'suspended'"})
                        return
                    target = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
                    if not target:
                        self._send_json(404, {"error": "User not found"})
                        return
                    if target["id"] == user["id"] and new_status == "suspended":
                        self._send_json(400, {"error": "Admin cannot suspend their own active session"})
                        return
                    with conn:
                        conn.execute("UPDATE users SET status = ? WHERE id = ?", (new_status, uid))
                        if new_status == "suspended":
                            conn.execute("DELETE FROM sessions WHERE user_id = ?", (uid,))
                        log_audit(
                            conn,
                            user["username"],
                            user["role"],
                            "USER_STATUS_CHANGED",
                            target["username"],
                            f"{target['status']} -> {new_status}",
                            ip,
                        )
                    self._send_json(200, {"id": uid, "username": target["username"], "status": new_status})
                    return

                self._send_json(404, {"error": f"Unknown endpoint: {path}"})
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            finally:
                conn.close()

    return OpsAPIHandler


def main():
    parser = argparse.ArgumentParser(description="Pakistan-ThermoRail-Engine Operational Governance Backend")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument("--db", default=DEFAULT_DB_PATH)
    args = parser.parse_args()

    init_db(args.db)
    # Seed initial local uptime check on startup (fast local probes)
    conn = get_db(args.db)
    try:
        if conn.execute("SELECT COUNT(*) FROM uptime_checks").fetchone()[0] == 0:
            run_uptime_probes(conn, check_remote_api=False)
    finally:
        conn.close()

    server = ThreadingHTTPServer((args.host, args.port), make_handler(args.db))
    print(f"ThermoRail Ops Backend listening on http://{args.host}:{args.port} (SQLite: {args.db})", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down ThermoRail Ops Backend...")
        server.server_close()


if __name__ == "__main__":
    main()
