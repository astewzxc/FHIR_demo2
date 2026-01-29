
import os
import sys
import logging
logging.getLogger().setLevel(logging.WARNING)

from dotenv import load_dotenv

# Add backend to path
sys.path.append(os.path.join(os.getcwd(), 'backend'))
from flask_app import app
from data_model import db, EyeDisease, DiseaseSymptom
from sqlalchemy import inspect

with app.app_context():
    inst = inspect(db.engine)
    for table_name in ["eye_diseases", "disease_symptoms"]:
        columns = inst.get_columns(table_name)
        print(f"Table: {table_name}")
        for column in columns:
            print(f" - {column['name']}")
