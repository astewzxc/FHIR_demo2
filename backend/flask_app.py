#!/usr/bin/env python3

import logging
import sys

# Configure logging at the top level for Cloud Run/Gunicorn
logging.basicConfig(level=logging.DEBUG, stream=sys.stdout)
logger = logging.getLogger(__name__)

import os
import json
from flask import Flask, send_from_directory, request, jsonify, session
from backend.flaskbeaker import FlaskBeaker 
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
from google.cloud import storage
import datetime

# app setup
# Sent static_folder to the vite build output
app = Flask(__name__, static_folder="../frontend/dist", static_url_path="/")
app.config['UPLOAD_FOLDER'] = os.path.join(os.getcwd(), 'uploads')
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

# 強制從檔案所在目錄載入 .env
env_path = os.path.join(os.path.dirname(__file__), '.env')
load_dotenv(env_path)

# Cloud SQL / Database Configuration
INSTANCE_CONNECTION_NAME = os.getenv("INSTANCE_CONNECTION_NAME")
DB_USER = os.getenv("DB_USER")
DB_PASS = os.getenv("DB_PASS")
DB_NAME = os.getenv("DB_NAME")
GCS_BUCKET_NAME = os.getenv("GCS_BUCKET_NAME")

# 預設從環境變數讀取
MYSQL_URI = os.getenv("MYSQL_URI")

# 若在 Cloud Run (Linux) 且有 INSTANCE_CONNECTION_NAME，則使用 Unix Socket
if INSTANCE_CONNECTION_NAME and os.name != 'nt':
    MYSQL_URI = f"mysql+pymysql://{DB_USER}:{DB_PASS}@/{DB_NAME}?unix_socket=/cloudsql/{INSTANCE_CONNECTION_NAME}"
elif INSTANCE_CONNECTION_NAME and os.name == 'nt' and not MYSQL_URI:
    # Windows 且沒有 MYSQL_URI 但有 Cloud SQL 資訊，嘗試用 TCP (需要白名單或 Proxy)
    # 這裡通常建議本地開發直接用 MYSQL_URI 指向 localhost
    logging.warning("Detected INSTANCE_CONNECTION_NAME on Windows but no MYSQL_URI. Cloud SQL Unix socket is not supported on Windows.")

logging.info(f"Database URI set (masked): {str(MYSQL_URI).replace(DB_PASS or 'EMPTY', '********') if MYSQL_URI else 'None'}")

if not MYSQL_URI:
    logging.warning("MYSQL_URI is not set. Database connection will fail unless running on Cloud Run with proper env vars.")

import google.auth

# GCS Configuration
GCS_BUCKET_NAME = os.getenv("GCS_BUCKET_NAME", "cji10212fhir")
# Initialize client once at the top level
storage_client = storage.Client()

def format_gcs_to_http(data):
    """Recursively converts any gs:// URI to a browser-accessible Signed URL."""
    if isinstance(data, dict):
        return {k: format_gcs_to_http(v) for k, v in data.items()}
    elif isinstance(data, list):
        return [format_gcs_to_http(i) for i in data]
    elif isinstance(data, str) and data.startswith("gs://"):
        # Extract blob name from gs://bucket_name/blob_name
        try:
            path_part = data.replace("gs://", "", 1)
            bucket_name, blob_name = path_part.split("/", 1)
            return generate_signed_url(blob_name)
        except Exception as e:
            logging.error(f"format_gcs_to_http failed for {data}: {e}")
            # Fallback to storage.googleapis.com which is the standard endpoint
            # Even if it's 403, it won't force a Google Login redirect like cloud.google.com
            return data.replace("gs://", "https://storage.googleapis.com/")
    return data

