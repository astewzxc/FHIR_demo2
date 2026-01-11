#!/usr/bin/env python3

import logging
from flask import Flask, send_from_directory

# app setup
# Sent static_folder to the vite build output
app = Flask(__name__, static_folder="../frontend/dist", static_url_path="/")

@app.route("/")
@app.route("/index.html")
def index():
    return send_from_directory(app.static_folder, "index.html")

@app.route("/launch.html")
def launch():
    return send_from_directory(app.static_folder, "launch.html")

# start the app
if '__main__' == __name__:
    logging.basicConfig(level=logging.DEBUG)
    app.run(debug=True, port=8000)

