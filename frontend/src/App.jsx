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
                setUploadStatus("Upload successful: " + data.filename);
            } else {
                setUploadStatus("Upload failed.");
            }
        } catch (error) {
            console.error("Error uploading file:", error);
            setUploadStatus("Error uploading file.");
        }
    };

    useEffect(() => {
        FHIR.oauth2.ready()
            .then(client => {
                // Get Patient
                client.patient.read().then(
                    (pt) => setPatient(pt),
                    (err) => setError("Could not fetch patient: " + err)
                );

                // Get Provider (User) - if available
                // The user ID is often in the id_token or we can try to ready the user resource if scope permits
                if (client.user.id) {
                    client.user.read().then(
                        (user) => setPractitioner(user),
                        (err) => console.log("Could not fetch user: " + err)
                    );
                } else {
                    // Fallback: try to see if we can get it from the token response
                    console.log("No user ID found in client state", client);
                }

                setLoading(false);
            })
            .catch((err) => {
                // If we are not in a frame and not ready, we might just be at the root.
                // But usually ready() rejects if no auth state is found.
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
                <h2>image Upload</h2>
                <input type="file" onChange={handleFileChange} />
                <button onClick={handleUpload} style={{ marginLeft: '10px' }}>Upload</button>
                {uploadStatus && <p>{uploadStatus}</p>}
            </div>
        </div>
    );
}

export default App;
