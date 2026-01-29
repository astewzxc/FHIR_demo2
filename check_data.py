
import os
import sys
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Add backend to path
sys.path.append(os.path.join(os.getcwd(), 'backend'))
from flask_app import app
from data_model import db, EyeDisease, DiseaseSymptom

with app.app_context():
    print(f"Database URI: {app.config['SQLALCHEMY_DATABASE_URI']}")
    diseases = EyeDisease.query.all()
    print(f"Total Diseases: {len(diseases)}")
    for d in diseases:
        print(f"ID: {d.id}, Name: {d.name}, Description: {d.description[:30]}...")
        for s in d.symptoms:
            print(f"  - Symptom: {s.symptom_text}")
