
import os
from dotenv import load_dotenv
from sqlalchemy import create_engine, inspect, text

# Load environment variables
env_path = os.path.join('backend', '.env')
load_dotenv(env_path)

db_uri = os.getenv('MYSQL_URI')
print(f"Connecting to: {db_uri}")

try:
    engine = create_engine(db_uri)
    inspector = inspect(engine)
    
    tables = inspector.get_table_names()
    print(f"Tables found: {tables}")
    
    for table_name in ['eye_diseases', 'disease_symptoms']:
        if table_name in tables:
            print(f"\nSchema for table '{table_name}':")
            columns = inspector.get_columns(table_name)
            for column in columns:
                print(f"  - {column['name']} ({column['type']})")
        else:
            print(f"\nTable '{table_name}' NOT found in current database.")
            
    # Also check if they exist in other databases
    with engine.connect() as conn:
        dbs = conn.execute(text("SHOW DATABASES")).fetchall()
        print(f"\nAvailable databases: {[db[0] for db in dbs]}")

except Exception as e:
    print(f"Error: {e}")
