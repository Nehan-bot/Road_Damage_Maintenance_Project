"""Database helpers for inspections, review decisions and complaints."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import func, inspect, select, text

from backend.storage import (
    Base,
    Complaint,
    DATABASE_URL,
    Inspection,
    PROJECT_ROOT,
    SessionLocal,
    engine,
)

LEGACY_COMPLAINT_DB = Path(
    __import__("os").getenv(
        "LEGACY_COMPLAINT_DB",
        str(PROJECT_ROOT / "backend" / "complaints.db"),
    )
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _json(value):
    try:
        return json.loads(value) if value else None
    except (TypeError, json.JSONDecodeError):
        return None


def _upgrade_existing_schema() -> None:
    """Add the human-review columns to existing SQLite/Postgres tables."""
    additions = {
        "inspections": {
            "owner_uid": "VARCHAR(128)",
            "review_status": "VARCHAR(24) NOT NULL DEFAULT 'pending'",
            "human_priority": "VARCHAR(32)",
            "human_damage_types_json": "TEXT",
            "review_note": "TEXT",
            "reviewed_by": "VARCHAR(320)",
            "reviewed_at": "VARCHAR(40)",
        },
        "complaints": {
            "owner_uid": "VARCHAR(128)",
            "review_status": "VARCHAR(24) NOT NULL DEFAULT 'pending'",
            "human_damage_type": "VARCHAR(64)",
            "human_urgency": "VARCHAR(24)",
            "review_note": "TEXT",
            "reviewed_by": "VARCHAR(320)",
            "reviewed_at": "VARCHAR(40)",
        },
    }

    table_names = set(inspect(engine).get_table_names())
    with engine.begin() as connection:
        for table_name, columns in additions.items():
            if table_name not in table_names:
                continue
            existing = {
                column["name"]
                for column in inspect(connection).get_columns(table_name)
            }
            for column_name, column_type in columns.items():
                if column_name not in existing:
                    connection.exec_driver_sql(
                        f'ALTER TABLE "{table_name}" '
                        f'ADD COLUMN "{column_name}" {column_type}'
                    )
        for table_name in ("inspections", "complaints"):
            if table_name in table_names:
                connection.exec_driver_sql(
                    f'CREATE INDEX IF NOT EXISTS "ix_{table_name}_owner_uid" '
                    f'ON "{table_name}" ("owner_uid")'
                )


def _import_legacy_complaints() -> None:
    """Copy legacy complaint rows once; keep the original SQLite file intact."""
    if not LEGACY_COMPLAINT_DB.is_file():
        return

    with SessionLocal() as session:
        if session.scalar(select(Complaint.id).limit(1)) is not None:
            return

        try:
            with sqlite3.connect(LEGACY_COMPLAINT_DB) as legacy:
                legacy.row_factory = sqlite3.Row
                columns = {
                    row["name"]
                    for row in legacy.execute("PRAGMA table_info(complaints)")
                }
                if not columns:
                    return
                rows = legacy.execute("SELECT * FROM complaints ORDER BY id").fetchall()
        except sqlite3.Error:
            return

        for row in rows:
            item = dict(row)
            session.add(
                Complaint(
                    id=item.get("id"),
                    complaint_text=item.get("complaint_text", ""),
                    damage_type=item.get("damage_type", "other"),
                    urgency=item.get("urgency", "Medium"),
                    location_text=item.get("location_text"),
                    summary=item.get("summary", "Imported legacy complaint"),
                    created_at=item.get("created_at") or _now(),
                    damage_confidence=item.get("damage_confidence"),
                    urgency_confidence=item.get("urgency_confidence"),
                    nlp_model=item.get("nlp_model"),
                    review_status=item.get("review_status") or "pending",
                    human_damage_type=item.get("human_damage_type"),
                    human_urgency=item.get("human_urgency"),
                    review_note=item.get("review_note"),
                    reviewed_by=item.get("reviewed_by"),
                    reviewed_at=item.get("reviewed_at"),
                )
            )
        session.commit()
        if rows and session.bind and session.bind.dialect.name == "postgresql":
            session.execute(
                text(
                    "SELECT setval(pg_get_serial_sequence('complaints', 'id'), "
                    "COALESCE((SELECT MAX(id) FROM complaints), 1), true)"
                )
            )
            session.commit()


def init_db() -> None:
    """Create tables, upgrade old local schemas and import old complaints."""
    Base.metadata.create_all(bind=engine)
    _upgrade_existing_schema()
    _import_legacy_complaints()


def save_inspection(
    filename,
    image_width,
    image_height,
    detections,
    image_path=None,
    priority=None,
    priority_confidence=None,
    priority_probabilities=None,
    latitude=None,
    longitude=None,
    owner_uid=None,
):
    owner_uid = str(owner_uid or "").strip()
    if not owner_uid:
        raise ValueError("A signed-in Firebase user is required to save an inspection.")
    if (latitude is None) != (longitude is None):
        raise ValueError("Latitude and longitude must be provided together.")

    if latitude is not None:
        latitude = float(latitude)
        longitude = float(longitude)
        if not (-90 <= latitude <= 90):
            raise ValueError("Latitude must be between -90 and 90.")
        if not (-180 <= longitude <= 180):
            raise ValueError("Longitude must be between -180 and 180.")

    with SessionLocal() as session:
        record = Inspection(
            owner_uid=owner_uid,
            filename=(filename or "uploaded_image")[:512],
            created_at=_now(),
            image_width=int(image_width),
            image_height=int(image_height),
            detection_count=len(detections),
            detections_json=json.dumps(detections),
            image_path=image_path,
            priority=priority,
            priority_confidence=priority_confidence,
            priority_probabilities_json=(
                json.dumps(priority_probabilities)
                if priority_probabilities is not None
                else None
            ),
            latitude=latitude,
            longitude=longitude,
            review_status="pending",
        )
        session.add(record)
        session.commit()
        session.refresh(record)
        return {
            "id": record.id,
            "created_at": record.created_at,
            "priority": record.priority,
            "priority_confidence": record.priority_confidence,
            "priority_probabilities": priority_probabilities,
            "latitude": record.latitude,
            "longitude": record.longitude,
            "review_status": record.review_status,
        }


def _inspection_summary(record: Inspection) -> dict:
    detections = _json(record.detections_json) or []
    return {
        "id": record.id,
        "filename": record.filename,
        "created_at": record.created_at,
        "image_width": record.image_width,
        "image_height": record.image_height,
        "detection_count": record.detection_count,
        "priority": record.priority,
        "priority_confidence": record.priority_confidence,
        "latitude": record.latitude,
        "longitude": record.longitude,
        "review_status": record.review_status or "pending",
        "human_priority": record.human_priority,
        "detections": [
            {
                "class_name": detection.get("class_name", "unknown"),
                "confidence": detection.get("confidence", 0.0),
            }
            for detection in detections
        ],
    }


def list_inspections(owner_uid, limit=500, offset=0):
    limit = max(1, min(int(limit), 500))
    offset = max(0, int(offset))
    with SessionLocal() as session:
        records = session.scalars(
            select(Inspection)
            .where(Inspection.owner_uid == owner_uid)
            .order_by(Inspection.id.desc())
            .offset(offset)
            .limit(limit)
        ).all()
        return [_inspection_summary(record) for record in records]


def get_inspection(inspection_id, owner_uid):
    with SessionLocal() as session:
        record = session.scalar(
            select(Inspection).where(
                Inspection.id == inspection_id,
                Inspection.owner_uid == owner_uid,
            )
        )
        if record is None:
            return None

        result = _inspection_summary(record)
        result.update(
            {
                "detections": _json(record.detections_json) or [],
                "image_path": record.image_path,
                "priority_probabilities": _json(
                    record.priority_probabilities_json
                ),
                "human_damage_types": _json(
                    record.human_damage_types_json
                ) or [],
                "review_note": record.review_note,
                "reviewed_by": record.reviewed_by,
                "reviewed_at": record.reviewed_at,
            }
        )
        return result


def review_inspection(
    inspection_id,
    *,
    decision,
    human_priority=None,
    human_damage_types=None,
    note=None,
    reviewer=None,
    owner_uid=None,
):
    if decision not in {"confirmed", "corrected", "needs_follow_up"}:
        raise ValueError("Unsupported human review decision.")

    with SessionLocal() as session:
        record = session.scalar(
            select(Inspection).where(
                Inspection.id == inspection_id,
                Inspection.owner_uid == owner_uid,
            )
        )
        if record is None:
            return None
        record.review_status = decision
        record.human_priority = human_priority
        record.human_damage_types_json = json.dumps(
            human_damage_types or []
        )
        record.review_note = (note or "").strip()[:2000] or None
        record.reviewed_by = reviewer
        record.reviewed_at = _now()
        session.commit()

    return get_inspection(inspection_id, owner_uid)


def list_shared_map_inspections(limit=2000):
    """Return location and damage summaries for the shared maintenance map."""
    limit = max(1, min(int(limit), 5000))
    with SessionLocal() as session:
        records = session.scalars(
            select(Inspection)
            .order_by(Inspection.id.desc())
            .limit(limit)
        ).all()
        return [
            {
                "id": record.id,
                "filename": "Shared road maintenance report",
                "created_at": record.created_at,
                "detection_count": record.detection_count,
                "priority": record.human_priority or record.priority,
                "latitude": record.latitude,
                "longitude": record.longitude,
                "detections": [
                    {
                        "class_name": item.get("class_name", "unknown"),
                        "confidence": item.get("confidence", 0.0),
                    }
                    for item in (_json(record.detections_json) or [])
                ],
            }
            for record in records
        ]


def get_global_user_interaction_stats() -> dict:
    """Aggregate participation counts without exposing another user's rows."""
    with SessionLocal() as session:
        inspection_users = set(
            session.scalars(
                select(Inspection.owner_uid).where(Inspection.owner_uid.is_not(None)).distinct()
            ).all()
        )
        complaint_users = set(
            session.scalars(
                select(Complaint.owner_uid).where(Complaint.owner_uid.is_not(None)).distinct()
            ).all()
        )
        inspections = session.scalar(select(func.count()).select_from(Inspection)) or 0
        complaints = session.scalar(select(func.count()).select_from(Complaint)) or 0
    return {
        "participating_users": len(inspection_users | complaint_users),
        "inspection_interactions": int(inspections),
        "complaint_interactions": int(complaints),
        "total_interactions": int(inspections + complaints),
    }


