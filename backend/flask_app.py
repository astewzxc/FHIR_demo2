#!/usr/bin/env python3

import logging
import os
import json
from flask import Flask, send_from_directory, request, jsonify, session
from flaskbeaker import FlaskBeaker 
from flask_sqlalchemy import SQLAlchemy
from datetime import datetime
import requests
from dotenv import load_dotenv
import enum
from sqlalchemy import (
    DateTime, String, Enum as SAEnum, ForeignKey, Index
)
from sqlalchemy.dialects.mysql import BIGINT, JSON as MySQLJSON
from sqlalchemy.orm import relationship

# app setup
# Sent static_folder to the vite build output
app = Flask(__name__, static_folder="../frontend/dist", static_url_path="/")
app.config['UPLOAD_FOLDER'] = os.path.join(os.getcwd(), 'uploads')
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

# load_dotenv()

# Cloud SQL / Database Configuration
INSTANCE_CONNECTION_NAME = os.getenv("INSTANCE_CONNECTION_NAME")
DB_USER = os.getenv("DB_USER")
DB_PASS = os.getenv("DB_PASS")
DB_NAME = os.getenv("DB_NAME")

if INSTANCE_CONNECTION_NAME:
    # Cloud Run to Cloud SQL (Unix Socket)
    MYSQL_URI = f"mysql+pymysql://{DB_USER}:{DB_PASS}@/{DB_NAME}?unix_socket=/cloudsql/{INSTANCE_CONNECTION_NAME}"
# else:
#     # Local or fallback TCP
#     MYSQL_URI = os.getenv("MYSQL_URI")

if not MYSQL_URI:
    logging.error("No database connection string (MYSQL_URI or Cloud SQL variables) provided!")

from data_model import db, InferenceRequest, Image, InferenceResult, ModalityEnum, InferStatusEnum, LateralEnum

# MySQL Configuration
app.config['SQLALCHEMY_DATABASE_URI'] = MYSQL_URI
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db.init_app(app)

# Create tables
with app.app_context():
    try:
        db.create_all()
        logging.info("Database tables created/verified.")
    except Exception as e:
        logging.error(f"Error creating database tables: {e}")

FlaskBeaker.setup_app(app)

AI_SERVICE_URL = os.getenv("AI_SERVICE_URL", "http://127.0.0.1:8001/infer")

@app.route("/")
@app.route("/index.html")
def index():
    return send_from_directory(app.static_folder, "index.html")

@app.route("/launch.html")
def launch():
    return send_from_directory(app.static_folder, "launch.html")

@app.route('/uploads/<path:filename>')
def serve_upload(filename):
    return send_from_directory(app.config['UPLOAD_FOLDER'], filename)

@app.get("/api/requests/latest/<patient_id>")
def get_latest_request(patient_id):
    req = InferenceRequest.query.filter_by(patient_id=patient_id).order_by(InferenceRequest.created_at.desc()).first()
    if not req:
        return jsonify({"message": "No records found"}), 404
    
    images_data = []
    for img in req.images:
        res = img.inference_result
        # Get filename from absolute path
        filename = os.path.basename(img.image_path)
        images_data.append({
            "id": img.id,
            "modality": img.modality.value,
            "image_path": img.image_path,
            "image_url": f"/uploads/{filename}",
            "result": res.result_json if res else None,
            "status": res.status.value if res else None
        })
    
    return jsonify({
        "request_id": req.id,
        "patient_id": req.patient_id,
        "eye_lateral": req.eye_lateral.value,
        "created_at": req.created_at.isoformat(),
        "images": images_data
    })

@app.get("/api/requests/history/<patient_id>")
def get_patient_history(patient_id):
    requests_records = InferenceRequest.query.filter_by(patient_id=patient_id).order_by(InferenceRequest.created_at.desc()).all()
    
    history_data = []
    for req in requests_records:
        images_data = []
        for img in req.images:
            res = img.inference_result
            filename = os.path.basename(img.image_path)
            images_data.append({
                "id": img.id,
                "modality": img.modality.value,
                "image_path": img.image_path,
                "image_url": f"/uploads/{filename}",
                "result": res.result_json if res else None,
                "status": res.status.value if res else None
            })
        
        history_data.append({
            "request_id": req.id,
            "patient_id": req.patient_id,
            "eye_lateral": req.eye_lateral.value,
            "created_at": req.created_at.isoformat(),
            "images": images_data
        })
    
    return jsonify(history_data)

@app.post("/api/requests/new")
def create_new_request():
    data = request.json
    patient_id = data.get("patient_id")
    lateral = data.get("eye_lateral", "Left") # Updated key for consistency
    
    if not patient_id:
        return jsonify({"error": "patient_id is required"}), 400
    
    try:
        lateral_enum = LateralEnum[lateral]
    except KeyError:
        return jsonify({"error": f"Invalid lateral value: {lateral}"}), 400

    new_req = InferenceRequest(patient_id=patient_id, eye_lateral=lateral_enum)
    db.session.add(new_req)
    try:
        db.session.commit()
        return jsonify({"message": "New diagnostic record created", "request_id": new_req.id}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({"error": str(e)}), 500

@app.route('/upload', methods=['POST'])
def upload_file():
    if 'file' not in request.files:
        return jsonify({'error': 'No file part'}), 400
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No selected file'}), 400
    
    filename = file.filename
    file_path = os.path.join(app.config['UPLOAD_FOLDER'], filename)
    file.save(file_path)
    return jsonify({
        'message': 'File uploaded successfully', 
        'filename': filename,
        'file_path': file_path
    }), 200

@app.post("/api/predict")
def predict():
    data = request.get_json(silent=True) or {}
    image_path = data.get("image_path")
    request_id = data.get("request_id")
    modality = data.get("image_type") # OCT or CFP

    if not image_path or not request_id or not modality:
        return jsonify({"error": "image_path, request_id, and image_type (modality) are required"}), 400

    try:
        modality_enum = ModalityEnum[modality]
    except KeyError:
        return jsonify({"error": f"Invalid modality: {modality}"}), 400

    # Create Image record
    new_img = Image(request_id=request_id, modality=modality_enum, image_path=image_path)
    db.session.add(new_img)
    db.session.flush() # Get img ID

    # Create InferenceResult record (initially queued)
    result_record = InferenceResult(
        image_id=new_img.id,
        status=InferStatusEnum.processing
    )
    db.session.add(result_record)

    # Perform prediction
    # Mocked result for demo
    result = {
        "prediction": "Success",
        "type": modality,
        "detail": "Normal" if modality == "OCT" else "No signs of retinopathy"
    }

    result_record.status = InferStatusEnum.success
    result_record.result_json = result

    try:
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        logging.error(f"Error saving to database: {e}")
        return jsonify({"error": "Failed to save to database", "detail": str(e)}), 500

    return jsonify({
        "image_path": image_path,
        "request_id": request_id,
        "modality": modality,
        "ai_result": result,
        "db_status": "saved"
    })



@app.get("/debug")
def debug():
    return {
        "flask_session_type": str(type(session)),
        "has_beaker_in_environ": "beaker.session" in request.environ,
        "beaker_session_type": str(type(request.environ.get("beaker.session")))
    }

# start the app
if '__main__' == __name__:
    logging.basicConfig(level=logging.DEBUG)
    app.run(debug=True, port=8000)


