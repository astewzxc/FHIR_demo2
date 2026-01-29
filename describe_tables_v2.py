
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
        with open("raw_schema.txt", "w", encoding="utf-8") as f:
            try:
                result = conn.execute(text("DESCRIBE eye_diseases"))
                f.write("Table: eye_diseases\n")
                for row in result:
                    f.write(f" - {row[0]} ({row[1]})\n")
                
                result = conn.execute(text("DESCRIBE disease_symptoms"))
                f.write("\nTable: disease_symptoms\n")
                for row in result:
                    f.write(f" - {row[0]} ({row[1]})\n")
            except Exception as e:
                f.write(f"Error: {e}\n")