def get_service_account_email():
    """Attempts to get the service account email using various robust methods."""
    # 1. Manual override (Best for local debugging)
    env_email = os.getenv("SERVICE_ACCOUNT_EMAIL")
    if env_email:
        return env_email

    # 2. Try the client's own metadata (Official way)
    try:
        if storage_client._credentials and hasattr(storage_client._credentials, "service_account_email"):
            if storage_client._credentials.service_account_email:
                return storage_client._credentials.service_account_email
    except Exception:
        pass

    # 3. Try google-auth (Native way)
    try:
        import google.auth
        credentials, project = google.auth.default()
        # On some platforms, email is in the service_account_email property
        if hasattr(credentials, 'service_account_email') and credentials.service_account_email:
            return credentials.service_account_email
        # Sometimes it needs to be refreshed
        if hasattr(credentials, 'refresh'):
            from google.auth.transport.requests import Request
            credentials.refresh(Request())
            if hasattr(credentials, 'service_account_email') and credentials.service_account_email:
                return credentials.service_account_email
    except Exception:
        pass

    # 4. Fallback to Metadata Server (Cloud Run / GCE)
    try:
        response = requests.get(
            "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email",
            headers={"Metadata-Flavor": "Google"},
            timeout=180
        )
        if response.status_code == 200:
            email = response.text
            logging.info(f"Detected service account email via metadata: {email}")
            return email
    except Exception:
        pass
    
    logging.warning("COULD NOT DETECT service account email for GCS signing!")
    return None

def generate_signed_url(blob_name):
    """Generates a v4 signed URL for a GCS blob using IAM impersonation if needed."""
    if not GCS_BUCKET_NAME or not blob_name:
        logging.warning("generate_signed_url: Missing bucket name or blob name")
        return None
    
    # Handle legacy records or cleaning
    if "storage.googleapis.com/" in blob_name:
        try:
            if f"{GCS_BUCKET_NAME}/" in blob_name:
                blob_name = blob_name.split(f"{GCS_BUCKET_NAME}/")[-1].split("?")[0]
            else:
                return blob_name
        except Exception:
            pass

    service_account_email = get_service_account_email()

    try:
        # 1. Try standard signing (Works if GOOGLE_APPLICATION_CREDENTIALS points to a JSON key)
        bucket = storage_client.bucket(GCS_BUCKET_NAME)
        blob = bucket.blob(blob_name)
        url = blob.generate_signed_url(
            version="v4",
            expiration=datetime.timedelta(hours=24),
            method="GET",
            service_account_email=service_account_email
        )
        return url
    except Exception as e:
        # 2. If it complains about private key, use IAM impersonation (Standard for Cloud Run)
        if "private key" in str(e).lower() and service_account_email:
            logging.info(f"Standard signing failed (no private key). Attempting IAM impersonation for {service_account_email}...")
            try:
                from google.auth import impersonated_credentials
                from google.auth.transport.requests import Request
                
                source_credentials, project = google.auth.default()
                target_credentials = impersonated_credentials.Credentials(
                    source_credentials=source_credentials,
                    target_principal=service_account_email,
                    target_scopes=["https://www.googleapis.com/auth/cloud-platform"],
                )
                
                # Refresh to get a token
                target_credentials.refresh(Request())
                
                # Create a client using the impersonated credentials
                impersonated_storage_client = storage.Client(credentials=target_credentials)
                impersonated_blob = impersonated_storage_client.bucket(GCS_BUCKET_NAME).blob(blob_name)
                
                url = impersonated_blob.generate_signed_url(
                    version="v4",
                    expiration=datetime.timedelta(hours=24),
                    method="GET"
                )
                return url
            except Exception as impersonation_err:
                logging.error(f"IAM Impersonation signing failed: {impersonation_err}")
                error_msg = str(impersonation_err)
        else:
            error_msg = str(e)
            
        logging.error(f"FATAL: Signing failed for {blob_name}. Final error: {error_msg}")
        # If signing fails, return the standard non-authenticated link as a fallback
        # This is better than returning a local error path which breaks image tags
        return f"https://storage.googleapis.com/{GCS_BUCKET_NAME}/{blob_name}"

