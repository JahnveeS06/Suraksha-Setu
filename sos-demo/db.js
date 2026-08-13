/**
 * Smart Tourist Safety — IndexedDB Local Queue Manager
 * Database Name: smart_tourist_safety_sos
 * Stores:
 *   - last_location: Key "latest" => { latitude, longitude, accuracy, timestamp }
 *   - sos_queue: Key "local_sos_id" => { local_sos_id, tourist_id, triggered_at, latitude, longitude, accuracy, location_source, description, severity, status, server_sos_id, server_incident_id, synced_at }
 */

const DB_NAME = "smart_tourist_safety_sos";
const DB_VERSION = 1;
const STORE_LOCATION = "last_location";
const STORE_QUEUE = "sos_queue";

let dbInstance = null;

/**
 * Initialize and open IndexedDB
 */
async function initDB() {
    if (dbInstance) return dbInstance;

    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(STORE_LOCATION)) {
                db.createObjectStore(STORE_LOCATION, { keyPath: "id" });
            }
            if (!db.objectStoreNames.contains(STORE_QUEUE)) {
                const queueStore = db.createObjectStore(STORE_QUEUE, { keyPath: "local_sos_id" });
                queueStore.createIndex("status", "status", { unique: false });
                queueStore.createIndex("triggered_at", "triggered_at", { unique: false });
            }
        };

        request.onsuccess = (event) => {
            dbInstance = event.target.result;
            resolve(dbInstance);
        };

        request.onerror = (event) => {
            console.error("IndexedDB error:", event.target.error);
            reject(event.target.error);
        };
    });
}

/**
 * Save last-known GPS location to IndexedDB
 */
async function saveLastKnownLocation(locationData) {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_LOCATION, "readwrite");
        const store = tx.objectStore(STORE_LOCATION);
        const record = {
            id: "latest",
            latitude: locationData.latitude,
            longitude: locationData.longitude,
            accuracy: locationData.accuracy || null,
            timestamp: locationData.timestamp || new Date().toISOString()
        };
        const request = store.put(record);
        request.onsuccess = () => resolve(record);
        request.onerror = (e) => reject(e.target.error);
    });
}

/**
 * Read last-known GPS location from IndexedDB
 */
async function getLastKnownLocation() {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_LOCATION, "readonly");
        const store = tx.objectStore(STORE_LOCATION);
        const request = store.get("latest");
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = (e) => reject(e.target.error);
    });
}

/**
 * Save an SOS record to the offline queue in IndexedDB
 */
async function queueSOSRecord(sosRecord) {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, "readwrite");
        const store = tx.objectStore(STORE_QUEUE);
        const record = {
            local_sos_id: sosRecord.local_sos_id || crypto.randomUUID(),
            tourist_id: sosRecord.tourist_id || null,
            triggered_at: sosRecord.triggered_at || new Date().toISOString(),
            latitude: sosRecord.latitude !== undefined ? sosRecord.latitude : null,
            longitude: sosRecord.longitude !== undefined ? sosRecord.longitude : null,
            accuracy: sosRecord.accuracy || null,
            location_source: sosRecord.location_source || "unavailable",
            description: sosRecord.description || "Offline Emergency SOS Alert",
            severity: sosRecord.severity || "HIGH",
            status: sosRecord.status || "QUEUED_OFFLINE",
            server_sos_id: sosRecord.server_sos_id || null,
            server_incident_id: sosRecord.server_incident_id || null,
            synced_at: sosRecord.synced_at || null
        };
        const request = store.put(record);
        request.onsuccess = () => resolve(record);
        request.onerror = (e) => reject(e.target.error);
    });
}

/**
 * Get all queued offline SOS records waiting to be synced
 */
async function getQueuedSOSRecords() {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, "readonly");
        const store = tx.objectStore(STORE_QUEUE);
        const request = store.getAll();
        request.onsuccess = () => {
            const all = request.result || [];
            const queued = all.filter(r => r.status === "QUEUED_OFFLINE");
            resolve(queued);
        };
        request.onerror = (e) => reject(e.target.error);
    });
}

/**
 * Get all SOS records in the IndexedDB queue (for local dispatcher demo view)
 */
async function getAllSOSRecords() {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, "readonly");
        const store = tx.objectStore(STORE_QUEUE);
        const request = store.getAll();
        request.onsuccess = () => {
            const list = request.result || [];
            // Sort by triggered_at descending
            list.sort((a, b) => new Date(b.triggered_at) - new Date(a.triggered_at));
            resolve(list);
        };
        request.onerror = (e) => reject(e.target.error);
    });
}

/**
 * Update a queued SOS record status (e.g. to "SYNCING" or "SYNCED")
 */
async function updateSOSRecordStatus(local_sos_id, newStatus, serverData = {}) {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_QUEUE, "readwrite");
        const store = tx.objectStore(STORE_QUEUE);
        const getReq = store.get(local_sos_id);
        getReq.onsuccess = () => {
            const record = getReq.result;
            if (!record) return reject(new Error("Record not found"));

            record.status = newStatus;
            if (serverData.server_sos_id) record.server_sos_id = serverData.server_sos_id;
            if (serverData.server_incident_id) record.server_incident_id = serverData.server_incident_id;
            if (newStatus === "SYNCED") record.synced_at = new Date().toISOString();

            const putReq = store.put(record);
            putReq.onsuccess = () => resolve(record);
            putReq.onerror = (e) => reject(e.target.error);
        };
        getReq.onerror = (e) => reject(e.target.error);
    });
}

/**
 * Clear all records (for testing reset)
 */
async function clearAllRecords() {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_LOCATION, STORE_QUEUE], "readwrite");
        tx.objectStore(STORE_LOCATION).clear();
        tx.objectStore(STORE_QUEUE).clear();
        tx.oncomplete = () => resolve(true);
        tx.onerror = (e) => reject(e.target.error);
    });
}

window.sosDB = {
    initDB,
    saveLastKnownLocation,
    getLastKnownLocation,
    queueSOSRecord,
    getQueuedSOSRecords,
    getAllSOSRecords,
    updateSOSRecordStatus,
    clearAllRecords
};
