
import io
import logging
import os
import threading
import time
import uuid
import warnings
from pathlib import Path
from typing import Literal

import joblib
import numpy as np
from fastapi import BackgroundTasks, Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from PIL import Image, UnidentifiedImageError
PIL_IMAGE_OPEN = Image.open
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
from ultralytics import YOLO
from sqlalchemy import text

from backend.auth import require_roles, require_user, validate_auth_configuration
from backend.database import (
    get_dashboard_summary,
    get_global_user_interaction_stats,
    init_db,
    save_inspection,
    list_inspections,
    list_shared_map_inspections,
    get_inspection,
    review_inspection,
)
from backend.complaints import (
    complaint_models_loaded,
    router as complaints_router,
    startup_complaints,
)
from backend.mlflow_monitoring import (
    MLFLOW_TRACKING_URI,
    log_inference_run,
    get_inference_monitoring_summary,
)
from backend.storage import (
    SessionLocal,
    load_image_object,
    save_image_object,
    validate_image_storage_configuration,
)

# ---------------------------------------------------------
# APPLICATION CONFIGURATION
# ---------------------------------------------------------

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

PROJECT_ROOT = Path(__file__).resolve().parent.parent

UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", str(PROJECT_ROOT / "backend" / "uploads")))
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

YOLO_MODEL_PATH = Path(os.getenv(
    "YOLO_MODEL_PATH",
    str(PROJECT_ROOT / "experiments" / "yolo_final" / "yolo26s_640_final" / "weights" / "best.pt"),
))
PRIORITY_MODEL_PATH = Path(os.getenv(
    "PRIORITY_MODEL_PATH",
    str(PROJECT_ROOT / "experiments" / "random_forest" / "random_forest_priority.joblib"),
))
NLP_MODELS_REQUIRED = os.getenv("NLP_MODELS_REQUIRED", "false").lower() in {"1", "true", "yes"}
MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(4 * 1024 * 1024)))
MAX_IMAGE_PIXELS = int(os.getenv("MAX_IMAGE_PIXELS", str(40_000_000)))

CLASS_NAMES = {
    0: "longitudinal crack",
    1: "transverse crack",
    2: "alligator crack",
    3: "pothole",
}

PRIORITY_FEATURE_NAMES = [
    "total_detections",
    "longitudinal crack_count",
    "longitudinal crack_mean_confidence",
    "transverse crack_count",
    "transverse crack_mean_confidence",
    "alligator crack_count",
    "alligator crack_mean_confidence",
    "pothole_count",
    "pothole_mean_confidence",
]


# ---------------------------------------------------------
# FASTAPI APPLICATION
# ---------------------------------------------------------

app = FastAPI(
    title="RoadSight AI API",
    description=(
        "Road damage detection and exploratory "
        "maintenance-priority estimation"
    ),
    version="1.2.0",
)

app.include_router(complaints_router)

allowed_origins = {
    origin.strip().rstrip("/")
    for origin in os.getenv("ROADSIGHT_FRONTEND_ORIGINS", "").split(",")
    if origin.strip()
}
if os.getenv("NODE_ENV") != "production":
    allowed_origins.update({"http://localhost:3000", "http://localhost:3001"})


@app.on_event("startup")
def startup_event():
    init_db()
    validate_auth_configuration()
    validate_image_storage_configuration()
    load_core_models()
    startup_complaints()


app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(allowed_origins),
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


# ---------------------------------------------------------
# LOAD MACHINE LEARNING MODELS
# ---------------------------------------------------------

yolo_model = None
priority_model = None
model_load_errors: dict[str, str] = {}
yolo_inference_lock = threading.Lock()


