from flask import Flask, request, jsonify
import requests

app = Flask(__name__)

AI_SERVICE_URL = "http://127.0.0.1:8001/infer"

@app.post("/api/predict")
def predict():
    data = request.get_json(silent=True) or {}
    image_url = data.get("image_url")
    # image_url = "uploads\1.jpg"
    if not image_url:
        return jsonify({"error": "image_url is required"}), 400

    try:
        # Flask -> FastAPI
        resp = requests.post(
            AI_SERVICE_URL,
            json={"image_url": image_url},
            timeout=300,
        )
        resp.raise_for_status()
    except requests.exceptions.Timeout:
        return jsonify({"error": "AI service timeout"}), 504
    except requests.exceptions.RequestException as e:
        return jsonify({"error": "AI service error", "detail": str(e)}), 502

    result = resp.json()
    return jsonify({
        "image_url": image_url,
        "ai_result": result
    })
