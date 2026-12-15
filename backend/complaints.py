
import logging
import os
import re
from datetime import datetime, timezone
from typing import Literal

import torch
from sqlalchemy import select
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from transformers import AutoTokenizer, AutoModelForSequenceClassification

from backend.auth import require_roles, require_user
from backend.database import SessionLocal, init_db
from backend.storage import Complaint


BACKEND_ROOT = os.path.dirname(__file__)
MODEL_ROOT = os.getenv(
    "COMPLAINT_MODELS_DIR",
    os.path.join(BACKEND_ROOT, "nlp", "models"),
)
DAMAGE_MODEL_PATH = os.path.join(MODEL_ROOT, "damage_classifier")
URGENCY_MODEL_PATH = os.path.join(MODEL_ROOT, "urgency_classifier")

router = APIRouter(
    prefix="/api/complaints",
    tags=["NLP Complaints"],
)
logger = logging.getLogger(__name__)

LOCATION_PATTERNS = [
    r"\bnear\s+([^,.!?;]+)",
    r"\bat\s+([^,.!?;]+)",
    r"\bin\s+([^,.!?;]+)",
    r"\bon\s+([^,.!?;]+)",
    r"\bopposite\s+([^,.!?;]+)",
    r"\bbehind\s+([^,.!?;]+)",
    r"\bbeside\s+([^,.!?;]+)",
]

DAMAGE_LABELS = [
    "alligator crack",
    "longitudinal crack",
    "other",
    "pothole",
    "transverse crack",
]

URGENCY_LABELS = [
    "High",
    "Low",
    "Medium",
]


class ComplaintRequest(BaseModel):
    text: str = Field(min_length=10, max_length=3000)


class ComplaintReviewRequest(BaseModel):
    decision: Literal["confirmed", "corrected", "needs_follow_up"]
    human_damage_type: Literal[
        "alligator crack",
        "longitudinal crack",
        "other",
        "pothole",
        "transverse crack",
    ] | None = None
    human_urgency: Literal["High", "Medium", "Low"] | None = None
    review_note: str | None = Field(default=None, max_length=2000)


device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

damage_tokenizer = None
damage_model = None
urgency_tokenizer = None
urgency_model = None
complaint_models_error: str | None = None


def load_complaint_models():
    global damage_tokenizer
    global damage_model
    global urgency_tokenizer
    global urgency_model
    global complaint_models_error

    if not os.path.isdir(DAMAGE_MODEL_PATH):
        raise RuntimeError(
            f"Damage model folder not found: {DAMAGE_MODEL_PATH}"
        )

    if not os.path.isdir(URGENCY_MODEL_PATH):
        raise RuntimeError(
            f"Urgency model folder not found: {URGENCY_MODEL_PATH}"
        )

    damage_tokenizer = AutoTokenizer.from_pretrained(DAMAGE_MODEL_PATH)
    damage_model = AutoModelForSequenceClassification.from_pretrained(DAMAGE_MODEL_PATH)

    urgency_tokenizer = AutoTokenizer.from_pretrained(URGENCY_MODEL_PATH)
    urgency_model = AutoModelForSequenceClassification.from_pretrained(URGENCY_MODEL_PATH)

    damage_model.to(device)
    urgency_model.to(device)

    damage_model.eval()
    urgency_model.eval()
    complaint_models_error = None


def complaint_models_loaded():
    return all((damage_model, damage_tokenizer, urgency_model, urgency_tokenizer))


def get_model_label(model, predicted_id, fallback_labels):
    id2label = model.config.id2label

    label = id2label.get(predicted_id)

    if label is None:
        label = id2label.get(str(predicted_id))

    if label is None or str(label).upper() == f"LABEL_{predicted_id}":
        if predicted_id < len(fallback_labels):
            return fallback_labels[predicted_id]

        return "other"

    return str(label).strip()


def predict_with_model(text, tokenizer, model, fallback_labels):
    if tokenizer is None or model is None:
        raise RuntimeError("Complaint NLP models have not been loaded.")

    encoded = tokenizer(
        text,
        truncation=True,
        padding=True,
        max_length=192,
        return_tensors="pt",
    )

    encoded = {
        key: value.to(device)
        for key, value in encoded.items()
    }

    with torch.inference_mode():
        outputs = model(**encoded)
        probabilities = torch.softmax(outputs.logits, dim=-1)[0]

    predicted_id = int(torch.argmax(probabilities).item())
    confidence = float(probabilities[predicted_id].item())

    predicted_label = get_model_label(
        model,
        predicted_id,
        fallback_labels,
    )

    return predicted_label, confidence


def predict_damage_type(text):
    label, confidence = predict_with_model(
        text,
        damage_tokenizer,
        damage_model,
        DAMAGE_LABELS,
    )

    label = label.lower().strip()

    if label not in DAMAGE_LABELS:
        label = "other"

    return label, confidence


