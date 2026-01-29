
import os
import sys
import logging
# Silence logging
logging.getLogger().setLevel(logging.WARNING)

from dotenv import load_dotenv

# Add backend to path
sys.path.append(os.path.join(os.getcwd(), 'backend'))
from flask_app import app
from data_model import db, EyeDisease

with app.app_context():
    diseases = EyeDisease.query.all()
    print(f"TOTAL_COUNT: {len(diseases)}")
    for d in diseases:
        print(f"NAME: '{d.name}'")
