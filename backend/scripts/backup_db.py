#!/usr/bin/env python3
"""
GeoHub Database Backup & Restore Verification Tool.
Exports all 24 SQLAlchemy tables to a timestamped JSON archive with SHA-256 checksum
and optionally verifies round-trip restore into an isolated temporary SQLite database.

Usage:
  python backend/scripts/backup_db.py
  python backend/scripts/backup_db.py --output backups/geohub_backup.json --verify-restore
"""

import argparse
import hashlib
import json
import os
import sys
import tempfile
from datetime import date, datetime
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import create_engine, inspect  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

import models  # noqa: E402
from database import Base, engine  # noqa: E402


def _json_default(value):
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return str(value)


def export_backup(output_path: Path) -> dict:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())

    tables_data: dict[str, list[dict]] = {}
    row_counts: dict[str, int] = {}

    with engine.connect() as conn:
        for table in Base.metadata.sorted_tables:
            if table.name not in existing_tables:
                tables_data[table.name] = []
                row_counts[table.name] = 0
                continue
            rows = conn.execute(table.select()).mappings().all()
            tables_data[table.name] = [dict(r) for r in rows]
            row_counts[table.name] = len(rows)

    payload = {
        "created_at": datetime.utcnow().isoformat(),
        "source_dialect": engine.dialect.name,
        "table_count": len(tables_data),
        "row_counts": row_counts,
        "tables": tables_data,
    }
    raw_bytes = json.dumps(payload, indent=2, default=_json_default).encode("utf-8")
    checksum = hashlib.sha256(raw_bytes).hexdigest().upper()
    envelope = {
        "sha256": checksum,
        "payload": payload,
    }
    output_path.write_text(json.dumps(envelope, indent=2, default=_json_default), encoding="utf-8")
    print(f"[Backup] Wrote {output_path} ({len(tables_data)} tables, SHA-256={checksum[:16]}...)")
    return envelope


def verify_restore(backup_path: Path) -> None:
    envelope = json.loads(backup_path.read_text(encoding="utf-8"))
    payload = envelope["payload"]
    expected_sha = envelope["sha256"]
    actual_sha = hashlib.sha256(json.dumps(payload, indent=2, default=_json_default).encode("utf-8")).hexdigest().upper()
    if actual_sha != expected_sha:
        raise RuntimeError(f"Backup checksum mismatch! expected={expected_sha} actual={actual_sha}")

    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as tf:
        tmp_db_path = tf.name
    try:
        restore_engine = create_engine(f"sqlite:///{tmp_db_path}", connect_args={"check_same_thread": False})
        Base.metadata.create_all(bind=restore_engine)
        table_map = {t.name: t for t in Base.metadata.sorted_tables}

        with restore_engine.begin() as conn:
            for tname, rows in payload["tables"].items():
                if not rows or tname not in table_map:
                    continue
                table = table_map[tname]
                # Coerce ISO strings back to datetime for SQLite DateTime columns
                coerced_rows = []
                for row in rows:
                    item = dict(row)
                    for col in table.columns:
                        if col.name in item and isinstance(item[col.name], str) and col.type.__class__.__name__ == "DateTime":
                            try:
                                item[col.name] = datetime.fromisoformat(item[col.name].replace("Z", "+00:00"))
                            except ValueError:
                                pass
                    coerced_rows.append(item)
                conn.execute(table.insert(), coerced_rows)

        # Verify restored row counts match backup manifest
        with restore_engine.connect() as conn:
            for tname, expected_count in payload["row_counts"].items():
                if tname not in table_map:
                    continue
                restored_count = len(conn.execute(table_map[tname].select()).fetchall())
                if restored_count != expected_count:
                    raise RuntimeError(f"Row count mismatch on {tname}: expected {expected_count}, got {restored_count}")
        restore_engine.dispose()
        print(f"[Backup Verify] Checksum OK and restore verified across {len(payload['row_counts'])} tables.")
    finally:
        if os.path.exists(tmp_db_path):
            os.remove(tmp_db_path)


def main():
    parser = argparse.ArgumentParser(description="GeoHub JSON Backup & Restore Verification")
    parser.add_argument("--output", type=str, default=None, help="Output backup JSON path")
    parser.add_argument("--verify-restore", action="store_true", help="Verify checksum and restore into throwaway SQLite DB")
    args = parser.parse_args()

    ts = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    if args.output:
        out_path = Path(args.output)
        export_backup(out_path)
        if args.verify_restore:
            verify_restore(out_path)
    else:
        with tempfile.TemporaryDirectory() as td:
            default_out = BACKEND_DIR / "backups" / f"geohub_backup_{ts}.json"
            if args.verify_restore and not os.getenv("PERSIST_BACKUP"):
                out_path = Path(td) / f"geohub_backup_{ts}.json"
            else:
                out_path = default_out
            export_backup(out_path)
            if args.verify_restore:
                verify_restore(out_path)


if __name__ == "__main__":
    main()
