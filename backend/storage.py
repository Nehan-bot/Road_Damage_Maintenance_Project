"""Shared SQLAlchemy models and database configuration for RoadSight AI."""

from __future__ import annotations

import os
from pathlib import Path

from sqlalchemy import Float, Integer, String, Text, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker


PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SQLITE_PATH = PROJECT_ROOT / "backend" / "inspection_history.db"
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    f"sqlite:///{DEFAULT_SQLITE_PATH.as_posix()}",
)

if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql+psycopg://", 1)
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg://", 1)

engine_options: dict[str, object] = {"pool_pre_ping": True}
if DATABASE_URL.startswith("sqlite:"):
    engine_options["connect_args"] = {"check_same_thread": False, "timeout": 30}

engine = create_engine(DATABASE_URL, **engine_options)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


IMAGE_STORAGE_BACKEND = os.getenv("IMAGE_STORAGE_BACKEND", "local").strip().lower()
S3_BUCKET = os.getenv("S3_BUCKET", "").strip()


def validate_image_storage_configuration() -> None:
    if IMAGE_STORAGE_BACKEND not in {"local", "s3"}:
        raise RuntimeError("IMAGE_STORAGE_BACKEND must be either 'local' or 's3'.")
    if IMAGE_STORAGE_BACKEND == "s3" and not S3_BUCKET:
        raise RuntimeError("S3_BUCKET is required when IMAGE_STORAGE_BACKEND=s3.")


def _s3_client():
    import boto3

    return boto3.client(
        "s3",
        endpoint_url=os.getenv("S3_ENDPOINT_URL") or None,
        region_name=os.getenv("S3_REGION") or os.getenv("AWS_REGION") or None,
        aws_access_key_id=os.getenv("S3_ACCESS_KEY_ID") or None,
        aws_secret_access_key=os.getenv("S3_SECRET_ACCESS_KEY") or None,
    )


def save_image_object(image_key: str, content: bytes, local_directory: Path) -> str:
    validate_image_storage_configuration()
    if IMAGE_STORAGE_BACKEND == "s3":
        arguments = {
            "Bucket": S3_BUCKET,
            "Key": image_key,
            "Body": content,
            "ContentType": "image/jpeg",
        }
        encryption = os.getenv("S3_SERVER_SIDE_ENCRYPTION", "AES256").strip()
        if encryption:
            arguments["ServerSideEncryption"] = encryption
        _s3_client().put_object(**arguments)
        return image_key

    directory = Path(local_directory).resolve()
    directory.mkdir(parents=True, exist_ok=True)
    target = (directory / image_key).resolve()
    if not target.is_relative_to(directory):
        raise ValueError("Invalid image storage key.")
    target.write_bytes(content)
    return image_key


def load_image_object(image_key: str, local_directory: Path) -> bytes | None:
    validate_image_storage_configuration()
    if IMAGE_STORAGE_BACKEND == "s3":
        try:
            response = _s3_client().get_object(Bucket=S3_BUCKET, Key=image_key)
            return response["Body"].read()
        except Exception as error:
            # Missing objects are handled by the API as a normal 404; other
            # provider failures still surface in the server log.
            from botocore.exceptions import ClientError

            if isinstance(error, ClientError) and error.response.get("Error", {}).get("Code") in {
                "NoSuchKey",
                "NoSuchBucket",
                "404",
            }:
                return None
            raise

    directory = Path(local_directory).resolve()
    target = (directory / image_key).resolve()
    if not target.is_relative_to(directory) or not target.is_file():
        return None
    return target.read_bytes()


class Base(DeclarativeBase):
    pass


class Inspection(Base):
    __tablename__ = "inspections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_uid: Mapped[str | None] = mapped_column(String(128), index=True)
    filename: Mapped[str] = mapped_column(String(512), nullable=False)
    created_at: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    image_width: Mapped[int] = mapped_column(Integer, nullable=False)
    image_height: Mapped[int] = mapped_column(Integer, nullable=False)
    detection_count: Mapped[int] = mapped_column(Integer, nullable=False)
    detections_json: Mapped[str] = mapped_column(Text, nullable=False)
    image_path: Mapped[str | None] = mapped_column(String(1024))
    priority: Mapped[str | None] = mapped_column(String(32))
    priority_confidence: Mapped[float | None] = mapped_column(Float)
    priority_probabilities_json: Mapped[str | None] = mapped_column(Text)
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    review_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="pending", server_default="pending"
    )
    human_priority: Mapped[str | None] = mapped_column(String(32))
    human_damage_types_json: Mapped[str | None] = mapped_column(Text)
    review_note: Mapped[str | None] = mapped_column(Text)
    reviewed_by: Mapped[str | None] = mapped_column(String(320))
    reviewed_at: Mapped[str | None] = mapped_column(String(40))


class Complaint(Base):
    __tablename__ = "complaints"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_uid: Mapped[str | None] = mapped_column(String(128), index=True)
    complaint_text: Mapped[str] = mapped_column(Text, nullable=False)
    damage_type: Mapped[str] = mapped_column(String(64), nullable=False)
    urgency: Mapped[str] = mapped_column(String(24), nullable=False)
    location_text: Mapped[str | None] = mapped_column(String(150))
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    damage_confidence: Mapped[float | None] = mapped_column(Float)
    urgency_confidence: Mapped[float | None] = mapped_column(Float)
    nlp_model: Mapped[str | None] = mapped_column(String(128))
    review_status: Mapped[str] = mapped_column(
        String(24), nullable=False, default="pending", server_default="pending"
    )
    human_damage_type: Mapped[str | None] = mapped_column(String(64))
    human_urgency: Mapped[str | None] = mapped_column(String(24))
    review_note: Mapped[str | None] = mapped_column(Text)
    reviewed_by: Mapped[str | None] = mapped_column(String(320))
    reviewed_at: Mapped[str | None] = mapped_column(String(40))


if DATABASE_URL.startswith("sqlite:"):
    @event.listens_for(engine, "connect")
    def set_sqlite_pragmas(connection, _record):
        cursor = connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA busy_timeout=30000")
        cursor.close()