def load_core_models():
    global yolo_model, priority_model
    model_load_errors.clear()
    try:
        if not YOLO_MODEL_PATH.is_file():
            raise FileNotFoundError(f"YOLO weights not found: {YOLO_MODEL_PATH}")
        yolo_model = YOLO(str(YOLO_MODEL_PATH))
    except Exception as error:
        yolo_model = None
        model_load_errors["yolo"] = str(error)
        logger.exception("YOLO model failed to load.")

    try:
        if not PRIORITY_MODEL_PATH.is_file():
            raise FileNotFoundError(f"Priority model not found: {PRIORITY_MODEL_PATH}")
        priority_model = joblib.load(PRIORITY_MODEL_PATH)
    except Exception as error:
        priority_model = None
        model_load_errors["priority"] = str(error)
        logger.exception("Priority model failed to load.")


def run_yolo_inference(image):
    """Run the shared YOLO predictor safely outside the event loop."""
    if yolo_model is None:
        raise RuntimeError("YOLO model weights are not available.")
    with yolo_inference_lock:
        return yolo_model.predict(
            source=image,
            imgsz=640,
            conf=0.25,
            verbose=False,
        )


# ---------------------------------------------------------
# RANDOM FOREST FEATURE GENERATION
# ---------------------------------------------------------

def create_priority_features(detections):
    """
    Build the exact 9 features expected by the trained
    Random Forest.

    Mean confidence is 0.0 when a class has no detections.
    """

    class_names = [
        "longitudinal crack",
        "transverse crack",
        "alligator crack",
        "pothole",
    ]

    features = {
        "total_detections": len(detections),
    }

    for class_name in class_names:
        class_detections = [
            detection
            for detection in detections
            if detection["class_name"] == class_name
        ]

        confidences = [
            detection["confidence"]
            for detection in class_detections
        ]

        features[f"{class_name}_count"] = len(class_detections)

        features[f"{class_name}_mean_confidence"] = (
            float(np.mean(confidences))
            if confidences
            else 0.0
        )

    return features


def predict_priority(detections):
    """Return RF priority, confidence and class probabilities."""

    feature_dict = create_priority_features(detections)

    feature_values = [
        feature_dict[name]
        for name in PRIORITY_FEATURE_NAMES
    ]

    feature_array = np.asarray(
        [feature_values],
        dtype=float,
    )

    predicted_priority = str(
        priority_model.predict(feature_array)[0]
    )

    probabilities_array = priority_model.predict_proba(
        feature_array
    )[0]

    model_classes = [
        str(class_name)
        for class_name in priority_model.classes_
    ]

    probabilities = {
        class_name: round(float(probability), 4)
        for class_name, probability in zip(
            model_classes,
            probabilities_array,
        )
    }

    priority_confidence = probabilities.get(
        predicted_priority,
        0.0,
    )

    return {
        "priority": predicted_priority,
        "priority_confidence": priority_confidence,
        "priority_probabilities": probabilities,
        "priority_features": feature_dict,
    }


# ---------------------------------------------------------
# GPS VALIDATION
# ---------------------------------------------------------

def validate_coordinates(latitude, longitude):
    """
    Validate optional GPS coordinates.

    Both coordinates must be provided together.
    Coordinates are optional for inspections.
    """

    if (latitude is None) != (longitude is None):
        raise HTTPException(
            status_code=400,
            detail=(
                "Latitude and longitude must be provided together."
            ),
        )

    if latitude is None:
        return None, None

    if not (-90 <= latitude <= 90):
        raise HTTPException(
            status_code=400,
            detail="Latitude must be between -90 and 90.",
        )

    if not (-180 <= longitude <= 180):
        raise HTTPException(
            status_code=400,
            detail="Longitude must be between -180 and 180.",
        )

    return float(latitude), float(longitude)


def validate_upload_size(size: int) -> None:
    if size > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Image is too large. Maximum size is {MAX_UPLOAD_BYTES // (1024 * 1024)} MB.",
        )


