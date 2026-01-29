
import os
import sys
import logging
logging.getLogger().setLevel(logging.WARNING)

from dotenv import load_dotenv

# Add backend to path
sys.path.append(os.path.join(os.getcwd(), 'backend'))
from flask_app import app
from data_model import db
from sqlalchemy import inspect

with app.app_context():
    inst = inspect(db.engine)
    with open("schema_dump.txt", "w", encoding="utf-8") as f:
        for table_name in inst.get_table_names():
            if table_name in ["eye_diseases", "disease_symptoms"]:
                f.write(f"Table: {table_name}\n")
                columns = inst.get_columns(table_name)
                for column in columns:
                    f.write(f" - Column: {column['name']}\n")
                f.write("\n")
