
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
        try:
            result = conn.execute(text("DESCRIBE eye_diseases"))
            print("Table: eye_diseases")
            for row in result:
                print(f" - {row[0]} ({row[1]})")
            
            result = conn.execute(text("DESCRIBE disease_symptoms"))
            print("\nTable: disease_symptoms")
            for row in result:
                print(f" - {row[0]} ({row[1]})")
        except Exception as e:
            print(f"Error: {e}")