from data_model import db, InferenceRequest, Image, InferenceResult, ModalityEnum, InferStatusEnum, LateralEnum, EyeDisease, DiseaseSymptom

# MySQL Configuration
app.config['SQLALCHEMY_DATABASE_URI'] = MYSQL_URI
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db.init_app(app)

# Configure logging
logging.basicConfig(level=logging.DEBUG, stream=sys.stdout)
if "gunicorn" in os.environ.get("SERVER_SOFTWARE", ""):
    gunicorn_logger = logging.getLogger("gunicorn.error")
    app.logger.handlers = gunicorn_logger.handlers
    app.logger.setLevel(gunicorn_logger.level)

with app.app_context():
    try:
        db.create_all()
        logging.info("Database tables created/verified.")
    except Exception as e:
        logging.error(f"Error creating database tables: {e}")

FlaskBeaker.setup_app(app)

# AI Service URLs
CFP_SERVICE_URL = os.getenv("CFP_SERVICE_URL", "https://cji102-model-test-133954051088.asia-east1.run.app")
OCT_SERVICE_URL = os.getenv("OCT_SERVICE_URL", "https://mirage-inference-879761276940.asia-east1.run.app")

# Safety check: if the env var is still the old local one, force the new ones
if "127.0.0.1" in CFP_SERVICE_URL or "localhost" in CFP_SERVICE_URL:
    CFP_SERVICE_URL = "https://cji102-model-test-133954051088.asia-east1.run.app"
