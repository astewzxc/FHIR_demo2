
import os
import sys
from dotenv import load_dotenv

# Add backend to path
sys.path.append(os.path.join(os.getcwd(), 'backend'))
from flask_app import app
from data_model import db
from sqlalchemy import text

with app.app_context():
    with db.engine.connect() as conn:
        print("Attempting to rename id to disease_id...")
        conn.execute(text("ALTER TABLE eye_diseases CHANGE id disease_id BIGINT UNSIGNED AUTO_INCREMENT"))
        conn.commit()
        print("Success.")
