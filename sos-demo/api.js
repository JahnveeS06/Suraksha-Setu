/**
 * Smart Tourist Safety — FastAPI & Supabase Synchronization Client
 */

let isSyncing = false;

function getApiBaseUrl() {
    return localStorage.getItem("sos_api_base_url") || "http://localhost:8000/api/v1";
}

function getAuthToken() {
    return localStorage.getItem("sos_auth_token") || "";
}

function getTouristId() {
    return localStorage.getItem("sos_tourist_id") || "eee6684b-dee5-4471-bfd0-00b9a7ee9b66";
}

/**
 * Convenience helper to authenticate with FastAPI backend
 */
async function loginWithCredentials(email, password) {
    const baseUrl = getApiBaseUrl();
    const response = await fetch(`${baseUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: email, password: password })
    });

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Login failed (${response.status}): ${errorText}`);
    }

    const data = await response.json();
    if (data.access_token) {
        localStorage.setItem("sos_auth_token", data.access_token);
        if (data.auth_id) {
            // Default tourist_id to auth_id if not separately set
            if (!localStorage.getItem("sos_tourist_id")) {
                localStorage.setItem("sos_tourist_id", "eee6684b-dee5-4471-bfd0-00b9a7ee9b66");
            }
        }
    }
    return data;
}

/**
 * Submit a single SOS payload to the FastAPI backend
 */
async function submitSOSOnline(sosRecord) {
    const baseUrl = getApiBaseUrl();
    const token = getAuthToken();

    if (!token) {
        throw new Error("No authentication token available");
    }

    const touristId = sosRecord.tourist_id || getTouristId();

    const payload = {
        tourist_id: touristId,
        latitude: sosRecord.latitude !== undefined ? sosRecord.latitude : null,
        longitude: sosRecord.longitude !== undefined ? sosRecord.longitude : null,
        description: sosRecord.description || `SOS Emergency Alert (${sosRecord.location_source || 'live'})`,
        severity: sosRecord.severity || "HIGH",
        trigger_source: "APP"
    };

    const response = await fetch(`${baseUrl}/sos`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Server returned status ${response.status}: ${errText}`);
    }

    return await response.json();
}

/**
 * Automatic Sync Processor: Reads all QUEUED_OFFLINE records from IndexedDB and submits them to FastAPI
 */
async function syncQueuedSOS(onProgressCallback) {
    if (isSyncing) {
        console.log("Sync process already in progress. Skipping duplicate invocation.");
        return { count: 0, synced: 0 };
    }

    if (!navigator.onLine) {
        console.log("Device is offline. Cannot perform synchronization.");
        return { count: 0, synced: 0, error: "Offline" };
    }

    const token = getAuthToken();
    if (!token) {
        console.warn("No auth token available. Synchronization deferred until login.");
        return { count: 0, synced: 0, error: "No Token" };
    }

    isSyncing = true;
    let syncedCount = 0;
    let queuedRecords = [];

    try {
        queuedRecords = await window.sosDB.getQueuedSOSRecords();
        console.log(`Found ${queuedRecords.length} queued offline SOS records to synchronize.`);

        for (const record of queuedRecords) {
            // Prevent duplicate sync attempts
            if (record.status === "SYNCED") continue;

            try {
                await window.sosDB.updateSOSRecordStatus(record.local_sos_id, "SYNCING");

                if (onProgressCallback) onProgressCallback("SYNCING", record);

                const serverResponse = await submitSOSOnline(record);
                console.log("Successfully synchronized SOS record:", serverResponse);

                await window.sosDB.updateSOSRecordStatus(record.local_sos_id, "SYNCED", {
                    server_sos_id: serverResponse.sos_id,
                    server_incident_id: serverResponse.incident_id
                });

                syncedCount++;
                if (onProgressCallback) onProgressCallback("SYNCED", record, serverResponse);
            } catch (err) {
                console.error(`Failed to synchronize SOS record ${record.local_sos_id}:`, err);
                // Revert status to QUEUED_OFFLINE for future retry
                await window.sosDB.updateSOSRecordStatus(record.local_sos_id, "QUEUED_OFFLINE");
                if (onProgressCallback) onProgressCallback("FAILED", record, err);
            }
        }
    } catch (e) {
        console.error("Error during synchronization process:", e);
    } finally {
        isSyncing = false;
    }

    return { count: queuedRecords.length, synced: syncedCount };
}

window.sosAPI = {
    getApiBaseUrl,
    getAuthToken,
    getTouristId,
    loginWithCredentials,
    submitSOSOnline,
    syncQueuedSOS
};
