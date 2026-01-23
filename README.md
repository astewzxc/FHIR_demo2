# FHIR_demo2
Manual Verification
Build Frontend: 
    Run npm run build in frontend.
Run Backend:
    Run .\.venv\Scripts\Activate
    Run python backend/flask_app.py
SMART Launch:
    Go to SMART App Launcher.
    Launch Type: Provider EHR Launch (Simulated).
    App URL: http://localhost:8000/launch.html (serving from Flask).
    Verify redirection to Auth.
    Login (standard dummy credentials).
    Verify redirection back to App.
Check Data: Ensure Patient Name and Provider Name are displayed on the screen

test patient id:
5ee05359-57bf-4cee-8e89-91382c07e162
4e8ed886-fd5f-40bb-8feb-f339b04d853a