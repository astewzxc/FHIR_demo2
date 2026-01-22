import { useState, useEffect } from 'react';
import FHIR from 'fhirclient';
import './App.css';

function App() {
    const [patient, setPatient] = useState(null);
    const [practitioner, setPractitioner] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [selectedFile, setSelectedFile] = useState(null);
    const [uploadStatus, setUploadStatus] = useState("");
    const [aiResult, setAiResult] = useState(null);


    const handleFileChange = (event) => {
        setSelectedFile(event.target.files[0]);
    };

    const handleUpload = async () => {
        if (!selectedFile) {
            setUploadStatus("Please select a file first.");
            return;
        }

        const formData = new FormData();
        formData.append("file", selectedFile);

        try {
            setUploadStatus("Uploading...");
            const response = await fetch("/upload", {
                method: "POST",
                body: formData,
            });

            if (response.ok) {
                const data = await response.json();
                setUploadStatus("Upload successful. Running AI inference...");

                // Trigger AI Prediction
                const predictResponse = await fetch("/api/predict", {
                    method: "POST",
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        image_path: data.file_path,
                        patient_id: patient?.id // Pass patient ID
                    }),
                });


                if (predictResponse.ok) {
                    const predictData = await predictResponse.json();
                    setAiResult(predictData.ai_result);
                    setUploadStatus("Prediction complete.");
                } else {
                    const err = await predictResponse.json();
                    setUploadStatus("AI Inference failed: " + (err.detail || "Unknown error"));
                }
            } else {
                setUploadStatus("Upload failed.");
            }
        } catch (error) {
            console.error("Error during upload/predict:", error);
            setUploadStatus("Error processing image.");
        }
    };


    useEffect(() => {
        FHIR.oauth2.ready()
            .then(client => {
                let patientData = null;
                let practitionerData = null;

                // Get Patient
                const p1 = client.patient.read().then(
                    (pt) => {
                        setPatient(pt);
                        patientData = pt;
                    },
                    (err) => setError("Could not fetch patient: " + err)
                );

                // Get Provider (User) - if available
                let p2 = Promise.resolve();
                if (client.user.id) {
                    p2 = client.user.read().then(
                        (user) => {
                            setPractitioner(user);
                            practitionerData = user;
                        },
                        (err) => console.log("Could not fetch user: " + err)
                    );
                }

                Promise.all([p1, p2]).then(() => {
                    setLoading(false);
                    // After both are fetched, send to backend
                    if (patientData || practitionerData) {
                        fetch('/api/save-data', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                            },
                            body: JSON.stringify({
                                patient: patientData,
                                practitioner: practitionerData,
                                timestamp: new Date().toISOString()
                            }),
                        })
                            .then(response => response.json())
                            .then(data => console.log('Data saved to backend:', data))
                            .catch((error) => console.error('Error saving data:', error));
                    }
                });
            })
            .catch((err) => {
                console.error(err);
                setLoading(false);
                setError("SMART authorization not found. Please launch via a SMART Launcher.");
            });
    }, []);

    if (loading) return <div>Loading SMART Context...</div>;
    if (error) return <div className="error">{error}</div>;

    return (
        <div className="container">
            <h1>SMART on FHIR Demo</h1>

            <div className="card">
                <h2>Patient Data</h2>
                {patient ? (
                    <div>
                        <p><strong>Name:</strong> {patient.name?.[0]?.text || `${patient.name?.[0]?.given?.join(" ")} ${patient.name?.[0]?.family}`}</p>
                        <p><strong>Gender:</strong> {patient.gender}</p>
                        <p><strong>DOB:</strong> {patient.birthDate}</p>
                        <p><strong>ID:</strong> {patient.id}</p>
                    </div>
                ) : (
                    <p>No patient selected.</p>
                )}
            </div>

            <div className="card">
                <h2>Provider Data</h2>
                {practitioner ? (
                    <div>
                        <p><strong>Name:</strong> {practitioner.name?.[0]?.text || `${practitioner.name?.[0]?.given?.join(" ")} ${practitioner.name?.[0]?.family}`}</p>
                        <p><strong>ID:</strong> {practitioner.id}</p>
                    </div>
                ) : (
                    <p>Provider data not available (check scopes).</p>
                )}
            </div>

            <div className="card">
                <h2>AI Inference Results</h2>
                {patient && (
                    <p><strong>Patient ID:</strong> {patient.id}</p>
                )}
                {aiResult ? (
                    <div className="result-box">
                        <p><strong>AI Outcome:</strong></p>
                        <pre style={{ textAlign: 'left', backgroundColor: '#f4f4f4', padding: '10px' }}>
                            {JSON.stringify(aiResult, null, 2)}
                        </pre>
                    </div>
                ) : (
                    <p>Upload an image to see the AI analysis result.</p>
                )}
            </div>

            <div className="card">
                <h2>Image Upload</h2>
                <input type="file" onChange={handleFileChange} />
                <button onClick={handleUpload} style={{ marginLeft: '10px' }}>Upload & Predict</button>
                {uploadStatus && <p>{uploadStatus}</p>}
            </div>

        </div>
    );
}

export default App;
