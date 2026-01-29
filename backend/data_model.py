from datetime import datetime, timedelta, timezone
import enum

from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import (
    DateTime, String, Enum as SAEnum, ForeignKey, Index
)
from sqlalchemy.dialects.mysql import BIGINT, JSON as MySQLJSON
from sqlalchemy.orm import relationship

from flask_sqlalchemy import SQLAlchemy

db = SQLAlchemy()

def get_taipei_time():
    """Returns current time in Asia/Taipei (UTC+8)."""
    return datetime.now(timezone(timedelta(hours=8)))


# ---------- ENUMs ----------
class ModalityEnum(enum.Enum):
    OCT = "OCT"
    CFP = "CFP"


class InferStatusEnum(enum.Enum):
    queued = "queued"
    processing = "processing"
    success = "success"
    failed = "failed"


class LateralEnum(enum.Enum):
    Left = "Left"
    Right = "Right"


# ---------- A. inference_requests ----------
class InferenceRequest(db.Model):
    __tablename__ = "inference_requests"

    id = db.Column(BIGINT(unsigned=True), primary_key=True, autoincrement=True)
    patient_id = db.Column(String(100), nullable=False)
    eye_lateral = db.Column(
        SAEnum(LateralEnum, name="lateral_enum"),
        nullable=False,
        default=LateralEnum.Left,
    )

    created_at = db.Column(DateTime, nullable=False, default=get_taipei_time)

    # relationships
    images = relationship(
        "Image",
        back_populates="request",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    __table_args__ = (
        Index("idx_requests_patient_time", "patient_id", "created_at"),
    )


# ---------- B. images ----------
class Image(db.Model):
    __tablename__ = "images"

    id = db.Column(BIGINT(unsigned=True), primary_key=True, autoincrement=True)

    request_id = db.Column(
        BIGINT(unsigned=True),
        ForeignKey("inference_requests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    modality = db.Column(
        SAEnum(ModalityEnum, name="modality_enum"),
        nullable=False,
    )

    image_path = db.Column(String(500), nullable=False)

    created_at = db.Column(DateTime, nullable=False, default=get_taipei_time)

    # relationships
    request = relationship("InferenceRequest", back_populates="images")

    # 1:1（通常每張影像只有一筆推論結果；若你要多次推論同一張圖，改成 1:N）
    inference_result = relationship(
        "InferenceResult",
        back_populates="image",
        uselist=False,
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    __table_args__ = (
        Index("idx_images_request_modality", "request_id", "modality"),
    )


# ---------- C. inference_results ----------
class InferenceResult(db.Model):
    __tablename__ = "inference_results"

    id = db.Column(BIGINT(unsigned=True), primary_key=True, autoincrement=True)

    image_id = db.Column(
        BIGINT(unsigned=True),
        ForeignKey("images.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,   # 1:1：每張影像只會有一筆結果
        index=True,
    )

    status = db.Column(
        SAEnum(InferStatusEnum, name="infer_status_enum"),
        nullable=False,
        default=InferStatusEnum.queued,
    )

    result_json = db.Column(MySQLJSON, nullable=True)

    created_at = db.Column(DateTime, nullable=False, default=get_taipei_time)

    # relationships
    image = relationship("Image", back_populates="inference_result")

    __table_args__ = (
        Index("idx_results_status_created", "status", "created_at"),
    )


# ---------- D. eye_diseases ----------
class EyeDisease(db.Model):
    __tablename__ = "eye_diseases"

    disease_id = db.Column(String(20), primary_key=True)
    name_zh = db.Column(String(100), nullable=False)
    name_en = db.Column(String(100), nullable=True)
    description = db.Column(db.Text, nullable=True)

    # relationships
    symptoms = relationship(
        "DiseaseSymptom",
        back_populates="disease",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )


# ---------- E. disease_symptoms ----------
class DiseaseSymptom(db.Model):
    __tablename__ = "disease_symptoms"

    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    disease_id = db.Column(
        String(20),
        ForeignKey("eye_diseases.disease_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    symptom_description = db.Column(db.Text, nullable=False)

    # relationships
    disease = relationship("EyeDisease", back_populates="symptoms")