def decode_road_image(contents: bytes) -> Image.Image:
    """Validate file signature, format, decoded dimensions and pixel safety."""
    if not contents:
        raise HTTPException(status_code=400, detail="The uploaded image is empty.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with PIL_IMAGE_OPEN(io.BytesIO(contents)) as source_image:
                if source_image.format not in {"JPEG", "PNG", "WEBP"}:
                    raise HTTPException(status_code=415, detail="Use a JPEG, PNG, or WebP image.")
                if source_image.width * source_image.height > MAX_IMAGE_PIXELS:
                    raise HTTPException(status_code=413, detail="Image dimensions are too large to process safely.")
                source_image.verify()
            with PIL_IMAGE_OPEN(io.BytesIO(contents)) as source_image:
                return source_image.convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise HTTPException(
            status_code=400,
            detail="The uploaded file is invalid or unsafe to decode as an image.",
        ) from None


# ---------------------------------------------------------
# BASIC API ENDPOINTS
# ---------------------------------------------------------

class InspectionReviewRequest(BaseModel):
    decision: Literal["confirmed", "corrected", "needs_follow_up"]
    human_priority: Literal["High", "Medium", "Low"] | None = None
    human_damage_types: list[str] = Field(default_factory=list, max_length=4)
    review_note: str | None = Field(default=None, max_length=2000)


REVIEW_DAMAGE_CLASSES = {
    "longitudinal crack",
    "transverse crack",
    "alligator crack",
    "pothole",
}

@app.get("/")
def root():
    return {
        "application": "RoadSight AI",
        "message": "Road damage detection API is running",
    }


@app.get("/live")
def liveness():
    """Process liveness only; deliberately does not query dependencies."""
    return {"status": "alive"}


@app.get("/ready")
@app.get("/health")
def readiness():
    """Dependency readiness for load balancers and the settings screen."""
    database_ready = False
    try:
        with SessionLocal() as session:
            session.execute(text("SELECT 1"))
        database_ready = True
    except Exception:
        logger.exception("Readiness check could not reach the database.")

    components = {
        "database": database_ready,
        "yolo_model": yolo_model is not None,
        "priority_model": priority_model is not None,
        "complaint_nlp_models": complaint_models_loaded(),
        "mlflow_configured": bool(MLFLOW_TRACKING_URI),
    }
    core_ready = all(
        components[key]
        for key in ("database", "yolo_model", "priority_model")
    )
    ready = core_ready and (not NLP_MODELS_REQUIRED or components["complaint_nlp_models"])

    if not ready:
        raise HTTPException(
            status_code=503,
            detail={"status": "not_ready", "components": components},
        )

    return {"status": "ready", "components": components}


@app.get("/public/map")
def public_damage_map(limit: int = Query(default=5000, ge=1, le=5000)):
    """Return anonymous, read-only map summaries with rounded coordinates."""
    public_records = []
    for record in list_shared_map_inspections(limit=limit):
        latitude = record.get("latitude")
        longitude = record.get("longitude")
        if latitude is None or longitude is None:
            continue
        public_records.append(
            {
                "id": record["id"],
                "filename": "Public maintenance report",
                "created_at": str(record["created_at"])[:10],
                "detection_count": record["detection_count"],
                "priority": record["priority"],
                "latitude": round(float(latitude), 3),
                "longitude": round(float(longitude), 3),
                "detections": [
                    {
                        "class_name": item["class_name"],
                        "confidence": round(float(item.get("confidence", 0.0)), 3),
                    }
                    for item in record.get("detections", [])
                ],
            }
        )
    return public_records


# ---------------------------------------------------------
# ROAD DAMAGE PREDICTION + GPS + MLFLOW
# ---------------------------------------------------------

@app.post("/predict")
async def predict(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    latitude: float | None = Form(default=None),
    longitude: float | None = Form(default=None),
    user: dict = Depends(require_roles("inspector")),
):

    # Validate uploaded file type.
    if (
        not file.content_type
        or not file.content_type.startswith("image/")
    ):
        raise HTTPException(
            status_code=400,
            detail="Please upload an image file.",
        )

    # Validate optional GPS coordinates.
    latitude, longitude = validate_coordinates(
        latitude,
        longitude,
    )

    contents_buffer = bytearray()
    while chunk := await file.read(64 * 1024):
        contents_buffer.extend(chunk)
        if len(contents_buffer) > MAX_UPLOAD_BYTES:
            await file.close()
            validate_upload_size(len(contents_buffer))
    contents = bytes(contents_buffer)

    image = decode_road_image(contents)

    # -----------------------------------------------------
    # YOLO26s INFERENCE
    # -----------------------------------------------------

    inference_start = time.perf_counter()

    try:
        results = await run_in_threadpool(run_yolo_inference, image)
    except Exception as error:
        logger.exception("YOLO inference failed for %s", file.filename)
        raise HTTPException(
            status_code=500,
            detail="The road damage model could not analyze this image. Check the backend log for details.",
        ) from error

    inference_time_ms = (
        time.perf_counter() - inference_start
    ) * 1000.0

    result = results[0]
    detections = []

    if result.boxes is not None:
        for box in result.boxes:

            class_id = int(box.cls.item())
            confidence = float(box.conf.item())

            x1, y1, x2, y2 = box.xyxy[0].tolist()

            detections.append(
                {
                    "class_id": class_id,
                    "class_name": CLASS_NAMES.get(
                        class_id,
                        result.names.get(class_id, "unknown"),
                    ),
                    "confidence": round(confidence, 4),
                    "bbox": {
                        "x1": round(x1, 2),
                        "y1": round(y1, 2),
                        "x2": round(x2, 2),
                        "y2": round(y2, 2),
                    },
                }
            )

    # -----------------------------------------------------
    # RANDOM FOREST PRIORITY PREDICTION
    # -----------------------------------------------------

    try:
        priority_result = await run_in_threadpool(
            predict_priority,
            detections,
        )
    except Exception as error:
        logger.exception("Priority prediction failed for %s", file.filename)
        raise HTTPException(
            status_code=500,
            detail="Road damage was detected, but maintenance priority estimation failed.",
        ) from error

    # -----------------------------------------------------
    # SAVE INSPECTION IMAGE
    # -----------------------------------------------------

    stored_filename = f"{uuid.uuid4().hex}.jpg"
    image_buffer = io.BytesIO()
    image.save(image_buffer, format="JPEG", quality=95)
    relative_image_path = save_image_object(
        stored_filename,
        image_buffer.getvalue(),
        UPLOAD_DIR,
    )

    # -----------------------------------------------------
    # SAVE INSPECTION + GPS COORDINATES IN SQLITE
    # -----------------------------------------------------

    saved_inspection = save_inspection(
        filename=Path(file.filename or "uploaded_image").name,
        image_width=image.width,
        image_height=image.height,
        detections=detections,
        owner_uid=user["sub"],
        image_path=relative_image_path,
        priority=priority_result["priority"],
        priority_confidence=priority_result[
            "priority_confidence"
        ],
        priority_probabilities=priority_result[
            "priority_probabilities"
        ],
        latitude=latitude,
        longitude=longitude,
    )

    # Monitoring is optional. Schedule it after sending the successful
    # inspection response so an unavailable MLflow server cannot leave the
    # upload button spinning or block dashboard/history API requests.
    background_tasks.add_task(
        log_inference_run,
        inspection_id=saved_inspection["id"],
        image_width=image.width,
        image_height=image.height,
        detections=detections,
        inference_time_ms=inference_time_ms,
    )

    # -----------------------------------------------------
    # API RESPONSE
    # -----------------------------------------------------

    return {
        "id": saved_inspection["id"],
        "created_at": saved_inspection["created_at"],
        "filename": file.filename or "uploaded_image",
        "image_width": image.width,
        "image_height": image.height,
        "detection_count": len(detections),
        "detections": detections,
        "priority": priority_result["priority"],
        "priority_confidence": priority_result[
            "priority_confidence"
        ],
        "priority_probabilities": priority_result[
            "priority_probabilities"
        ],
        "priority_features": priority_result[
            "priority_features"
        ],
        "latitude": latitude,
        "longitude": longitude,
    }


# ---------------------------------------------------------
# MLFLOW INFERENCE MONITORING
# ---------------------------------------------------------

@app.get("/monitoring/inference")
def inference_monitoring(_user: dict = Depends(require_user)):
    """Return inference monitoring statistics from MLflow."""

    try:
        summary = get_inference_monitoring_summary()
        summary.update(get_global_user_interaction_stats())
        # Global monitoring is aggregate-only; per-inspection runs belong in
        # the submitting user's private history.
        summary["recent_runs"] = []
        return summary

    except Exception as error:
        logger.exception(
            "Could not retrieve MLflow inference monitoring data."
        )

        raise HTTPException(
            status_code=503,
            detail=(
                f"MLflow monitoring is unavailable: {str(error)}"
            ),
        ) from error


# ---------------------------------------------------------
# INSPECTION HISTORY
# ---------------------------------------------------------

@app.get("/dashboard/summary")
def dashboard_summary(user: dict = Depends(require_user)):
    return get_dashboard_summary(user["sub"])


@app.get("/inspections")
def inspection_history(
    limit: int = Query(default=500, ge=1, le=5000),
    offset: int = Query(default=0, ge=0),
    scope: Literal["mine", "map"] = Query(default="mine"),
    user: dict = Depends(require_user),
):
    """
    Return recent inspection summaries.

    Latitude and longitude are included when available.
    Existing records without GPS coordinates remain valid.
    """

    if scope == "map":
        return list_shared_map_inspections(limit=limit)
    return list_inspections(owner_uid=user["sub"], limit=limit, offset=offset)


@app.get("/inspections/{inspection_id}")
def inspection_detail(
    inspection_id: int,
    user: dict = Depends(require_user),
):

    inspection = get_inspection(inspection_id, user["sub"])

    if inspection is None:
        raise HTTPException(
            status_code=404,
            detail="Inspection not found.",
        )

    return inspection


@app.patch("/inspections/{inspection_id}/review")
def inspection_review(
    inspection_id: int,
    request: InspectionReviewRequest,
    user: dict = Depends(require_roles("inspector")),
):
    unknown_classes = set(request.human_damage_types) - REVIEW_DAMAGE_CLASSES
    if unknown_classes:
        raise HTTPException(
            status_code=422,
            detail="Review damage types must use a supported road-damage class.",
        )
    try:
        result = review_inspection(
            inspection_id,
            decision=request.decision,
            human_priority=request.human_priority,
            human_damage_types=request.human_damage_types,
            note=request.review_note,
            reviewer=user.get("email") or user.get("sub"),
            owner_uid=user["sub"],
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    if result is None:
        raise HTTPException(status_code=404, detail="Inspection not found.")
    return result


@app.get("/inspections/{inspection_id}/image")
def inspection_image(
    inspection_id: int,
    user: dict = Depends(require_user),
):

    inspection = get_inspection(inspection_id, user["sub"])

    if inspection is None:
        raise HTTPException(
            status_code=404,
            detail="Inspection not found.",
        )

    image_path = inspection.get("image_path")

    if not image_path:
        raise HTTPException(
            status_code=404,
            detail="No saved image is available for this inspection.",
        )

    try:
        image_content = load_image_object(image_path, UPLOAD_DIR)
    except Exception as error:
        logger.exception("Could not read image for inspection %s", inspection_id)
        raise HTTPException(status_code=503, detail="Image storage is unavailable.") from error

    if image_content is None:
        raise HTTPException(
            status_code=404,
            detail="Saved image file was not found.",
        )

    return Response(
        content=image_content,
        media_type="image/jpeg",
    )
