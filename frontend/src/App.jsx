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

    // UI States
    const [activeTab, setActiveTab] = useState('CFP');

    // CFP Specific Viewer States
    const [showCam, setShowCam] = useState(true);
    const [showYolo, setShowYolo] = useState(false);
    const [camOpacity, setCamOpacity] = useState(0.5);
    const [yoloOpacity, setYoloOpacity] = useState(0.8);
    const [sideBySide, setSideBySide] = useState(false);

    // States for Upload
    const [octFile, setOctFile] = useState(null);
    const [octStatus, setOctStatus] = useState("");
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
        formData.append("modality", type);

        try {
            setStatus("Uploading...");
            const response = await fetch("/upload", {
                method: "POST",
                body: formData,
            });

            if (response.ok) {
                const data = await response.json();
                setStatus("Upload successful. Running AI inference...");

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
                    fetchLatestRecord(patient.id);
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
                const p1 = client.patient.read().then(
                    (pt) => {
                        setPatient(pt);
                        fetchLatestRecord(pt.id);
                    },
                    (err) => setError("Could not fetch patient: " + err)
                );

                let p2 = Promise.resolve();
                if (client.user.id) {
                    p2 = client.user.read().then(
                        (user) => {
                            setPractitioner(user);
                            setIsPractitioner(user.resourceType === 'Practitioner');
                        },
                        (err) => console.log("Could not fetch user: " + err)
                    );
                }

                Promise.all([p1, p2]).then(() => {
                    setLoading(false);
                });
            })
            .catch((err) => {
                console.error(err);
                setLoading(false);
                setError("SMART authorization not found. Please launch via a SMART Launcher.");
            });
    }, []);

    if (loading) return <div className="loading-screen">Loading Medical Environment...</div>;
    if (error) return <div className="error-screen">{error}</div>;

    const cfpData = selectedRecord?.images?.find(img => img.modality === 'CFP');
    const result = cfpData?.result;
    const analysis = result?.analysis;

    return (
        <div className="container">
            <header className="header">
                <div>
                    <h1>AI Medical Diagnosis Support</h1>
                    <p style={{ color: '#666', fontSize: '0.9rem' }}>Smart on FHIR Integrated Platform</p>
                </div>
                <div className="header-buttons">
                    <button onClick={fetchHistory} className="history-btn">歷史紀錄</button>
                    {isPractitioner && (
                        <div className="new-record-box" style={{ marginLeft: '15px' }}>
                            <select
                                value={selectedLateral}
                                onChange={(e) => setSelectedLateral(e.target.value)}
                                className="lateral-select"
                            >
                                <option value="Left">左眼 (Left Eye)</option>
                                <option value="Right">右眼 (Right Eye)</option>
                            </select>
                            <button onClick={handleCreateRecord} className="new-record-btn">新診察</button>
                        </div>
                    )}
                </div>
            </header>

            {/* Patient & Practitioner Info - ALWAYS VISIBLE */}
            <section className="info-section">
                <div className="card">
                    <span className="item-label">Patient Info</span>
                    {patient ? (
                        <div style={{ display: 'flex', gap: '30px' }}>
                            <p><strong>Name:</strong> {patient.name?.[0]?.text}</p>
                            <p><strong>Gender:</strong> {patient.gender}</p>
                            <p><strong>DOB:</strong> {patient.birthDate}</p>
                        </div>
                    ) : <p>Loading Patient Data...</p>}
                </div>
                <div className="card">
                    <span className="item-label">User Role</span>
                    {practitioner ? (
                        <p><strong>{practitioner.name?.[0]?.text}</strong> ({practitioner.resourceType})</p>
                    ) : <p>Unknown User</p>}
                </div>
            </section>

            {/* Diagnostic Session Header */}
            {selectedRecord ? (
                <div className="record-details">
                    <div>
                        <h3>檢測會話 ID: {selectedRecord.request_id}</h3>
                        <p style={{ fontSize: '0.85rem', color: '#666' }}>建立時間: {new Date(selectedRecord.created_at).toLocaleString()}</p>
                    </div>
                    <span className="lateral-badge">{selectedRecord.eye_lateral === 'Left' ? '左眼 L' : '右眼 R'}</span>
                </div>
            ) : (
                <div className="record-details" style={{ background: '#fff3e0', borderLeft: '5px solid #ff9800' }}>
                    <p>尚未選擇或建立任何診察紀錄。請點擊「新診察」或「歷史紀錄」。</p>
                </div>
            )}

            {/* Tabs & Diagnostic Tool - Visible when record is selected */}
            {selectedRecord && (
                <>
                    <div className="tabs-container">
                        <button className={`tab-btn ${activeTab === 'CFP' ? 'active' : ''}`} onClick={() => setActiveTab('CFP')}>CFP (彩色眼底圖)</button>
                        <button className={`tab-btn ${activeTab === 'OCT' ? 'active' : ''}`} disabled style={{ opacity: 0.5 }}>OCT (斷層掃描 - 暫不開放)</button>
                    </div>

                    <div className="diagnostic-container">
                        {/* Left Column: Image Viewer */}
                        <div className="card image-viewer-card">
                            <span className="item-label">Diagnostic Image Viewer</span>

                            <div style={{ display: 'flex', gap: '10px', marginBottom: '10px' }}>
                                <button className="primary-btn" style={{ flex: 1, background: !sideBySide ? '#3498db' : '#95a5a6' }} onClick={() => setSideBySide(false)}>Overlay 模式</button>
                                <button className="primary-btn" style={{ flex: 1, background: sideBySide ? '#3498db' : '#95a5a6' }} onClick={() => setSideBySide(true)}>Side-By-Side 模式</button>
                            </div>

                            {!sideBySide ? (
                                <div className="main-image-wrapper">
                                    {cfpData ? (
                                        <>
                                            <img src={cfpData.image_url} alt="Original" className="base-image" />
                                            {showCam && result?.images?.cam_url && (
                                                <img src={result.images.cam_url} alt="CAM" className="overlay-image" style={{ opacity: camOpacity }} />
                                            )}
                                            {showYolo && result?.images?.yolo_url && (
                                                <img src={result.images.yolo_url} alt="YOLO" className="overlay-image" style={{ opacity: yoloOpacity }} />
                                            )}
                                        </>
                                    ) : (
                                        <div style={{ color: '#ccc', textAlign: 'center', paddingTop: '40%' }}>尚未上傳影像</div>
                                    )}
                                </div>
                            ) : (
                                <div style={{ display: 'flex', gap: '5px' }}>
                                    <div className="main-image-wrapper" style={{ flex: 1 }}>
                                        {cfpData && <img src={cfpData.image_url} alt="Original" className="base-image" />}
                                    </div>
                                    <div className="main-image-wrapper" style={{ flex: 1 }}>
                                        {result?.images?.cam_url && <img src={result.images.cam_url} alt="Heatmap" className="base-image" />}
                                    </div>
                                </div>
                            )}

                            <div className="viewer-controls">
                                <div className="control-group">
                                    <span className="control-label">Grad-CAM (熱圖)</span>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1 }}>
                                        <label className="toggle-switch">
                                            <input type="checkbox" checked={showCam} onChange={(e) => setShowCam(e.target.checked)} />
                                            <span className="slider"></span>
                                        </label>
                                        <input type="range" min="0" max="1" step="0.1" value={camOpacity} onChange={(e) => setCamOpacity(parseFloat(e.target.value))} />
                                    </div>
                                </div>
                                <div className="control-group">
                                    <span className="control-label">YOLO (病灶)</span>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1 }}>
                                        <label className="toggle-switch">
                                            <input type="checkbox" checked={showYolo} onChange={(e) => setShowYolo(e.target.checked)} />
                                            <span className="slider"></span>
                                        </label>
                                        <input type="range" min="0" max="1" step="0.1" value={yoloOpacity} onChange={(e) => setYoloOpacity(parseFloat(e.target.value))} />
                                    </div>
                                </div>
                            </div>

                            {/* UPLOAD BUTTON - ALWAYS ACCESSIBLE IF NO IMAGE */}
                            {isPractitioner && (
                                <div className="upload-box">
                                    <span className="item-label">影像上傳與 AI 預測</span>
                                    <input type="file" onChange={(e) => handleFileChange(e, 'CFP')} />
                                    <button onClick={() => handleUpload('CFP')} className="primary-btn" style={{ background: '#27ae60' }}>上傳並進行 AI 診斷</button>
                                    {cfpStatus && <p className="status-text">{cfpStatus}</p>}
                                </div>
                            )}
                        </div>

                        {/* Middle Column: Clinical Summary */}
                        <div className="card clinical-card">
                            <span className="item-label">Clinical Inference Result</span>

                            <div className="clinical-item">
                                <span className="item-label">Primary Disease 診察疾病</span>
                                <div className="item-value">{analysis?.high_risk?.[0]?.name || "None Detected"}</div>
                            </div>

                            <div className="clinical-item">
                                <span className="item-label">Risk Level 風險等級</span>
                                <div className={`risk-level ${analysis?.high_risk?.length > 0 ? 'high' : 'low'}`}>
                                    {analysis?.high_risk?.length > 0 ? 'High' : 'Low'}
                                </div>
                            </div>

                            <div className="clinical-item">
                                <span className="item-label">Confidence 信心度</span>
                                <div className="item-value">
                                    {analysis?.high_risk?.[0]?.prob ? `(${(analysis.high_risk[0].prob * 100).toFixed(1)}%)` : 'N/A'}
                                </div>
                            </div>

                            <div className="clinical-item">
                                <span className="item-label">IMDRF Status</span>
                                <div className={`status-badge ${analysis ? 'normal' : 'not-analyzable'}`}>
                                    {analysis ? 'Normal' : 'Pending AI'}
                                </div>
                            </div>

                            {(analysis?.high_risk?.[0]?.prob < 0.7) && analysis && (
                                <div className="system-alert">
                                    🛡️ <strong>系統提示：</strong> 此結果信心度較低，建議醫生進行人工複查 (Human-in-the-loop)。
                                </div>
                            )}

                            <div className="diagnosis-text" style={{ padding: '0', background: 'none', border: 'none' }}>
                                <span className="item-label">Diagnosis AI 診斷建議</span>
                                <p style={{ fontSize: '0.95rem', lineHeight: '1.5', marginTop: '5px' }}>
                                    {analysis?.diagnosis_text || "等待分析完成..."}
                                </p>
                            </div>
                        </div>

                        {/* Right Column: LLM Placeholder */}
                        <div className="card explanation-card">
                            <span className="item-label">LLM Medical Explanation</span>
                            <div className="placeholder-text">
                                <p>LLM 解釋生成中...</p>
                                <p style={{ fontSize: '0.8rem', marginTop: '10px' }}>(此區域暫時保留給未來的大型語言模型分析)</p>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {showHistoryModal && (
                <div className="modal-overlay">
                    <div className="modal-content">
                        <h2>診斷歷史紀錄</h2>
                        <div className="history-list">
                            {history.length > 0 ? history.map(req => (
                                <div key={req.request_id} className="history-item" style={{ padding: '15px', borderBottom: '1px solid #eee', cursor: 'pointer' }} onClick={() => {
                                    setSelectedRecord(req);
                                    setShowHistoryModal(false);
                                }}>
                                    <p><strong>會話 ID:</strong> {req.request_id} <span className="lateral-small-badge" style={{ background: '#eee', padding: '2px 6px', borderRadius: '4px', marginLeft: '10px' }}>{req.eye_lateral}</span></p>
                                    <p><strong>日期:</strong> {new Date(req.created_at).toLocaleString()}</p>
                                    <p><strong>影像個數:</strong> {req.images.length}</p>
                                </div>
                            )) : <p>無歷史紀錄</p>}
                        </div>
                        <button className="primary-btn" style={{ width: '100%', marginTop: '20px' }} onClick={() => setShowHistoryModal(false)}>關閉視窗</button>
                    </div>
                </div>
            )}
        </div>
    );
}

export default App;
