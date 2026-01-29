
import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
import sys

# Add backend to path to import models
sys.path.append(os.path.join(os.getcwd(), 'backend'))
from data_model import db, EyeDisease, DiseaseSymptom

# Load environment variables
env_path = os.path.join('backend', '.env')
load_dotenv(env_path)

db_uri = os.getenv('MYSQL_URI')
engine = create_engine(db_uri)
Session = sessionmaker(bind=engine)
session = Session()

def seed_data():
    try:
        # Check if DR exists
        dr = session.query(EyeDisease).filter_by(name='DR').first()
        if not dr:
            dr = EyeDisease(name='DR', description='糖尿病視網膜病變 (Diabetic Retinopathy) 是由於長期血糖控制不佳，導致視網膜微血管損傷。')
            session.add(dr)
            session.flush()
            
            symptoms = [
                '視力模糊',
                '視野中出現漂浮物 (飛蚊症)',
                '對比敏感度下降',
                '視野中心出現暗點'
            ]
            for s in symptoms:
                session.add(DiseaseSymptom(disease_id=dr.id, symptom_text=s))
        
        # AMD
        amd = session.query(EyeDisease).filter_by(name='AMD').first()
        if not amd:
            amd = EyeDisease(name='AMD', description='老年性黃斑部病變 (Age-related Macular Degeneration) 是造成老年人失明的主要原因之一。')
            session.add(amd)
            session.flush()
            
            symptoms = [
                '視野中心模糊或扭曲',
                '讀取困難',
                '顏色辨識能力下降',
                '物體看起來比實際小'
            ]
            for s in symptoms:
                session.add(DiseaseSymptom(disease_id=amd.id, symptom_text=s))

        # Glaucoma
        glaucoma = session.query(EyeDisease).filter_by(name='Glaucoma').first()
        if not glaucoma:
            glaucoma = EyeDisease(name='Glaucoma', description='青光眼 (Glaucoma) 是一組導致視神經受損的疾病，通常與眼壓升高有關。')
            session.add(glaucoma)
            session.flush()
            
            symptoms = [
                '周邊視野縮小 (管狀視野)',
                '夜晚視力下降',
                '看到虹視 (燈光周圍有彩虹圈)',
                '嚴重時伴隨頭痛、噁心'
            ]
            for s in symptoms:
                session.add(DiseaseSymptom(disease_id=glaucoma.id, symptom_text=s))

        session.commit()
        print("Database seeded successfully!")
    except Exception as e:
        session.rollback()
        print(f"Error seeding database: {e}")
    finally:
        session.close()

if __name__ == "__main__":
    seed_data()
