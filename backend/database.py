
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DB_PATH = PROJECT_ROOT / "backend" / "inspection_history.db"


def get_connection():
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def init_db():
    """Create the inspections table and safely migrate existing databases."""
    with get_connection() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS inspections (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL,
                created_at TEXT NOT NULL,
                image_width INTEGER NOT NULL,
                image_height INTEGER NOT NULL,
                detection_count INTEGER NOT NULL,
                detections_json TEXT NOT NULL,
                image_path TEXT,
                priority TEXT,
                priority_confidence REAL,
                priority_probabilities_json TEXT,
                latitude REAL,
                longitude REAL
            )
            """
        )

        columns = {
            row["name"]
            for row in connection.execute(
                "PRAGMA table_info(inspections)"
            ).fetchall()
        }

        migrations = {
            "image_path": "TEXT",
            "priority": "TEXT",
            "priority_confidence": "REAL",
            "priority_probabilities_json": "TEXT",
            "latitude": "REAL",
            "longitude": "REAL",
        }

        for column_name, column_type in migrations.items():
            if column_name not in columns:
                connection.execute(
                    f"ALTER TABLE inspections "
                    f"ADD COLUMN {column_name} {column_type}"
                )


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
):
    """Save a completed detection, priority prediction and optional GPS location."""

    if (latitude is None) != (longitude is None):
        raise ValueError("Latitude and longitude must be provided together.")

    if latitude is not None:
        latitude = float(latitude)
        longitude = float(longitude)

        if not (-90 <= latitude <= 90):
            raise ValueError("Latitude must be between -90 and 90.")

        if not (-180 <= longitude <= 180):
            raise ValueError("Longitude must be between -180 and 180.")

    created_at = datetime.now(timezone.utc).isoformat()

    probabilities_json = (
        json.dumps(priority_probabilities)
        if priority_probabilities is not None
        else None
    )

    with get_connection() as connection:
        cursor = connection.execute(
            """
            INSERT INTO inspections (
                filename,
                created_at,
                image_width,
                image_height,
                detection_count,
                detections_json,
                image_path,
                priority,
                priority_confidence,
                priority_probabilities_json,
                latitude,
                longitude
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                filename,
                created_at,
                image_width,
                image_height,
                len(detections),
                json.dumps(detections),
                image_path,
                priority,
                priority_confidence,
                probabilities_json,
                latitude,
                longitude,
            ),
        )

        inspection_id = cursor.lastrowid

    return {
        "id": inspection_id,
        "created_at": created_at,
        "priority": priority,
        "priority_confidence": priority_confidence,
        "priority_probabilities": priority_probabilities,
        "latitude": latitude,
        "longitude": longitude,
    }


def list_inspections(limit=500):
    """Return recent inspection summaries, including optional GPS coordinates."""
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT
                id,
                filename,
                created_at,
                image_width,
                image_height,
                detection_count,
                priority,
                priority_confidence,
                latitude,
                longitude
            FROM inspections
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()

    return [dict(row) for row in rows]


def get_inspection(inspection_id):
    """Return one inspection with detections, probabilities and GPS coordinates."""
    with get_connection() as connection:
        row = connection.execute(
            """
            SELECT *
            FROM inspections
            WHERE id = ?
            """,
            (inspection_id,),
        ).fetchone()

    if row is None:
        return None

    inspection = dict(row)

    inspection["detections"] = json.loads(
        inspection.pop("detections_json")
    )

    probabilities_json = inspection.pop(
        "priority_probabilities_json",
        None,
    )

    inspection["priority_probabilities"] = (
        json.loads(probabilities_json)
        if probabilities_json
        else None
    )

    return inspection
