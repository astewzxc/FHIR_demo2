
import os
from dotenv import load_dotenv
from sqlalchemy import create_engine, text

# Load environment variables
env_path = os.path.join('backend', '.env')
load_dotenv(env_path)

db_uri = os.getenv('MYSQL_URI')
# Start with a generic URI to list databases
base_uri = db_uri.split('/')[0] + '//' + db_uri.split('//')[1].split('/')[0]
engine = create_engine(base_uri)

try:
    with engine.connect() as conn:
        dbs = conn.execute(text("SHOW DATABASES")).fetchall()
        for db_row in dbs:
            db_name = db_row[0]
            if db_name in ['information_schema', 'mysql', 'performance_schema', 'sys']:
                continue
            print(f"\nDatabase: {db_name}")
            try:
                tables = conn.execute(text(f"SHOW TABLES FROM {db_name}")).fetchall()
                for table_row in tables:
                    table_name = table_row[0]
                    print(f"  - {table_name}")
                    # If it's one of our target tables, show schema
                    if table_name in ['eye_diseases', 'disease_symptoms']:
                        columns = conn.execute(text(f"DESCRIBE {db_name}.{table_name}")).fetchall()
                        for col in columns:
                            print(f"    * {col[0]} ({col[1]})")
            except Exception as e:
                print(f"  Error listing tables: {e}")
except Exception as e:
    print(f"Error: {e}")
