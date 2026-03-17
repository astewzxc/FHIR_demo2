
import os
import sys
import logging

# Silence standard logging
logging.basicConfig(level=logging.INFO)

# Add backend to path
sys.path.append(os.path.join(os.getcwd(), 'backend'))
from flask_app import app
from data_model import db, EyeDisease, DiseaseSymptom

DISEASES = [
    {
        "disease_id": "DR",
        "name_zh": "糖尿病視網膜病變",
        "name_en": "Diabetic Retinopathy",
        "description": "糖尿病視網膜病變 (Diabetic Retinopathy) 是由於糖尿病長期血糖控制不佳，導致視網膜微血管損傷。這是成年人失明的主要原因之一。",
        "symptoms": ["視力模糊", "視野出現黑點 (飛蚊症)", "視野中心暗影", "辨色力下降"]
    },
    {
        "disease_id": "AMD",
        "name_zh": "老年性黃斑部病變",
        "name_en": "Age-related Macular Degeneration",
        "description": "老年性黃斑部病變 (Age-related Macular Degeneration) 是黃斑部細胞受損導致的視力退化。黃斑部負責視野中心的精密視力。",
        "symptoms": ["視物變形 (直線看成曲線)", "視野中心模糊或有黑影", "對比敏感度下降", "閱讀需要更強的光線"]
    },
    {
        "disease_id": "Glaucoma",
        "name_zh": "青光眼",
        "name_en": "Glaucoma",
        "description": "青光眼 (Glaucoma) 通常是由於眼壓過高導致視神經受損。若不治療，會導致視野縮小最終失明，被稱為「視力的小偷」。",
        "symptoms": ["視野周邊逐漸縮小 (管狀視野)", "夜晚看燈光有彩虹圈", "眼球脹痛", "伴隨頭痛、嘔吐 (急性期)"]
    },
    {
        "disease_id": "DME",
        "name_zh": "糖尿病黃斑部水腫",
        "name_en": "Diabetic Macular Edema",
        "description": "糖尿病黃斑部水腫 (DME) 是糖尿病視網膜病變的併發症，液體滲漏進入黃斑部導致視力下降。",
        "symptoms": ["中心視力下降", "視物變形", "對比敏感度降低", "色彩感知減弱"]
    },
    {
        "disease_id": "Normal",
        "name_zh": "無顯著病徵",
        "name_en": "Normal",
        "description": "視網膜結構完整，未發現顯著的病理性病變或異常徵兆。",
        "symptoms": ["視力正常", "無視野異常"]
    }
]

def seed():
    with app.app_context():
        try:
            # Clear existing data
            db.session.execute(db.text("SET FOREIGN_KEY_CHECKS = 0"))
            db.session.execute(db.text("DELETE FROM disease_symptoms"))
            db.session.execute(db.text("DELETE FROM eye_diseases"))
            db.session.execute(db.text("SET FOREIGN_KEY_CHECKS = 1"))
            db.session.commit()
            print("Cleared existing disease tables.")
        except Exception as e:
            print(f"Error resetting tables: {e}")
            db.session.rollback()

        for d_data in DISEASES:
            # Check if exists (though we cleared)
            disease = EyeDisease(
                disease_id=d_data["disease_id"],
                name_zh=d_data["name_zh"],
                name_en=d_data["name_en"],
                description=d_data["description"]
            )
            db.session.add(disease)
            db.session.flush()
            
            for s_text in d_data["symptoms"]:
                s = DiseaseSymptom(disease_id=disease.disease_id, symptom_description=s_text)
                db.session.add(s)
            
            print(f"Seeded: {d_data['disease_id']} ({d_data['name_zh']})")
        
        db.session.commit()
        print("Seeding completed successfully.")

if __name__ == "__main__":
    seed()
