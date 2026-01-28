import { useState, useEffect } from 'react';
import FHIR from 'fhirclient';
import './App.css';

function App() {
    const [patient, setPatient] = useState(null);
    const [practitioner, setPractitioner] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Recording states
    const [selectedRecord, setSelectedRecord] = useState(null);
    const [history, setHistory] = useState([]);
    const [showHistoryModal, setShowHistoryModal] = useState(false);
    const [isPractitioner, setIsPractitioner] = useState(false);
    const [selectedLateral, setSelectedLateral] = useState("Left");

    // States for OCT
    const [octFile, setOctFile] = useState(null);
    const [octStatus, setOctStatus] = useState("");

    // States for CFP
    const [cfpFile, setCfpFile] = useState(null);
    const [cfpStatus, setCfpStatus] = useState("");

    const fetchLatestRecord = async (patientId) => {
        try {
            const response = await fetch(`/api/requests/latest/${patientId}`);
            if (response.ok) {
                const data = await response.json();
                setSelectedRecord(data);
            } else {
                setSelectedRecord(null);
            }
        } catch (err) {
            console.error("Error fetching latest record:", err);
        }
    };

    const fetchHistory = async () => {
        if (!patient?.id) return;
        try {
            const response = await fetch(`/api/requests/history/${patient.id}`);
            if (response.ok) {
                const data = await response.json();
                setHistory(data);
                setShowHistoryModal(true);
            }
        } catch (err) {
            console.error("Error fetching history:", err);
        }
    };

    const handleCreateRecord = async () => {
        if (!patient?.id) return;
        try {
            const response = await fetch("/api/requests/new", {
                method: "POST",
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    patient_id: patient.id,
                    eye_lateral: selectedLateral
                })
            });
            if (response.ok) {
                const data = await response.json();
                alert(`New diagnostic record created for ${selectedLateral} eye!`);
                fetchLatestRecord(patient.id);
            }
        } catch (err) {
            console.error("Error creating record:", err);
        }
    };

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

        if (!selectedFile) {
            setStatus("Please select a file first.");
            return;
        }
        if (!selectedRecord?.request_id) {
            setStatus("Please create a diagnostic record first.");
            return;
        }

        const formData = new FormData();
        formData.append("file", selectedFile);
        formData.append("modality", type); // Add modality (OCT or CFP)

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
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        image_path: data.file_path,
                        request_id: selectedRecord.request_id,
                        image_type: type
                    }),
                });

                if (predictResponse.ok) {
                    setStatus("Prediction complete.");
                    fetchLatestRecord(patient.id); // Refresh to show results
                } else {
                    const err = await predictResponse.json();
                    setStatus("AI Inference failed: " + (err.detail || err.error || "Unknown error"));
                }
            } else {
                const err = await response.json();
                setStatus("Upload failed: " + (err.detail || err.error || "Unknown error"));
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
                        fetchLatestRecord(pt.id);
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
                            setIsPractitioner(user.resourceType === 'Practitioner');
                        },
                        (err) => console.log("Could not fetch user: " + err)
                    );
                }

                Promise.all([p1, p2]).then(() => {
                    setLoading(false);
                    // After both are fetched, send to backend
                    // if (patientData || practitionerData) {
                    //     fetch('/api/save-data', {
                    //         method: 'POST',
                    //         headers: { 'Content-Type': 'application/json' },
                    //         body: JSON.stringify({
                    //             patient: patientData,
                    //             practitioner: practitionerData,
                    //             timestamp: new Date().toISOString()
                    //         }),
                    //     })
                    //         .then(response => response.json())
                    //         .then(data => console.log('Data saved to backend:', data))
                    //         .catch((error) => console.error('Error saving data:', error));
                    // }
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

    const octData = selectedRecord?.images?.find(img => img.modality === 'OCT');
    const cfpData = selectedRecord?.images?.find(img => img.modality === 'CFP');

    return (
        <div className="container">
            <div className="header">
                <h1>SMART on FHIR Demo</h1>
                <div className="header-buttons">
                    <button onClick={fetchHistory} className="history-btn">查詢歷史紀錄</button>
                    {isPractitioner && (
                        <div className="new-record-box">
                            <select
                                value={selectedLateral}
                                onChange={(e) => setSelectedLateral(e.target.value)}
                                className="lateral-select"
                            >
                                <option value="Left">左眼 (Left)</option>
                                <option value="Right">右眼 (Right)</option>
                            </select>
                            <button onClick={handleCreateRecord} className="new-record-btn">新增診斷紀錄</button>
                        </div>
                    )}
                </div>
            </div>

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
                    <h2>User Role: {practitioner?.resourceType || "Unknown"}</h2>
                    {practitioner ? (
                        <div>
                            <p><strong>Name:</strong> {practitioner.name?.[0]?.text || `${practitioner.name?.[0]?.given?.join(" ")} ${practitioner.name?.[0]?.family}`}</p>
                            <p><strong>ID:</strong> {practitioner.id}</p>
                        </div>
                    ) : (
                        <p>Role information not available.</p>
                    )}
                </div>
            </div>

            {selectedRecord ? (
                <div className="record-details">
                    <h3>診斷紀錄 (ID: {selectedRecord.request_id}) - {new Date(selectedRecord.created_at).toLocaleString()}</h3>
                    <p className="lateral-badge">眼睛部位: <strong>{selectedRecord.eye_lateral}</strong></p>
                </div>
            ) : (
                <div className="record-details">
                    <p>尚未選擇任何診斷紀錄。</p>
                </div>
            )}

            <div className="analysis-row">
                {/* OCT Column */}
                <div className="analysis-column">
                    <div className="card">
                        <h2>OCT AI Inference</h2>
                        {isPractitioner && selectedRecord && (
                            <div className="upload-box">
                                <input type="file" onChange={(e) => handleFileChange(e, 'OCT')} />
                                <button onClick={() => handleUpload('OCT')} className="primary-btn">Upload & Predict OCT</button>
                                {octStatus && <p className="status-text">{octStatus}</p>}
                            </div>
                        )}

                        {octData ? (
                            <div className="result-box">
                                <p><strong>OCT Outcome:</strong></p>
                                <div className="image-container">
                                    <img src={octData.image_url} alt="OCT Analysis" className="analyzed-image" />
                                </div>
                                {octData.result ? (
                                    <div style={{ marginTop: '20px', background: 'white', padding: '24px', borderRadius: '12px', border: '1px solid #eef2f6', textAlign: 'left', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                                        {octData.result.analysis ? (
                                            <>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
                                                    {octData.result.analysis.high_risk?.map((risk, i) => (
                                                        <span key={i} style={{ padding: '4px 12px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: '700', background: '#fff5f5', color: '#e53e3e', border: '1px solid #feb2b2' }}>
                                                            ⚠️ {risk.name} ({(risk.prob * 100).toFixed(1)}%)
                                                        </span>
                                                    ))}
                                                    {octData.result.analysis.low_risk?.map((risk, i) => (
                                                        <span key={i} style={{ padding: '4px 12px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: '700', background: '#f0fff4', color: '#38a169', border: '1px solid #9ae6b4' }}>
                                                            ✅ {risk.name}
                                                        </span>
                                                    ))}
                                                </div>
                                                <div style={{ fontSize: '1.1rem', lineHeight: '1.6', background: '#f8fbff', color: '#2c3e50', padding: '15px', borderRadius: '8px', borderLeft: '5px solid #48c774', marginBottom: '20px', whiteSpace: 'pre-line' }}>
                                                    {octData.result.analysis.diagnosis_text}
                                                </div>
                                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '15px', marginTop: '15px' }}>
                                                    {octData.result.images?.cam_url && (
                                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                                                            <img src={octData.result.images.cam_url} alt="CAM" style={{ width: '100%', borderRadius: '8px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }} />
                                                            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: '#64748b', marginTop: '8px' }}>Heatmap (CAM)</span>
                                                        </div>
                                                    )}
                                                    {octData.result.images?.yolo_url && (
                                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                                                            <img src={octData.result.images.yolo_url} alt="YOLO" style={{ width: '100%', borderRadius: '8px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }} />
                                                            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: '#64748b', marginTop: '8px' }}>Detection (YOLO)</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </>
                                        ) : (
                                            <pre className="result-pre">
                                                {JSON.stringify(octData.result, null, 2)}
                                            </pre>
                                        )}
                                    </div>
                                ) : (
                                    <p className="analyzing-text">分析中...</p>
                                )}
                            </div>
                        ) : (
                            !isPractitioner && <p className="analyzing-text">分析中...</p>
                        )}
                        {isPractitioner && !octData && (
                            <p className="placeholder-text">Upload an OCT image to see result.</p>
                        )}
                    </div>
                </div>

                {/* CFP Column */}
                <div className="analysis-column">
                    <div className="card">
                        <h2>CFP AI Inference</h2>
                        {isPractitioner && selectedRecord && (
                            <div className="upload-box">
                                <input type="file" onChange={(e) => handleFileChange(e, 'CFP')} />
                                <button onClick={() => handleUpload('CFP')} className="primary-btn">Upload & Predict CFP</button>
                                {cfpStatus && <p className="status-text">{cfpStatus}</p>}
                            </div>
                        )}

                        {cfpData ? (
                            <div className="result-box">
                                <p><strong>CFP Outcome:</strong></p>
                                <div className="image-container">
                                    <img src={cfpData.image_url} alt="CFP Analysis" className="analyzed-image" />
                                </div>
                                {cfpData.result ? (
                                    <div style={{ marginTop: '20px', background: 'white', padding: '24px', borderRadius: '12px', border: '1px solid #eef2f6', textAlign: 'left', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
                                        {cfpData.result.analysis ? (
                                            <>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
                                                    {cfpData.result.analysis.high_risk?.map((risk, i) => (
                                                        <span key={i} style={{ padding: '4px 12px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: '700', background: '#fff5f5', color: '#e53e3e', border: '1px solid #feb2b2' }}>
                                                            ⚠️ {risk.name} ({(risk.prob * 100).toFixed(1)}%)
                                                        </span>
                                                    ))}
                                                    {cfpData.result.analysis.low_risk?.map((risk, i) => (
                                                        <span key={i} style={{ padding: '4px 12px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: '700', background: '#f0fff4', color: '#38a169', border: '1px solid #9ae6b4' }}>
                                                            ✅ {risk.name}
                                                        </span>
                                                    ))}
                                                </div>
                                                <div style={{ fontSize: '1.1rem', lineHeight: '1.6', background: '#f8fbff', color: '#2c3e50', padding: '15px', borderRadius: '8px', borderLeft: '5px solid #48c774', marginBottom: '20px', whiteSpace: 'pre-line' }}>
                                                    {cfpData.result.analysis.diagnosis_text}
                                                </div>
                                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '15px', marginTop: '15px' }}>
                                                    {cfpData.result.images?.cam_url && (
                                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                                                            <img src={cfpData.result.images.cam_url} alt="CAM" style={{ width: '100%', borderRadius: '8px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }} />
                                                            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: '#64748b', marginTop: '8px' }}>Heatmap (CAM)</span>
                                                        </div>
                                                    )}
                                                    {cfpData.result.images?.yolo_url && (
                                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                                                            <img src={cfpData.result.images.yolo_url} alt="YOLO" style={{ width: '100%', borderRadius: '8px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }} />
                                                            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: '#64748b', marginTop: '8px' }}>Detection (YOLO)</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </>
                                        ) : (
                                            <pre className="result-pre">
                                                {JSON.stringify(cfpData.result, null, 2)}
                                            </pre>
                                        )}
                                    </div>
                                ) : (
                                    <p className="analyzing-text">分析中...</p>
                                )}
                            </div>
                        ) : (
                            !isPractitioner && <p className="analyzing-text">分析中...</p>
                        )}
                        {isPractitioner && !cfpData && (
                            <p className="placeholder-text">Upload a CFP image to see result.</p>
                        )}
                    </div>
                </div>
            </div>

            {/* History Modal */}
            {showHistoryModal && (
                <div className="modal-overlay">
                    <div className="modal-content">
                        <h2>診斷歷史紀錄</h2>
                        <div className="history-list">
                            {history.length > 0 ? history.map(req => (
                                <div key={req.request_id} className="history-item" onClick={() => {
                                    setSelectedRecord(req);
                                    setShowHistoryModal(false);
                                }}>
                                    <p><strong>ID:</strong> {req.request_id} <span className="lateral-small-badge">{req.eye_lateral}</span></p>
                                    <p><strong>日期:</strong> {new Date(req.created_at).toLocaleString()}</p>
                                    <p><strong>影像數量:</strong> {req.images.length}</p>
                                </div>
                            )) : (
                                <p>無歷史紀錄</p>
                            )}
                        </div>
                        <button className="close-btn" onClick={() => setShowHistoryModal(false)}>關閉</button>
                    </div>
                </div>
            )}

        </div>
    );
}




export default App;
