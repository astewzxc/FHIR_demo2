import { useState, useEffect } from 'react';
import FHIR from 'fhirclient';
import './App.css';

function App() {
    const [patient, setPatient] = useState(null);
    const [practitioner, setPractitioner] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // States for OCT
    const [octFile, setOctFile] = useState(null);
    const [octStatus, setOctStatus] = useState("");
    const [octResult, setOctResult] = useState(null);

    // States for CFP
    const [cfpFile, setCfpFile] = useState(null);
    const [cfpStatus, setCfpStatus] = useState("");
    const [cfpResult, setCfpResult] = useState(null);

    const handleFileChange = (event, type) => {
        if (type === 'OCT') {
            setOctFile(event.target.files[0]);
        } else {
            setCfpFile(event.target.files[0]);
        }
    };

    const handleUpload = async (type) => {
        const selectedFile = type === 'OCT' ? octFile : cfpFile;
        const setStatus = type === 'OCT' ? setOctStatus : setCfpStatus;
        const setResult = type === 'OCT' ? setOctResult : setCfpResult;

        if (!selectedFile) {
            setStatus("Please select a file first.");
            return;
        }

        const formData = new FormData();
        formData.append("file", selectedFile);

        try {
            setStatus("Uploading...");
            const response = await fetch("/upload", {
                method: "POST",
                body: formData,
            });

            if (response.ok) {
                const data = await response.json();
                setStatus("Upload successful. Running AI inference...");

                // Trigger AI Prediction
                const predictResponse = await fetch("/api/predict", {
                    method: "POST",
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        image_path: data.file_path,
                        patient_id: patient?.id, // Pass patient ID
                        image_type: type // Optional: pass type if backend needs it
                    }),
                });

                if (predictResponse.ok) {
                    const predictData = await predictResponse.json();
                    setResult(predictData.ai_result);
                    setStatus("Prediction complete.");
                } else {
                    const err = await predictResponse.json();
                    setStatus("AI Inference failed: " + (err.detail || "Unknown error"));
                }
            } else {
                setStatus("Upload failed.");
            }
        } catch (error) {
            console.error(`Error during ${type} upload/predict:`, error);
            setStatus("Error processing image.");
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

            <div className="info-section">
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
            </div>

            <div className="analysis-row">
                {/* OCT Column */}
                <div className="analysis-column">
                    <div className="card">
                        <h2>OCT AI Inference</h2>
                        <div className="upload-box">
                            <input type="file" onChange={(e) => handleFileChange(e, 'OCT')} />
                            <button onClick={() => handleUpload('OCT')} className="primary-btn">Upload & Predict OCT</button>
                            {octStatus && <p className="status-text">{octStatus}</p>}
                        </div>

                        {octResult ? (
                            <div className="result-box">
                                <p><strong>OCT Outcome:</strong></p>
                                <pre className="result-pre">
                                    {JSON.stringify(octResult, null, 2)}
                                </pre>
                            </div>
                        ) : (
                            <p className="placeholder-text">Upload an OCT image to see result.</p>
                        )}
                    </div>
                </div>

                {/* CFP Column */}
                <div className="analysis-column">
                    <div className="card">
                        <h2>CFP AI Inference</h2>
                        <div className="upload-box">
                            <input type="file" onChange={(e) => handleFileChange(e, 'CFP')} />
                            <button onClick={() => handleUpload('CFP')} className="primary-btn">Upload & Predict CFP</button>
                            {cfpStatus && <p className="status-text">{cfpStatus}</p>}
                        </div>

                        {cfpResult ? (
                            <div className="result-box">
                                <p><strong>CFP Outcome:</strong></p>
                                <pre className="result-pre">
                                    {JSON.stringify(cfpResult, null, 2)}
                                </pre>
                            </div>
                        ) : (
                            <p className="placeholder-text">Upload a CFP image to see result.</p>
                        )}
                    </div>
                </div>
            </div>

        </div>
    );
}


export default App;
