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
    const [historyFilterEye, setHistoryFilterEye] = useState("All");
    const [historySortOrder, setHistorySortOrder] = useState("desc"); // desc: newest first, asc: oldest first
    const [showAllHistory, setShowAllHistory] = useState(false);
    const [historyFilterStartDate, setHistoryFilterStartDate] = useState("");
    const [historyFilterEndDate, setHistoryFilterEndDate] = useState("");
    const [historyFilterId, setHistoryFilterId] = useState("");

    // UI States
    const [activeTab, setActiveTab] = useState('CFP');
    const [showDebugJSON, setShowDebugJSON] = useState(false);
    const [diseaseInfo, setDiseaseInfo] = useState(null);
    const [diseaseError, setDiseaseError] = useState(null);

    // Viewer Overlay States
    const [showCam, setShowCam] = useState(true);
    const [showYolo, setShowYolo] = useState(false);
    const [showAnalysis, setShowAnalysis] = useState(true);
    const [showSegmentation, setShowSegmentation] = useState(true);
    const [camOpacity, setCamOpacity] = useState(0.5);
    const [yoloOpacity, setYoloOpacity] = useState(0.8);
    const [sideBySide, setSideBySide] = useState(false);

    // States for Upload
    const [octFile, setOctFile] = useState(null);
    const [octStatus, setOctStatus] = useState("");
    const [cfpFile, setCfpFile] = useState(null);
    const [cfpStatus, setCfpStatus] = useState("");
    const [isUploading, setIsUploading] = useState(false);
    const [isFetchingDetail, setIsFetchingDetail] = useState(false);

    // Pixel spacing states
    const [showScaleModal, setShowScaleModal] = useState(false);
    const [xScale, setXScale] = useState('');
    const [yScale, setYScale] = useState('');
    const [xScaleDraft, setXScaleDraft] = useState('');
    const [yScaleDraft, setYScaleDraft] = useState('');

    const calculateAge = (birthDate) => {
        if (!birthDate) return "N/A";
        const today = new Date();
        const birth = new Date(birthDate);
        let age = today.getFullYear() - birth.getFullYear();
        const m = today.getMonth() - birth.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
            age--;
        }
        return `${age}歲`;
    };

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
            const activeData = selectedRecord?.images?.find(img => img.modality.toUpperCase() === activeTab.toUpperCase());
            const analysis = activeData?.result?.analysis;

            let diseaseName = analysis?.high_risk?.[0]?.name || analysis?.low_risk?.[0]?.name;

            // Fallback for OCT/results if standard categories are empty: find max prob in all_probs
            if (!diseaseName && analysis?.all_probs) {
                const probs = analysis.all_probs;
                let maxProb = -1;
                let topKey = null;
                Object.entries(probs).forEach(([key, val]) => {
                    if (val > maxProb) {
                        maxProb = val;
                        topKey = key;
                    }
                });
                diseaseName = topKey;
            }

            if (!diseaseName && analysis) {
                diseaseName = "無病狀";
            }

            if (diseaseName) {
                fetchDiseaseInfo(diseaseName);
            } else {
                setDiseaseInfo(null);
                setDiseaseError(null);
            }
        } else {
            setDiseaseInfo(null);
            setDiseaseError(null);
        }
    }, [selectedRecord, activeTab]);

    const fetchHistory = async (limit = null) => {
        if (!patient?.id) return;
        try {
            let url = `/api/requests/history/${patient.id}?`;
            const params = new URLSearchParams();
            if (limit) params.append('limit', limit);
            if (historyFilterStartDate) params.append('start_date', historyFilterStartDate);
            if (historyFilterEndDate) params.append('end_date', historyFilterEndDate);

            url += params.toString();

            const response = await fetch(url);
            if (response.ok) {
                const data = await response.json();
                setHistory(data);
                setShowHistoryModal(true);
            }
        } catch (err) {
            console.error("Error fetching history:", err);
        }
    };

    const fetchRecordDetail = async (requestId) => {
        try {
            setIsFetchingDetail(true);
            const response = await fetch(`/api/requests/detail/${requestId}`);
            if (response.ok) {
                const data = await response.json();
                setSelectedRecord(data);
                setShowHistoryModal(false);
            } else {
                alert("無法讀取紀錄詳情 (Failed to fetch details)");
            }
        } catch (err) {
            console.error("Error fetching record detail:", err);
            alert("讀取詳情時發生錯誤 (Error fetching details)");
        } finally {
            setIsFetchingDetail(false);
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
                alert(`新增診斷紀錄成功！\nNew diagnostic record created!`);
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
            setIsUploading(true);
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
        } finally {
            setIsUploading(false);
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

    const activeData = selectedRecord?.images?.find(img => img.modality.toUpperCase() === activeTab.toUpperCase());
    const result = activeData?.result;
    const analysis = result?.analysis;
    const isDR = activeTab === 'CFP' && analysis?.high_risk?.some(r => r.name === 'DR');

    const topHighRisk = analysis?.high_risk?.[0];
    const topLowRisk = analysis?.low_risk?.[0];
    let primaryResult = topHighRisk || topLowRisk;

    // Fallback for OCT if standard categories are empty: find max prob in all_probs
    if (!primaryResult && analysis?.all_probs) {
        const probs = analysis.all_probs;
        let maxProb = -1;
        let topKey = null;
        Object.entries(probs).forEach(([key, val]) => {
            if (val > maxProb) {
                maxProb = val;
                topKey = key;
            }
        });
        if (topKey) {
            primaryResult = { name: topKey, prob: maxProb };
        }
    }

    return (
        <div className="container">
            <header className="header">
                <div>
                    <h1>Retina AI Diagnostic Support</h1>
                    <p style={{ color: '#666', fontSize: '0.9rem' }}>SMART on FHIR Integrated Platform</p>
                </div>
                <div className="header-buttons">
                    <button onClick={() => fetchHistory(3)} className="history-btn">歷史紀錄</button>
                    {isPractitioner && (
                        <div className="diagnosis-action-group">
                            <button onClick={handleCreateRecord} className="new-record-btn">新增診斷</button>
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
                    <span className="item-label">User Role 使用者</span>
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
                <div className="card patient-details">
                    <span className="item-label">Patient Info 病患資訊</span>
                    {patient ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ fontSize: '1.1rem' }}>
                                <strong>ID:</strong> {patient.id}
                            </div>
                            <div style={{ display: 'flex', gap: '30px', color: '#555' }}>
                                <p style={{ margin: 0 }}><strong>姓名:</strong> {patient.name?.[0]?.text || `${patient.name?.[0]?.given?.join(" ")} ${patient.name?.[0]?.family}`}</p>
                                <p style={{ margin: 0 }}><strong>性別:</strong> {patient.gender}</p>
                                <p style={{ margin: 0 }}><strong>生日:</strong> {patient.birthDate} ({calculateAge(patient.birthDate)})</p>
                            </div>
                        </div>
                    ) : <p>Loading Patient Data...</p>}
                </div>
                {selectedRecord && (
                    <div className="card record-details">
                        <span className="item-label">Diagnostic Record 診斷紀錄</span>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '5px' }}>
                            <div style={{ display: 'flex', gap: '15px', alignItems: 'center', justifyContent: 'space-between' }}>
                                <div style={{ fontSize: '1.3rem', whiteSpace: 'nowrap' }}>
                                    <strong>ID:</strong> {selectedRecord.request_id}
                                </div>
                                <span className="lateral-badge">{selectedRecord.eye_lateral === 'Left' ? '左眼 L' : '右眼 R'}</span>
                            </div>
                            <div style={{ color: '#555', fontSize: '0.9rem' }}>
                                {new Date(selectedRecord.created_at).toLocaleString()}
                            </div>
                        </div>
                    </div>
                )}
            </section>


            {selectedRecord && (
                <>

                    {isPractitioner && (
                        <div className="upload-box">
                            <input type="file" onChange={(e) => handleFileChange(e, activeTab)} />
                            <button
                                onClick={() => handleUpload(activeTab)}
                                className="primary-btn"
                                style={{ background: '#27ae60', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                                disabled={isUploading}
                            >
                                {isUploading ? (
                                    <>
                                        <span className="btn-spinner"></span>
                                        AI推論中請稍後... (Processing...)
                                    </>
                                ) : "上傳並啟動 AI 診斷"}
                            </button>
                            {(activeTab === 'CFP' ? cfpStatus : octStatus) && <p className="status-text">{activeTab === 'CFP' ? cfpStatus : octStatus}</p>}
                        </div>
                    )}

                    <div className="tabs-container">
                        <button className={`tab-btn ${activeTab === 'CFP' ? 'active' : ''}`} onClick={() => setActiveTab('CFP')}>CFP (彩色眼底圖)</button>
                        <button className={`tab-btn ${activeTab === 'OCT' ? 'active' : ''}`} onClick={() => setActiveTab('OCT')}>OCT (斷層掃描)</button>
                    </div>

                    {result && analysis ? (
                        <div className="diagnostic-container">
                            {/* Column 1: Viewer & Upload */}
                            <div className="column-left">
                                <div className="card image-viewer-card">
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                        <span className="item-label">Diagnostic Image Viewer 診斷圖像</span>
                                        {activeTab === 'OCT' && (
                                            <span
                                                style={{ fontSize: '0.8rem', color: '#2980b9', cursor: 'pointer', textDecoration: 'underline' }}
                                                onClick={() => { setXScaleDraft(xScale); setYScaleDraft(yScale); setShowScaleModal(true); }}
                                            >
                                                機台影像比例
                                            </span>
                                        )}
                                    </div>

                                    {/* Scale Modal */}
                                    {showScaleModal && (
                                        <div className="modal-overlay" onClick={() => setShowScaleModal(false)}>
                                            <div className="modal-content" style={{ width: '360px', display: 'flex', flexDirection: 'column', alignItems: 'center' }} onClick={(e) => e.stopPropagation()}>
                                                <h2 style={{ marginBottom: '40px' }}>機台影像比例設定</h2>
                                                <label style={{ display: 'block', marginBottom: '14px' }}>
                                                    X 軸轉換比例
                                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginTop: '6px' }}>
                                                        <input type="number" min="0" step="any" value={xScaleDraft}
                                                            onChange={e => setXScaleDraft(e.target.value)}
                                                            style={{ width: '110px', padding: '7px 10px', border: '1px solid #ccc', borderRadius: '6px', fontSize: '0.95rem' }} />
                                                        <span style={{ color: '#555' }}>um/px</span>
                                                    </div>
                                                </label>
                                                <label style={{ display: 'block', marginBottom: '24px' }}>
                                                    Y 軸轉換比例
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                                                        <input type="number" min="0" step="any" value={yScaleDraft}
                                                            onChange={e => setYScaleDraft(e.target.value)}
                                                            style={{ width: '110px', padding: '7px 10px', border: '1px solid #ccc', borderRadius: '6px', fontSize: '0.95rem' }} />
                                                        <span style={{ color: '#555' }}>um/px</span>
                                                    </div>
                                                </label>
                                                <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
                                                    <button className="primary-btn" style={{ background: '#95a5a6' }}
                                                        onClick={() => setShowScaleModal(false)}>
                                                        取消
                                                    </button>
                                                    <button className="primary-btn"
                                                        onClick={() => { setXScale(xScaleDraft); setYScale(yScaleDraft); setShowScaleModal(false); }}>
                                                        確認
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    <div style={{ display: 'flex', gap: '10px', marginBottom: '10px' }}>
                                        <button className="primary-btn" style={{ flex: 1, padding: '8px', background: !sideBySide ? '#34495e' : '#95a5a6' }} onClick={() => setSideBySide(false)}>Overlay</button>
                                        <button className="primary-btn" style={{ flex: 1, padding: '8px', background: sideBySide ? '#34495e' : '#95a5a6' }} onClick={() => setSideBySide(true)}>Side-By-Side</button>
                                    </div>

                                    <div className="main-image-wrapper">
                                        {activeData ? (
                                            <>
                                                <img
                                                    src={activeData?.image_url || result?.images?.original}
                                                    alt="Base"
                                                    className="base-image"
                                                />
                                                {activeTab === 'CFP' && !sideBySide && showCam && result?.images?.cam_raw_url && (
                                                    <img src={result.images.cam_raw_url} alt="Heatmap" className="overlay-image" style={{ opacity: camOpacity }} />
                                                )}
                                                {activeTab === 'CFP' && !sideBySide && showYolo && isDR && result?.images?.yolo_url && (
                                                    <img src={result.images.yolo_url} alt="Detection" className="overlay-image" style={{ opacity: yoloOpacity }} />
                                                )}
                                                {activeTab === 'OCT' && !sideBySide && showSegmentation && result?.images?.segmentation_url && (
                                                    <img src={result.images.segmentation_url} alt="Segmentation" className="overlay-image" style={{ opacity: 1.0 }} />
                                                )}
                                                {activeTab === 'OCT' && !sideBySide && showAnalysis && result?.images?.analysis_url && (
                                                    <img src={result.images.analysis_url} alt="Analysis" className="overlay-image" />
                                                )}
                                            </>
                                        ) : <div style={{ color: '#ccc', textAlign: 'center', padding: '60px' }}>尚未上傳影像</div>}
                                    </div>

                                    {sideBySide && (result?.images?.cam_raw_url || (activeTab === 'OCT' && result?.images?.segmentation_url)) && (
                                        <div className="main-image-wrapper" style={{ marginTop: '10px' }}>
                                            <img src={activeTab === 'CFP' ? result.images.cam_raw_url : result.images.segmentation_url} alt="Viewer View" className="base-image" />
                                        </div>
                                    )}

                                    {activeTab === 'CFP' ? (
                                        <>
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
                                                        <input type="checkbox" checked={showYolo && isDR} onChange={(e) => setShowYolo(e.target.checked)} disabled={!isDR} />
                                                        <span className="slider"></span>
                                                    </label>
                                                    <input type="range" min="0" max="1" step="0.1" value={yoloOpacity} onChange={(e) => setYoloOpacity(parseFloat(e.target.value))} disabled={!isDR} />
                                                </div>
                                            </div>
                                        </>
                                    ) : (
                                        <>
                                            <div className="control-group">
                                                <span className="control-label">AI Analysis (分析標註)</span>
                                                <label className="toggle-switch">
                                                    <input type="checkbox" checked={showAnalysis} onChange={(e) => setShowAnalysis(e.target.checked)} />
                                                    <span className="slider"></span>
                                                </label>
                                            </div>
                                            <div className="control-group">
                                                <span className="control-label">Segmentation (層次分割)</span>
                                                <label className="toggle-switch">
                                                    <input type="checkbox" checked={showSegmentation} onChange={(e) => setShowSegmentation(e.target.checked)} />
                                                    <span className="slider"></span>
                                                </label>
                                            </div>
                                        </>
                                    )}

                                    {/* Measurements display moved here */}
                                    {activeTab === 'OCT' && result?.marking?.measurements && (
                                        <div className="diagnosis-text" style={{ padding: '10px', background: '#ecf0f1', borderRadius: '12px', marginTop: '10px' }}>
                                            <span className="item-label">Measurements 病灶測量</span>
                                            <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                                {Object.entries(result.marking.measurements).map(([name, info]) => (
                                                    <div key={name} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.9rem' }}>
                                                        <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: info.color, flexShrink: 0 }} />
                                                        <span style={{ fontWeight: 600, minWidth: '60px' }}>{name}</span>
                                                        <span style={{ color: '#555' }}>{info.type}</span>
                                                        <span style={{ marginLeft: 'auto', fontWeight: 700, color: '#2c3e50' }}>
                                                            {(() => {
                                                                const x = parseFloat(xScale);
                                                                const y = parseFloat(yScale);

                                                                // Extract value: handle both object {value: v} and array [{value: v1}, ...]
                                                                let v = null;
                                                                if (info.data) {
                                                                    if (Array.isArray(info.data)) {
                                                                        // If it's an array (typical for Max Height slices), take the maximum value
                                                                        const values = info.data.map(item => item.value).filter(val => val !== null && val !== undefined && !isNaN(val));
                                                                        if (values.length > 0) v = Math.max(...values);
                                                                    } else {
                                                                        v = info.data.value;
                                                                    }
                                                                }

                                                                // Handle missing or invalid values
                                                                if (v === null || v === undefined || isNaN(v)) {
                                                                    return "None";
                                                                }

                                                                if (info.type === 'Area' && x > 0 && y > 0) {
                                                                    const calc = v * x * y;
                                                                    return isNaN(calc) ? "None" : <>{calc.toFixed(2)} um²</>;
                                                                }
                                                                if (info.type === 'Max Height' && y > 0) {
                                                                    const calc = v * y;
                                                                    return isNaN(calc) ? "None" : <>{calc.toFixed(2)} um</>;
                                                                }
                                                                // Default unit from first item if it's an array
                                                                const unit = Array.isArray(info.data) ? info.data[0]?.unit : info.data?.unit;
                                                                return <>{v} {unit || 'px'}</>;
                                                            })()}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* Column 2: Clinical Results */}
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
                                    {analysis?.risk_level ? (
                                        <div className={`risk-level ${analysis.risk_level.toLowerCase()}`}>
                                            {analysis.risk_level.charAt(0).toUpperCase() + analysis.risk_level.slice(1)}
                                        </div>
                                    ) : (
                                        <div className={`risk-level ${topHighRisk ? 'high' : (topLowRisk ? 'low' : (analysis ? 'normal' : 'na'))}`}>
                                            {analysis ? (topHighRisk ? 'High' : (topLowRisk ? 'Low' : 'Normal')) : 'N/A'}
                                        </div>
                                    )}
                                </div>

                                {isPractitioner && (
                                    <div className="clinical-item">
                                        <span className="item-label">Confidence 信心度 (醫專用)</span>
                                        <div className="item-value">
                                            {(() => {
                                                if (primaryResult?.prob) return `${(primaryResult.prob * 100).toFixed(1)}%`;
                                                if (analysis?.all_probs) {
                                                    const probs = Array.isArray(analysis.all_probs) ? analysis.all_probs : Object.values(analysis.all_probs);
                                                    if (probs.length > 0) return `${((1 - Math.max(...probs)) * 100).toFixed(1)}%`;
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

                                {/* {activeTab === 'OCT' && result?.marking && (
                                    <div className="diagnosis-text" style={{ padding: '10px', background: '#ecf0f1', borderRadius: '5px', marginTop: '10px' }}>
                                        <span className="item-label">Image Marking Info</span>
                                        <pre style={{ fontSize: '0.8rem', whiteSpace: 'pre-wrap', marginTop: '5px' }}>
                                            {JSON.stringify(result.marking, null, 2)}
                                        </pre>
                                    </div>
                                )} */}
                            </div>

                            {/* Column 3: Disease Explanation */}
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
                    ) : (
                        <div className="card" style={{ textAlign: 'center', padding: '100px', color: '#95a5a6', marginTop: '20px' }}>
                            <p style={{ fontSize: '1.2rem' }}>尚無診斷結果</p>
                            {/* <p style={{ fontSize: '0.9rem', marginTop: '10px' }}>AI 分析完成後將自動顯示診斷結果</p> */}
                        </div>
                    )}
                </>
            )}

            {!selectedRecord && (
                <div className="card" style={{ textAlign: 'center', padding: '100px', color: '#95a5a6' }}>
                    <h2 style={{ fontSize: '2rem', marginBottom: '10px' }}>無診斷紀錄</h2>
                    {isPractitioner && <p>請點擊右上方「新增診斷」</p>}
                </div>
            )}

            {showHistoryModal && (
                <div className="modal-overlay" onClick={() => {
                    if (!isFetchingDetail) {
                        setShowHistoryModal(false);
                        setShowAllHistory(false);
                    }
                }}>
                    <div className="modal-content" style={{ maxWidth: '600px', width: '90%', position: 'relative' }} onClick={(e) => e.stopPropagation()}>

                        {isFetchingDetail && (
                            <div className="modal-loading-overlay" style={{
                                position: 'absolute',
                                top: 0,
                                left: 0,
                                right: 0,
                                bottom: 0,
                                background: 'rgba(255, 255, 255, 0.7)',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'center',
                                alignItems: 'center',
                                zIndex: 10,
                                borderRadius: '20px'
                            }}>
                                <span className="btn-spinner" style={{ width: '40px', height: '40px', borderTopColor: '#3498db', borderLeftColor: '#3498db' }}></span>
                                <p style={{ marginTop: '15px', color: '#3498db', fontWeight: '600' }}>讀取紀錄中...</p>
                            </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                            <h2 style={{ margin: 0 }}>歷史診斷紀錄</h2>
                            <button
                                className="modal-close-btn"
                                onClick={() => {
                                    setShowHistoryModal(false);
                                    setShowAllHistory(false);
                                }}
                                title="關閉"
                            >
                                &times;
                            </button>
                        </div>

                        <div className="history-filters" style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginBottom: '20px', background: '#f8f9fa', padding: '15px', borderRadius: '8px' }}>
                            {/* Row 1: Eye, Time Sort, Search ID */}
                            <div style={{ display: 'flex', gap: '25px' }}>
                                <div style={{ flex: 1 }}>
                                    <label style={{ display: 'block', marginBottom: '5px', fontSize: '0.8rem', color: '#666' }}>查詢眼別 (Eye)</label>
                                    <select
                                        value={historyFilterEye}
                                        onChange={(e) => setHistoryFilterEye(e.target.value)}
                                        className="lateral-select-compact"
                                        style={{ width: '100%', padding: '4px' }}
                                    >
                                        <option value="All">全部 (All)</option>
                                        <option value="Left">左眼 (Left)</option>
                                        <option value="Right">右眼 (Right)</option>
                                    </select>
                                </div>
                                <div style={{ flex: 1 }}>
                                    <label style={{ display: 'block', marginBottom: '5px', fontSize: '0.8rem', color: '#666' }}>時間排序 (Time)</label>
                                    <select
                                        value={historySortOrder}
                                        onChange={(e) => setHistorySortOrder(e.target.value)}
                                        className="lateral-select-compact"
                                        style={{ width: '100%', padding: '4px' }}
                                    >
                                        <option value="desc">由新到舊 (Newest)</option>
                                        <option value="asc">由舊到新 (Oldest)</option>
                                    </select>
                                </div>
                                <div style={{ flex: 1 }}>
                                    <label style={{ display: 'block', marginBottom: '5px', fontSize: '0.8rem', color: '#666' }}>搜尋 ID (Search ID)</label>
                                    <input
                                        type="text"
                                        value={historyFilterId}
                                        onChange={(e) => setHistoryFilterId(e.target.value)}
                                        placeholder="輸入 ID..."
                                        className="lateral-select-compact"
                                        style={{ width: '100%', padding: '4px' }}
                                    />
                                </div>
                            </div>

                            {/* Row 2: Start Date, End Date, Buttons */}
                            <div style={{ display: 'flex', gap: '25px', alignItems: 'flex-end' }}>
                                <div style={{ flex: 1 }}>
                                    <label style={{ display: 'block', marginBottom: '5px', fontSize: '0.8rem', color: '#666' }}>開始日期</label>
                                    <input
                                        type="date"
                                        value={historyFilterStartDate}
                                        onChange={(e) => setHistoryFilterStartDate(e.target.value)}
                                        className="lateral-select-compact"
                                        style={{ width: '100%', padding: '6px' }}
                                    />
                                </div>
                                <div style={{ flex: 1 }}>
                                    <label style={{ display: 'block', marginBottom: '5px', fontSize: '0.8rem', color: '#666' }}>結束日期</label>
                                    <input
                                        type="date"
                                        value={historyFilterEndDate}
                                        onChange={(e) => setHistoryFilterEndDate(e.target.value)}
                                        className="lateral-select-compact"
                                        style={{ width: '100%', padding: '6px' }}
                                    />
                                </div>
                                <div style={{ flex: 1, display: 'flex', gap: '8px' }}>
                                    <button
                                        className="primary-btn"
                                        style={{ flex: 1, padding: '8px 5px', fontSize: '0.9rem' }}
                                        onClick={() => {
                                            setShowAllHistory(true);
                                            fetchHistory();
                                        }}
                                    >
                                        搜尋
                                    </button>
                                    <button
                                        className="secondary-btn"
                                        style={{ flex: 1, padding: '8px 5px', fontSize: '0.9rem', background: '#eee', border: '1px solid #ccc' }}
                                        onClick={() => {
                                            setHistoryFilterStartDate("");
                                            setHistoryFilterEndDate("");
                                            setHistoryFilterId("");
                                        }}
                                        title="清除過濾器"
                                    >
                                        重置
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div className="history-list">
                            {(() => {
                                let filtered = [...history];

                                // Apply Eye Filter
                                if (historyFilterEye !== "All") {
                                    filtered = filtered.filter(item => item.eye_lateral === historyFilterEye);
                                }

                                // Apply ID Filter
                                if (historyFilterId.trim() !== "") {
                                    filtered = filtered.filter(item =>
                                        item.request_id.toString().toLowerCase().includes(historyFilterId.toLowerCase())
                                    );
                                }

                                // Apply Time Sort
                                filtered.sort((a, b) => {
                                    const dateA = new Date(a.created_at);
                                    const dateB = new Date(b.created_at);
                                    return historySortOrder === 'desc' ? dateB - dateA : dateA - dateB;
                                });

                                const totalCount = filtered.length;

                                // Apply Limit unless Show All is active
                                if (!showAllHistory) {
                                    filtered = filtered.slice(0, 3);
                                }

                                if (filtered.length > 0) {
                                    return (
                                        <>
                                            {filtered.map(req => (
                                                <button
                                                    key={req.request_id}
                                                    className="history-item-btn"
                                                    onClick={() => fetchRecordDetail(req.request_id)}
                                                    disabled={isFetchingDetail}
                                                >
                                                    <div className="history-item-top">
                                                        <span className="history-id">診斷紀錄 ID: {req.request_id}</span>
                                                        <span className="history-lateral">{req.eye_lateral}</span>
                                                    </div>
                                                    <div className="history-date">
                                                        📅 {new Date(req.created_at).toLocaleString()}
                                                    </div>
                                                </button>
                                            ))}

                                            {!showAllHistory && (history.length >= 3) && (
                                                <button
                                                    className="secondary-btn"
                                                    style={{ width: '100%', marginTop: '10px', padding: '10px', background: '#ecf0f1', border: '1px solid #bdc3c7', color: '#2c3e50', borderRadius: '5px' }}
                                                    onClick={() => {
                                                        setShowAllHistory(true);
                                                        fetchHistory(); // Fetch all
                                                    }}
                                                >
                                                    顯示更多...
                                                </button>
                                            )}
                                        </>
                                    );
                                } else {
                                    return <p style={{ textAlign: 'center', padding: '20px', color: '#95a5a6' }}>無相符歷史紀錄</p>;
                                }
                            })()}
                        </div>

                        <div style={{ display: 'flex', gap: '10px', marginTop: '20px' }}>
                            <button className="primary-btn" style={{ flex: 1 }} onClick={() => {
                                setShowHistoryModal(false);
                                setShowAllHistory(false); // Reset on close
                            }}>關閉視窗</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default App;