if "127.0.0.1" in OCT_SERVICE_URL or "localhost" in OCT_SERVICE_URL:
    OCT_SERVICE_URL = "https://mirage-inference-879761276940.asia-east1.run.app"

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
    # Sort images by latest ID first
    sorted_images = sorted(req.images, key=lambda x: x.id, reverse=True)
    for img in sorted_images:
        res = img.inference_result
        # Revert to Signed URL for frontend display to fix permission issues
        signed_url = generate_signed_url(img.image_path)
        images_data.append({
            "id": img.id,
            "modality": img.modality.value,
            "image_path": img.image_path, # This is the blob name
            "image_url": signed_url, 
            "result": format_gcs_to_http(res.result_json) if res else None,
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
    limit = request.args.get('limit', type=int)
    start_date = request.args.get('start_date') # Expected format: YYYY-MM-DD
    end_date = request.args.get('end_date')     # Expected format: YYYY-MM-DD
    
    query = InferenceRequest.query.filter_by(patient_id=patient_id)
    
    if start_date:
        query = query.filter(InferenceRequest.created_at >= start_date)
    if end_date:
        query = query.filter(InferenceRequest.created_at <= f"{end_date} 23:59:59")
        
    query = query.order_by(InferenceRequest.created_at.desc())
    
    if limit:
        requests_records = query.limit(limit).all()
    else:
        requests_records = query.all()
    
    history_data = []
    for req in requests_records:
        # Optimization: Only return metadata for the list view
        history_data.append({
            "request_id": req.id,
            "patient_id": req.patient_id,
            "eye_lateral": req.eye_lateral.value,
            "created_at": req.created_at.isoformat()
        })
    
    return jsonify(history_data)

@app.get("/api/requests/detail/<request_id>")
def get_request_detail(request_id):
    req = InferenceRequest.query.get(request_id)
    if not req:
        return jsonify({"message": "Record not found"}), 404
        
    images_data = []
    # Sort images by latest ID first
    sorted_images = sorted(req.images, key=lambda x: x.id, reverse=True)
    for img in sorted_images:
        res = img.inference_result
        signed_url = generate_signed_url(img.image_path)
        images_data.append({
            "id": img.id,
            "modality": img.modality.value,
            "image_path": img.image_path,
            "image_url": signed_url,
            "result": format_gcs_to_http(res.result_json) if res else None,
            "status": res.status.value if res else None
        })
        
    return jsonify({
        "request_id": req.id,
        "patient_id": req.patient_id,
        "eye_lateral": req.eye_lateral.value,
        "created_at": req.created_at.isoformat(),
        "images": images_data
    })

@app.get("/api/disease-info")
def get_disease_info():
    disease_name = request.args.get("name")
    
    if not disease_name:
        return jsonify({"message": "No disease name provided"}), 400
        
    # Standardize name for matching
    # Map AI results to DB names if needed
    name_map = {
        "DR": "DR",
        "AMD": "AMD",
        "Glaucoma": "Glaucoma",
        "Normal": "無病狀",
        "無顯著病徵": "無病狀"
    }
    
    lookup_name = name_map.get(disease_name, disease_name)

    # Special handling for "Normal / No Symptoms" case
    if lookup_name in ["無病狀", "Normal", "無顯著病徵"]:
        return jsonify({
            "name": "無病狀",
            "description": "目前視網膜影像並未發現明顯的病理徵兆。請保持良好的生活習慣，並定期進行眼科檢查。",
            "symptoms": ["視力正常", "視野清晰", "無異常閃光或黑點"]
        })
    
    # Precise or ILIKE match
    disease = EyeDisease.query.filter(
        (EyeDisease.disease_id.ilike(lookup_name)) | 
        (EyeDisease.name_zh.ilike(f"%{lookup_name}%"))
    ).first()
    
    if not disease:
        return jsonify({"message": f"Disease '{disease_name}' not found in database"}), 404

    return jsonify({
        "name": disease.name_zh,
        "description": disease.description,
        "symptoms": [s.symptom_description for s in disease.symptoms]
    })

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
    modality = request.form.get('modality', 'Unknown')
    if file.filename == '':
        return jsonify({'error': 'No selected file'}), 400
    
    if not GCS_BUCKET_NAME:
        return jsonify({'error': 'GCS_BUCKET_NAME is not configured'}), 500

    # Use Taipei time for filename
    taipei_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))
    # Replace any underscores in the original filename with hyphens as well
    safe_origin_name = file.filename.replace("_", "-")
    filename = f"{taipei_now.strftime('%Y%m%d%H%M%S')}-{safe_origin_name}"
    blob_name = f"Input/{modality}/{filename}"
    
    bucket = storage_client.bucket(GCS_BUCKET_NAME)
    blob = bucket.blob(blob_name)
    
    try:
        # Upload from stream to avoid local storage
        blob.upload_from_file(file.stream, content_type=file.content_type)
        
        # Generate Signed URL (authenticated URL)
        signed_url = generate_signed_url(blob_name)
        
        return jsonify({
            'message': 'File uploaded successfully to GCS', 
            'filename': filename,
            'signed_url': signed_url,
            'file_path': blob_name # Store the BLOB NAME in the DB, not the signed_url
        }), 200
    except Exception as e:
        logging.error(f"GCS Upload Error: {str(e)}")
        return jsonify({
            'error': 'Failed to upload to GCS',
            'detail': str(e)
        }), 500

