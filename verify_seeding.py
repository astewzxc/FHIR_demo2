
import os
import sys
from dotenv import load_dotenv

# Add backend to path
sys.path.append(os.path.join(os.getcwd(), 'backend'))
from flask_app import app
from data_model import EyeDisease

with app.app_context():
    ds = EyeDisease.query.all()
    print(f"Total diseases seeded: {len(ds)}")
    for d in ds:
        print(f" - [{d.disease_id}] {d.name_zh} ({d.name_en}): {len(d.symptoms)} symptoms")
