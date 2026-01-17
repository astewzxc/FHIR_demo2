#!/usr/bin/env python3

import logging
import os
from flask import Flask, send_from_directory, request, jsonify, session
from flaskbeaker import FlaskBeaker 

# app setup
# Sent static_folder to the vite build output
app = Flask(__name__, static_folder="../frontend/dist", static_url_path="/")
app.config['UPLOAD_FOLDER'] = os.path.join(os.getcwd(), 'uploads')
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

FlaskBeaker.setup_app(app)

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
        file.save(os.path.join(app.config['UPLOAD_FOLDER'], filename))
        return jsonify({'message': 'File uploaded successfully', 'filename': filename}), 200

@app.route("/api/save-data", methods=["POST"])
def save_data():
    data = request.json
    logging.info(f"Received data: {data}")
    # You can process or save the data here
    return jsonify({"status": "success", "message": "Data received", "received": data}), 200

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