def predict_urgency(text):
    label, confidence = predict_with_model(
        text,
        urgency_tokenizer,
        urgency_model,
        URGENCY_LABELS,
    )

    label = label.strip().capitalize()

    if label not in URGENCY_LABELS:
        label = "Medium"

    return label, confidence


def extract_location(text):
    for pattern in LOCATION_PATTERNS:
        match = re.search(
            pattern,
            text,
            flags=re.IGNORECASE,
        )

        if match:
            location = match.group(1).strip()
            location = re.sub(r"\s+", " ", location)
            return location[:150]

    return None


def create_summary(damage_type, location, urgency):
    if location:
        location_part = f" near {location}"
    else:
        location_part = ""

    return (
        f"{urgency} urgency complaint about {damage_type}"
        f"{location_part}."
    )


def analyze_complaint(text):
    damage_type, damage_confidence = predict_damage_type(text)
    urgency, urgency_confidence = predict_urgency(text)

    location = extract_location(text)

    summary = create_summary(
        damage_type,
        location,
        urgency,
    )

    return {
        "damage_types": [damage_type],
        "urgency": urgency,
        "location_text": location,
        "summary": summary,
        "damage_confidence": round(damage_confidence, 4),
        "urgency_confidence": round(urgency_confidence, 4),
        "location_is_verified": False,
        "urgency_is_estimated": True,
        "nlp_model": "DistilBERT fine-tuned",
    }


def startup_complaints():
    global complaint_models_error
    init_db()
    try:
        load_complaint_models()
    except Exception as error:
        complaint_models_error = str(error)
        logger.exception("Complaint NLP models failed to load.")


@router.post("/analyze")
def analyze_and_save(
    request: ComplaintRequest,
    user: dict = Depends(require_user),
):
    text = request.text.strip()

    if len(text) < 10:
        raise HTTPException(
            status_code=400,
            detail="Please enter a more detailed complaint.",
        )

    try:
        result = analyze_complaint(text)

    except Exception as error:
        logger.exception("Complaint analysis failed.")
        raise HTTPException(
            status_code=503 if not complaint_models_loaded() else 500,
            detail=(
                "Complaint analysis is unavailable because its NLP models "
                "are not ready. Check model artifacts and backend logs."
            ),
        ) from error

    primary_damage = result["damage_types"][0]
    created_at = datetime.now(timezone.utc).isoformat()

    with SessionLocal() as session:
        complaint = Complaint(
            owner_uid=user["sub"],
            complaint_text=text,
            damage_type=primary_damage,
            urgency=result["urgency"],
            location_text=result["location_text"],
            summary=result["summary"],
            created_at=created_at,
            damage_confidence=result["damage_confidence"],
            urgency_confidence=result["urgency_confidence"],
            nlp_model=result["nlp_model"],
            review_status="pending",
        )
        session.add(complaint)
        session.commit()
        complaint_id = complaint.id

    return {
        "id": complaint_id,
        "complaint_text": text,
        **result,
        "created_at": created_at,
    }


@router.get("")
def complaint_history(user: dict = Depends(require_roles("inspector"))):
    with SessionLocal() as session:
        rows = (
            session.query(Complaint)
            .filter(Complaint.owner_uid == user["sub"])
            .order_by(Complaint.id.desc())
            .limit(100)
            .all()
        )
        return [
            {
                "id": row.id,
                "complaint_text": row.complaint_text,
                "damage_type": row.damage_type,
                "urgency": row.urgency,
                "location_text": row.location_text,
                "summary": row.summary,
                "created_at": row.created_at,
                "damage_confidence": row.damage_confidence,
                "urgency_confidence": row.urgency_confidence,
                "nlp_model": row.nlp_model,
                "review_status": row.review_status or "pending",
                "human_damage_type": row.human_damage_type,
                "human_urgency": row.human_urgency,
                "review_note": row.review_note,
                "reviewed_by": row.reviewed_by,
                "reviewed_at": row.reviewed_at,
            }
            for row in rows
        ]


@router.patch("/{complaint_id}/review")
def review_complaint(
    complaint_id: int,
    request: ComplaintReviewRequest,
    user: dict = Depends(require_roles("inspector")),
):
    with SessionLocal() as session:
        complaint = session.scalar(
            select(Complaint).where(
                Complaint.id == complaint_id,
                Complaint.owner_uid == user["sub"],
            )
        )
        if complaint is None:
            raise HTTPException(status_code=404, detail="Complaint not found.")
        complaint.review_status = request.decision
        complaint.human_damage_type = request.human_damage_type
        complaint.human_urgency = request.human_urgency
        complaint.review_note = (request.review_note or "").strip() or None
        complaint.reviewed_by = user.get("email") or user.get("sub")
        complaint.reviewed_at = datetime.now(timezone.utc).isoformat()
        session.commit()
        return {
            "id": complaint.id,
            "review_status": complaint.review_status,
            "human_damage_type": complaint.human_damage_type,
            "human_urgency": complaint.human_urgency,
            "review_note": complaint.review_note,
            "reviewed_by": complaint.reviewed_by,
            "reviewed_at": complaint.reviewed_at,
        }
