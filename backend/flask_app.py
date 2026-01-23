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

load_dotenv()
MYSQL_URI = os.getenv("MYSQL_URI")

# MySQL Configuration
# [IMPORTANT] Update with your MySQL credentials: mysql+pymysql://user:password@host/dbname
app.config['SQLALCHEMY_DATABASE_URI'] = MYSQL_URI
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db = SQLAlchemy(app)

# Database Model
class InferenceResult(db.Model):
    __tablename__ = 'inference_results'
    id = db.Column(db.Integer, primary_key=True)
    patient_id = db.Column(db.String(100), nullable=False)
    image_path = db.Column(db.String(500), nullable=False)
    image_type = db.Column(db.String(50), nullable=True) # Added to distinguish OCT/CFP
    ai_result = db.Column(db.JSON, nullable=False)
    timestamp = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "patient_id": self.patient_id,
            "image_path": self.image_path,
            "image_type": self.image_type,
            "ai_result": self.ai_result,
            "timestamp": self.timestamp.isoformat()
        }

# Create tables
with app.app_context():
    try:
        db.create_all()
        logging.info("Database tables created/verified.")
    except Exception as e:
        logging.error(f"Error creating database tables: {e}")

FlaskBeaker.setup_app(app)

AI_SERVICE_URL = "http://127.0.0.1:8001/infer"
# AI_SERVICE_URL = "https://cji102-model-test-133954051088.asia-east1.run.app/predict"

@app.route("/")
@app.route("/index.html")
def index():
    return send_from_directory(app.static_folder, "index.html")

@app.route("/launch.html")
def launch():
    return send_from_directory(app.static_folder, "launch.html")

@app.route('/upload', methods=['POST'])
def upload_file():
    if 'file' not in request.files:
        return jsonify({'error': 'No file part'}), 400
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No selected file'}), 400
    if file:
        filename = file.filename
        file_path = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(file_path)
        return jsonify({
            'message': 'File uploaded successfully', 
            'filename': filename,
            'file_path': file_path
        }), 200

@app.route("/api/save-data", methods=["POST"])
def save_data():
    data = request.json
    # logging.info(f"Received data: {data}")
    with open("request_data.json", "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    return jsonify({"status": "success", "message": "Data received", "received": data}), 200

@app.post("/api/predict")
def predict():
    data = request.get_json(silent=True) or {}
    image_path = data.get("image_path")
    patient_id = data.get("patient_id") # Receive patient_id from frontend
    image_type = data.get("image_type") # Receive image_type (OCT/CFP)

    if not image_path:
        return jsonify({"error": "image_path is required"}), 400

    # try:
    #     # Flask -> FastAPI (AI Service)
    #     resp = requests.post(
    #         AI_SERVICE_URL,
    #         json={"image_url": image_path, "image_type": image_type}, 
    #         timeout=300,
    #     )
    #     resp.raise_for_status()
    #     result = resp.json()
    # except Exception as e:
    #     logging.error(f"AI service error: {e}")
    #     return jsonify({"error": "AI service error", "detail": str(e)}), 502
    
    # Mocked result for demo
    result = {
        "prediction": "Success",
        "type": image_type,
        "detail": "Normal" if image_type == "OCT" else "No signs of retinopathy"
    }

    record = InferenceResult(
        patient_id=patient_id, 
        image_path=image_path, 
        image_type=image_type, 
        ai_result=result
    )
    db.session.add(record)
    try:
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        logging.error(f"Error saving to database: {e}")
        return jsonify({"error": "Failed to save to database", "detail": str(e)}), 500

    return jsonify({
        "image_path": image_path,
        "patient_id": patient_id,
        "image_type": image_type,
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


