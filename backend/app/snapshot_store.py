import sqlite3
from datetime import datetime, timezone
from pathlib import Path

DB_PATH = Path(__file__).resolve().parents[1] / "usage.db"


def initialize() -> None:
    with sqlite3.connect(DB_PATH) as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS vm_network_snapshots (
                vm_id TEXT NOT NULL,
                captured_at TEXT NOT NULL,
                upload_kib_s REAL NOT NULL DEFAULT 0,
                download_kib_s REAL NOT NULL DEFAULT 0
            )
        """)
        db.execute("CREATE INDEX IF NOT EXISTS idx_vm_snapshots_time ON vm_network_snapshots(captured_at)")


def save(vms: list[dict]) -> None:
    captured_at = datetime.now(timezone.utc).isoformat()
    with sqlite3.connect(DB_PATH) as db:
        db.executemany(
            "INSERT INTO vm_network_snapshots VALUES (?, ?, ?, ?)",
            [
                (vm.get("id"), captured_at, float(vm.get("networkkbswrite") or 0), float(vm.get("networkkbsread") or 0))
                for vm in vms
                if vm.get("id")
            ],
        )


def totals(vm_ids: list[str], start: str, end: str) -> dict[str, dict[str, float]]:
    if not vm_ids:
        return {}
    placeholders = ",".join("?" for _ in vm_ids)
    with sqlite3.connect(DB_PATH) as db:
        rows = db.execute(
            f"SELECT vm_id, captured_at, upload_kib_s, download_kib_s FROM vm_network_snapshots "
            f"WHERE vm_id IN ({placeholders}) AND captured_at BETWEEN ? AND ? ORDER BY vm_id, captured_at",
            [*vm_ids, start, end],
        ).fetchall()

    result = {vm_id: {"upload": 0.0, "download": 0.0, "samples": 0} for vm_id in vm_ids}
    previous = {}
    for vm_id, captured_at, upload, download in rows:
        result[vm_id]["samples"] += 1
        if vm_id in previous:
            seconds = max(0, (datetime.fromisoformat(captured_at) - previous[vm_id][0]).total_seconds())
            result[vm_id]["upload"] += previous[vm_id][1] * seconds / (1024 * 1024)
            result[vm_id]["download"] += previous[vm_id][2] * seconds / (1024 * 1024)
        previous[vm_id] = (datetime.fromisoformat(captured_at), upload, download)
    return result
