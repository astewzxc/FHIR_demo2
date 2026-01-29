
import os
from dotenv import load_dotenv
from sqlalchemy import create_engine, text

# Load environment variables
env_path = os.path.join('backend', '.env')
load_dotenv(env_path)

db_uri = os.getenv('MYSQL_URI')
engine = create_engine(db_uri)

def probe_table(table_name):
    try:
        with engine.connect() as conn:
            result = conn.execute(text(f"SELECT * FROM {table_name} LIMIT 1"))
            print(f"\nTable '{table_name}' found!")
            print(f"Columns: {result.keys()}")
            row = result.fetchone()
            if row:
                print(f"Sample row: {row._asdict()}")
            else:
                print("Table is empty.")
    except Exception as e:
        print(f"\nError probing '{table_name}': {e}")

probe_table('eye_diseases')
probe_table('disease_symptoms')
