#!/usr/bin/env python3

import logging
import os
from flask import Flask, send_from_directory, request, jsonify, session
from flaskbeaker import FlaskBeaker 
import requests

# app setup
# Sent static_folder to the vite build output
app = Flask(__name__, static_folder="../frontend/dist", static_url_path="/")
app.config['UPLOAD_FOLDER'] = os.path.join(os.getcwd(), 'uploads')
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

FlaskBeaker.setup_app(app)

AI_SERVICE_URL = "http://127.0.0.1:8001/infer"
# CFP_AI_SERVICE_URL = "https://cji102-model-test-133954051088.asia-east1.run.app/predict/cfp"
# OCT_AI_SERVICE_URL = "https://cji102-model-test-133954051088.asia-east1.run.app/predict/oct"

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
    logging.info(f"Received data: {data}")
    # You can process or save the data here
    return jsonify({"status": "success", "message": "Data received", "received": data}), 200

@app.post("/api/predict")
def predict():
    data = request.get_json(silent=True) or {}
    image_path = data.get("image_path")
    if not image_path:
        return jsonify({"error": "image_path is required"}), 400

    # try:
    #     # Flask -> FastAPI (AI Service)
    #     resp = requests.post(
    #         AI_SERVICE_URL,
    #         json={"image_url": image_path}, # Assuming AI takes path in JSON
    #         timeout=300,
    #     )
    #     resp.raise_for_status()
    #     result = resp.json()
    # except Exception as e:
    #     logging.error(f"AI service error: {e}")
    #     # result = "AI service error or not running. (Mocked result for demo purposes)"
    #     # For evaluation, let's keep it strict or provide a clearer error
    #     return jsonify({"error": "AI service error", "detail": str(e)}), 502
    
    result = {"test": "response"}
    return jsonify({
        "image_path": image_path,
        "ai_result": result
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