@app.post("/api/predict")
def predict():
    data = request.get_json(silent=True) or {}
    image_path = data.get("image_path") # This is our blob name
    request_id = data.get("request_id")
    modality = data.get("image_type") # OCT or CFP

    if not image_path or not request_id or not modality:
        return jsonify({"error": "image_path, request_id, and image_type (modality) are required"}), 400

    try:
        modality_enum = ModalityEnum[modality]
    except KeyError:
        return jsonify({"error": f"Invalid modality: {modality}"}), 400

    # 1. Create Image record
    new_img = Image(request_id=request_id, modality=modality_enum, image_path=image_path)
    db.session.add(new_img)
    db.session.flush() # Get img ID

    # 2. Create InferenceResult record (initially queued)
    result_record = InferenceResult(
        image_id=new_img.id,
        status=InferStatusEnum.processing
    )
    db.session.add(result_record)
    db.session.commit()

    # 3. Call External AI Service
    # Use the native GCS URI format as requested by the user
    gs_uri = f"gs://{GCS_BUCKET_NAME}/{image_path}"
    
    try:
        if modality == "CFP":
            service_url = f"{CFP_SERVICE_URL}/predict/cfp"
            payload = {
                "image_gcs_path": gs_uri, # CFP service expects image_gcs_path
                "request_id": f"req-{request_id}-{new_img.id}"
            }
        else: # OCT
            service_url = f"{OCT_SERVICE_URL}/predict/infer"
            payload = {
                "image_url": gs_uri
            }

        response = requests.post(
            service_url,
            json=payload,
            timeout=300
        )
        
        if response.status_code == 200:
            result = response.json()
            
            result_record.status = InferStatusEnum.success
            result_record.result_json = result
        else:
            result_record.status = InferStatusEnum.failed
            result = {"error": f"AI service returned {response.status_code}", "detail": response.text}
            result_record.result_json = result
            
    except Exception as e:
        logging.error(f"Error calling AI service: {e}")
        result_record.status = InferStatusEnum.failed
        result_record.result_json = {"error": str(e)}

    # 4. Final Commit
    try:
        db.session.commit()
    except Exception as e:
        db.session.rollback()
        logging.error(f"Error saving to database: {e}")
        return jsonify({"error": "Failed to save result to database", "detail": str(e)}), 500

    return jsonify({
        "image_path": image_path,
        "request_id": request_id,
        "modality": modality,
        "ai_result": format_gcs_to_http(result_record.result_json),
        "status": result_record.status.value
    })



@app.get("/debug")
def debug():
    # Test GCS connection
    gcs_status = "Unknown"
    test_signed_url = "N/A"
    sign_error = "None"
    
    if GCS_BUCKET_NAME:
        try:
            bucket = storage_client.get_bucket(GCS_BUCKET_NAME)
            gcs_status = f"Accessible (Location: {bucket.location})"
            # Test signing a dummy path
            test_signed_url = generate_signed_url("test_ping.png")
            if test_signed_url and "storage.googleapis.com" in test_signed_url and "X-Goog-Algorithm=" not in test_signed_url:
                sign_error = "URL generated but missing signing parameters (IAM role likely missing)"
        except Exception as e:
            gcs_status = f"Error: {str(e)}"
            sign_error = str(e)

    # Database Masking
    masked_uri = str(MYSQL_URI)
    if DB_PASS and DB_PASS in masked_uri:
        masked_uri = masked_uri.replace(DB_PASS, "********")

    return {
        "status": "online",
        "env": {
            "env_file_exists": os.path.exists(env_path),
            "gcs_bucket": GCS_BUCKET_NAME,
            "instance_connection": INSTANCE_CONNECTION_NAME,
            "ai_service_url": AI_SERVICE_URL
        },
        "gcs_diagnostics": {
            "connection": gcs_status,
            "calculated_email": get_service_account_email(),
            "test_sign_result": test_signed_url,
            "last_sign_error": sign_error
        },
        "database": {
            "uri": masked_uri,
            "sqlalchemy_type": str(type(db))
        },
        "session": {
            "flask_type": str(type(session)),
            "beaker_active": "beaker.session" in request.environ
        }
    }

@app.get("/error-signing-image")
def error_signing_image():
    err = request.args.get("error", "Unknown signing error")
    return f"<h3>Image Signing Failed</h3><p>Error: {err}</p><p><b>Next Step:</b> Please ensure the <b>'IAM Service Account Credentials API'</b> is enabled in your Google Cloud Project library, and that the service account has the <b>'Service Account Token Creator'</b> role on the project.</p>", 500

# start the app
if '__main__' == __name__:
    app.run(debug=True, port=8000)