def get_dashboard_summary(owner_uid: str) -> dict:
    """Return dashboard aggregates and recent rows without per-row API calls."""
    with SessionLocal() as session:
        owner_filter = Inspection.owner_uid == owner_uid
        total_inspections = session.scalar(select(func.count()).select_from(Inspection).where(owner_filter)) or 0
        total_detections = session.scalar(select(func.coalesce(func.sum(Inspection.detection_count), 0)).where(owner_filter)) or 0
        grouped = session.execute(
            select(Inspection.priority, Inspection.review_status, func.count())
            .where(owner_filter)
            .group_by(Inspection.priority, Inspection.review_status)
        ).all()
        detection_rows = session.execute(
            select(Inspection.detections_json).where(owner_filter).order_by(Inspection.id.desc())
        )
        recent = session.scalars(
            select(Inspection).where(owner_filter).order_by(Inspection.id.desc()).limit(8)
        ).all()

    class_counts = {
        "longitudinal crack": 0,
        "transverse crack": 0,
        "alligator crack": 0,
        "pothole": 0,
    }
    priority_counts = {"High": 0, "Medium": 0, "Low": 0}
    review_counts = {
        "pending": 0,
        "confirmed": 0,
        "corrected": 0,
        "needs_follow_up": 0,
    }
    for priority, status, count in grouped:
        normalized_priority = (priority or "").capitalize()
        if normalized_priority in priority_counts:
            priority_counts[normalized_priority] += count
        review_status = status or "pending"
        if review_status in review_counts:
            review_counts[review_status] += count

    for (detections_json,) in detection_rows:
        for detection in _json(detections_json) or []:
            name = str(detection.get("class_name", "")).lower()
            if name in class_counts:
                class_counts[name] += 1

    return {
        "total_inspections": total_inspections,
        "total_detections": int(total_detections),
        "priority_counts": priority_counts,
        "class_counts": class_counts,
        "review_counts": review_counts,
        "recent_inspections": [_inspection_summary(item) for item in recent],
    }
