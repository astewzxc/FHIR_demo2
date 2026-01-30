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
    const [showDebugJSON, setShowDebugJSON] = useState(false);
    const [diseaseInfo, setDiseaseInfo] = useState(null);
    const [diseaseError, setDiseaseError] = useState(null);

    // Viewer Overlay States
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

                // Fetch disease info based on result
                // REMOVED: const cfpData = data?.images?.find(img => img.modality === 'CFP');
                // REMOVED: const primaryResult = cfpData?.result?.analysis?.high_risk?.[0] || cfpData?.result?.analysis?.low_risk?.[0];
                // REMOVED: fetchDiseaseInfo(primaryResult?.name);
            } else {
                setSelectedRecord(null);
            }
        } catch (err) {
            console.error("Error fetching latest record:", err);
        }
    };

    const fetchDiseaseInfo = async (diseaseName) => {
        if (!diseaseName) return;
        setDiseaseError(null);
        try {
            const url = `/api/disease-info?name=${encodeURIComponent(diseaseName)}`;
            console.log("Fetching disease info from:", url);
            const response = await fetch(url);
            if (response.ok) {
                const data = await response.json();
                console.log("Disease info received:", data);
                setDiseaseInfo(data);
            } else {
                const errData = await response.json().catch(() => ({}));
                setDiseaseError(errData.message || `API Error: ${response.status}`);
            }
        } catch (err) {
            console.error("Error fetching disease info:", err);
            setDiseaseError("Network or Server error");
        }
    };

    // Automatically fetch disease info when selectedRecord changes
    useEffect(() => {
        if (selectedRecord) {
            const cfpData = selectedRecord?.images?.find(img => img.modality === 'CFP');
            const analysis = cfpData?.result?.analysis;

            if (analysis) {
                const primaryResult = analysis.high_risk?.[0] || analysis.low_risk?.[0];
                const diseaseName = primaryResult?.name || "無病狀";
                fetchDiseaseInfo(diseaseName);
            } else {
                // Analysis not yet available (processing)
                setDiseaseInfo(null);
                setDiseaseError(null);
            }
        } else {
            setDiseaseInfo(null);
            setDiseaseError(null);
        }
    }, [selectedRecord]);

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

    if (loading) return <div className="loading-screen">Loading SMART Context...</div>;
    if (error) return <div className="error-screen">{error}</div>;

    const cfpData = selectedRecord?.images?.find(img => img.modality === 'CFP');
    const result = cfpData?.result;
    const analysis = result?.analysis;
    const isDR = analysis?.high_risk?.some(r => r.name === 'DR');

    // Diagnostic logic helpers
    const topHighRisk = analysis?.high_risk?.[0];
    const topLowRisk = analysis?.low_risk?.[0]; // Usually pre-sorted by backend
    const primaryResult = topHighRisk || topLowRisk;


    return (
        <div className="container">
            <header className="header">
                <div>
                    <h1>Retina AI Diagnostic Support</h1>
                    <p style={{ color: '#666', fontSize: '0.9rem' }}>SMART on FHIR Integrated Platform</p>
                </div>
                <div className="header-buttons">
                    <button onClick={fetchHistory} className="history-btn">歷史紀錄</button>
                    {isPractitioner && (
                        <div className="diagnosis-action-group">
                            <button onClick={handleCreateRecord} className="new-record-btn">新增診療</button>
                            <select
                                value={selectedLateral}
                                onChange={(e) => setSelectedLateral(e.target.value)}
                                className="lateral-select-compact"
                            >
                                <option value="Left">左眼 (Left)</option>
                                <option value="Right">右眼 (Right)</option>
                            </select>
                        </div>
                    )}
                </div>
            </header>

            <section className="info-section">
                <div className="card role-card">
                    <span className="item-label">User Role</span>
                    {practitioner ? (
                        <div className="role-container">
                            <span className="user-name">
                                {practitioner.resourceType === 'Practitioner' ? 'Dr. ' : ''}
                                {practitioner.name?.[0]?.text || `${practitioner.name?.[0]?.given?.join(" ")} ${practitioner.name?.[0]?.family}`}
                            </span>
                            <span className={`role-badge ${practitioner.resourceType.toLowerCase()}`}>
                                {practitioner.resourceType === 'Practitioner' ? 'Medical Practitioner' : practitioner.resourceType}
                            </span>
                        </div>
                    ) : <p>Unknown User</p>}
                </div>
                <div className="card">
                    <span className="item-label">Patient Info</span>
                    {patient ? (
                        <div style={{ display: 'flex', gap: '30px' }}>
                            <p><strong>ID:</strong> {patient.id}</p>
                            <p><strong>Name:</strong> {patient.name?.[0]?.text || `${patient.name?.[0]?.given?.join(" ")} ${patient.name?.[0]?.family}`}</p>
                            <p><strong>Gender:</strong> {patient.gender}</p>
                            <p><strong>Birth Date:</strong> {patient.birthDate}</p>
                        </div>
                    ) : <p>Loading Patient Data...</p>}
                </div>
            </section>

            {selectedRecord && (
                <div className="record-details">
                    <div>
                        <h3>診斷紀錄 ID: {selectedRecord.request_id}</h3>
                        <p style={{ fontSize: '0.85rem', color: '#666' }}>時間: {new Date(selectedRecord.created_at).toLocaleString()}</p>
                    </div>
                    <span className="lateral-badge">{selectedRecord.eye_lateral === 'Left' ? '左眼 L' : '右眼 R'}</span>
                </div>
            )}

            {selectedRecord && (
                <>
                    <div className="tabs-container">
                        <button className={`tab-btn ${activeTab === 'CFP' ? 'active' : ''}`} onClick={() => setActiveTab('CFP')}>CFP (彩色眼底圖)</button>
                        {/* <button className={`tab-btn ${activeTab === 'OCT' ? 'active' : ''}`} disabled style={{ opacity: 0.5 }}>OCT (暫不開放)</button> */}
                    </div>

                    <div className="diagnostic-container">
                        {/* 1. 左欄：影像與疊圖 (Left: Viewer) */}
                        <div className="card image-viewer-card">
                            <span className="item-label">Diagnostic Image Viewer 診斷圖像</span>


                            <div style={{ display: 'flex', gap: '10px', marginBottom: '10px' }}>
                                <button className="primary-btn" style={{ flex: 1, padding: '8px', background: !sideBySide ? '#34495e' : '#95a5a6' }} onClick={() => setSideBySide(false)}>Overlay</button>
                                <button className="primary-btn" style={{ flex: 1, padding: '8px', background: sideBySide ? '#34495e' : '#95a5a6' }} onClick={() => setSideBySide(true)}>Side-By-Side</button>
                            </div>

                            <div className="main-image-wrapper">
                                {cfpData ? (
                                    <>
                                        <img
                                            src={result?.images?.original || cfpData?.image_url}
                                            alt="Base"
                                            className="base-image"
                                        />
                                        {!sideBySide && showCam && result?.images?.cam_raw_url && (
                                            <img src={result.images.cam_raw_url} alt="Heatmap" className="overlay-image" style={{ opacity: camOpacity }} />
                                        )}
                                        {!sideBySide && showYolo && isDR && result?.images?.yolo_url && (
                                            <img src={result.images.yolo_url} alt="Detection" className="overlay-image" style={{ opacity: yoloOpacity }} />
                                        )}
                                    </>
                                ) : <div style={{ color: '#ccc', textAlign: 'center', padding: '60px' }}>尚未上傳影像</div>}
                            </div>

                            {sideBySide && result?.images?.cam_raw_url && (
                                <div className="main-image-wrapper" style={{ marginTop: '10px' }}>
                                    <img src={result.images.cam_raw_url} alt="Heatmap View" className="base-image" />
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
                                <div className="control-group" style={{ opacity: isDR ? 1 : 0.4 }}>
                                    <span className="control-label">YOLO (病灶偵測)</span>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1 }}>
                                        <label className="toggle-switch">
                                            <input
                                                type="checkbox"
                                                checked={showYolo && isDR}
                                                onChange={(e) => setShowYolo(e.target.checked)}
                                                disabled={!isDR}
                                            />
                                            <span className="slider"></span>
                                        </label>
                                        <input
                                            type="range"
                                            min="0" max="1" step="0.1"
                                            value={yoloOpacity}
                                            onChange={(e) => setYoloOpacity(parseFloat(e.target.value))}
                                            disabled={!isDR}
                                        />
                                    </div>
                                </div>
                            </div>

                            {isPractitioner && (
                                <div className="upload-box">
                                    <input type="file" onChange={(e) => handleFileChange(e, 'CFP')} />
                                    <button onClick={() => handleUpload('CFP')} className="primary-btn" style={{ background: '#27ae60' }}>上傳且啟動 AI 診斷</button>
                                    {cfpStatus && <p className="status-text">{cfpStatus}</p>}
                                </div>
                            )}

                            {/* Debug Info */}
                            {/* {result && (
                                <div style={{ marginTop: '10px', fontSize: '0.8rem' }}>
                                    <button
                                        onClick={() => setShowDebugJSON(!showDebugJSON)}
                                        style={{ background: 'none', border: 'none', color: '#3498db', cursor: 'pointer', textDecoration: 'underline' }}
                                    >
                                        {showDebugJSON ? '隱藏原始數據' : '檢視原始 AI 數據 (除錯用)'}
                                    </button>
                                    {showDebugJSON && (
                                        <pre style={{
                                            background: '#f4f4f4',
                                            padding: '10px',
                                            borderRadius: '5px',
                                            textAlign: 'left',
                                            maxHeight: '200px',
                                            overflow: 'auto',
                                            marginTop: '5px'
                                        }}>
                                            {JSON.stringify(result, null, 2)}
                                        </pre>
                                    )}
                                </div>
                            )} */}
                        </div>

                        {/* 2. 中欄：診斷結果 (Middle: Results) */}
                        <div className="card clinical-card">
                            <span className="item-label">Diagnosis Results 診斷結果</span>

                            <div className="clinical-item">
                                <span className="item-label">Primary Disease 診察疾病</span>
                                <div className="item-value" style={{ color: topHighRisk ? '#e67e22' : (topLowRisk ? '#27ae60' : (analysis ? '#2c3e50' : '#7f8c8d')) }}>
                                    {analysis ? (primaryResult?.name || "無顯著病徵") : "N/A"}
                                </div>
                            </div>

                            <div className="clinical-item">
                                <span className="item-label">Risk Level 風險等級</span>
                                <div className={`risk-level ${topHighRisk ? 'high' : (topLowRisk ? 'low' : (analysis ? 'normal' : 'na'))}`}>
                                    {analysis ? (topHighRisk ? 'High' : (topLowRisk ? 'Low' : 'Normal')) : 'N/A'}
                                </div>
                            </div>

                            {isPractitioner && (
                                <div className="clinical-item">
                                    <span className="item-label">Confidence 信心度 (醫專用)</span>
                                    <div className="item-value">
                                        {(() => {
                                            if (primaryResult?.prob) {
                                                return `${(primaryResult.prob * 100).toFixed(1)}%`;
                                            }
                                            if (analysis?.all_probs) {
                                                const probs = Array.isArray(analysis.all_probs)
                                                    ? analysis.all_probs
                                                    : Object.values(analysis.all_probs);
                                                if (probs.length > 0) {
                                                    const maxProb = Math.max(...probs);
                                                    return `${((1 - maxProb) * 100).toFixed(1)}%`;
                                                }
                                            }
                                            return 'N/A';
                                        })()}
                                    </div>
                                </div>
                            )}

                            <div className="clinical-item">
                                <span className="item-label">IMDRF Status (臨床狀態)</span>
                                <div className={`status-badge ${(analysis?.status || 'Not Analyzable').toLowerCase().replace(/\s+/g, '-')}`}>
                                    {analysis?.status || 'Pending AI'}
                                </div>
                            </div>

                            {(analysis?.high_risk?.[0]?.prob < 0.7) && analysis && (
                                <div className="system-alert">
                                    🛡️ <strong>系統提示：</strong> 此結果信心度較低或發現病前兆，建議醫生進行人工複查 (Human-in-the-loop)。
                                </div>
                            )}

                            <div className="diagnosis-text" style={{ padding: '0', background: 'none', border: 'none' }}>
                                <span className="item-label">Diagnosis Suggestions</span>
                                <p style={{ fontSize: '0.9rem', lineHeight: '1.6', marginTop: '5px' }}>
                                    {analysis?.diagnosis_text || "等待 AI 診斷結果..."}
                                </p>
                            </div>

                            {(result?.images?.cam_raw_url || result?.images?.yolo_url) && (
                                <div className="thumbnail-row">
                                    {result?.images?.cam_raw_url && (
                                        <div className="thumbnail-item">
                                            <span className="item-label">Heatmap</span>
                                            <img src={result.images.cam_raw_url} alt="Heatmap" />
                                        </div>
                                    )}
                                    {result?.images?.yolo_url && (
                                        <div className="thumbnail-item">
                                            <span className="item-label">ROI Summary</span>
                                            <img src={result.images.yolo_url} alt="ROI" />
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* 3. 右欄：疾病資訊與症狀 (Right: Disease Info) */}
                        <div className="card explanation-card">
                            <span className="item-label">Disease Explanation 疾病詳細資訊</span>
                            {diseaseInfo ? (
                                <div className="disease-info-content">
                                    <h2 className="disease-name">{diseaseInfo.name}</h2>
                                    <div className="disease-section">
                                        <h4>疾病說明</h4>
                                        <p>{diseaseInfo.description || "暫無說明"}</p>
                                    </div>
                                    <div className="disease-section">
                                        <h4>常見症狀</h4>
                                        <ul className="symptom-list">
                                            {diseaseInfo.symptoms && diseaseInfo.symptoms.length > 0 ? (
                                                diseaseInfo.symptoms.map((s, idx) => (
                                                    <li key={idx}>{s}</li>
                                                ))
                                            ) : (
                                                <li>暫無症狀資訊</li>
                                            )}
                                        </ul>
                                    </div>
                                    <p className="ai-note">* 此資訊僅供參考，請以醫師診斷為準</p>
                                </div>
                            ) : diseaseError ? (
                                <div className="placeholder-text error-text">
                                    <p>⚠️ {diseaseError}</p>
                                    <button onClick={() => {
                                        const cfpData = selectedRecord?.images?.find(img => img.modality === 'CFP');
                                        const primaryResult = cfpData?.result?.analysis?.high_risk?.[0] || cfpData?.result?.analysis?.low_risk?.[0];
                                        fetchDiseaseInfo(primaryResult?.name);
                                    }} className="primary-btn" style={{ marginTop: '10px', fontSize: '0.8rem' }}>重試</button>
                                </div>
                            ) : (
                                <div className="placeholder-text">
                                    <p>載入疾病資訊中...</p>
                                </div>
                            )}
                        </div>
                    </div>
                </>
            )}

            {!selectedRecord && (
                <div className="card" style={{ textAlign: 'center', padding: '100px', color: '#95a5a6' }}>
                    <h2 style={{ fontSize: '2rem', marginBottom: '10px' }}>無診斷紀錄</h2>
                    {isPractitioner && <p>請點擊右上方「新增診療」</p>}
                </div>
            )}

            {/* History Modal */}
            {showHistoryModal && (
                <div className="modal-overlay">
                    <div className="modal-content">
                        <h2>歷史診斷紀錄</h2>
                        <div className="history-list">
                            {history.length > 0 ? history.map(req => (
                                <button key={req.request_id} className="history-item-btn" onClick={() => {
                                    setSelectedRecord(req);
                                    setShowHistoryModal(false);
                                }}>
                                    <div className="history-item-top">
                                        <span className="history-id">診斷紀錄 ID: {req.request_id}</span>
                                        <span className="history-lateral">{req.eye_lateral}</span>
                                    </div>
                                    <div className="history-date">
                                        📅 {new Date(req.created_at).toLocaleString()}
                                    </div>
                                </button>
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
