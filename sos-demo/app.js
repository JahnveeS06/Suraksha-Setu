/**
 * Smart Tourist Safety — SOS Application Controller
 */

let countdownInterval = null;
let activeSOSRecord = null;
let activeLocationTimer = null;
let leafletMap = null;
let leafletMarker = null;

// Initialize on DOM load
document.addEventListener("DOMContentLoaded", async () => {
    await initApp();
});

async function initApp() {
    // 1. Initialize IndexedDB
    try {
        await window.sosDB.initDB();
        console.log("IndexedDB initialized successfully.");
    } catch (e) {
        console.error("Failed to initialize IndexedDB:", e);
    }

    // 2. Setup Network Listeners
    updateNetworkStatusUI();
    window.addEventListener("online", () => {
        updateNetworkStatusUI();
        triggerAutoSync();
    });
    window.addEventListener("offline", () => {
        updateNetworkStatusUI();
    });

    // 3. Setup UI Credentials & Config from localStorage
    loadConfigFromStorage();

    // 4. Update Last Known Location Display
    await updateLastKnownLocationUI();

    // 5. Update Debug Panel
    await updateDebugPanel();

    // 6. Check existing active/queued SOS records
    await restoreActiveSOSUI();

    // 7. Auto-sync if online
    if (navigator.onLine) {
        triggerAutoSync();
    }
}

/**
 * Network state UI handler
 */
function updateNetworkStatusUI() {
    const isOnline = navigator.onLine;
    const badge = document.getElementById("network-badge");
    const indicator = document.getElementById("network-indicator-text");

    if (badge && indicator) {
        if (isOnline) {
            badge.className = "status-badge online";
            indicator.textContent = "ONLINE";
        } else {
            badge.className = "status-badge offline";
            indicator.textContent = "OFFLINE";
        }
    }

    updateDebugPanel();
}

/**
 * Storage & Token Helpers
 */
function loadConfigFromStorage() {
    const tokenInput = document.getElementById("auth-token-input");
    const touristInput = document.getElementById("tourist-id-input");
    const apiInput = document.getElementById("api-url-input");

    if (tokenInput) tokenInput.value = window.sosAPI.getAuthToken();
    if (touristInput) touristInput.value = window.sosAPI.getTouristId();
    if (apiInput) apiInput.value = window.sosAPI.getApiBaseUrl();
}

function saveConfigToStorage() {
    const tokenInput = document.getElementById("auth-token-input");
    const touristInput = document.getElementById("tourist-id-input");
    const apiInput = document.getElementById("api-url-input");

    if (tokenInput) localStorage.setItem("sos_auth_token", tokenInput.value.trim());
    if (touristInput) localStorage.setItem("sos_tourist_id", touristInput.value.trim());
    if (apiInput) localStorage.setItem("sos_api_base_url", apiInput.value.trim());

    alert("Configuration saved!");
    updateDebugPanel();
}

/**
 * Geolocation & Last Known Location UI
 */
async function refreshGPS() {
    const btn = document.getElementById("btn-refresh-gps");
    if (btn) btn.disabled = true;

    try {
        const loc = await window.sosLocation.getLiveLocation();
        await updateLastKnownLocationUI(loc);
        alert(`Fresh GPS location acquired: ${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`);
    } catch (err) {
        alert(`Could not fetch live GPS: ${err.message || err}`);
    } finally {
        if (btn) btn.disabled = false;
        await updateDebugPanel();
    }
}

async function updateLastKnownLocationUI(explicitLoc = null) {
    const latEl = document.getElementById("loc-lat");
    const lngEl = document.getElementById("loc-lng");
    const accEl = document.getElementById("loc-acc");
    const timeEl = document.getElementById("loc-time");

    let loc = explicitLoc;
    if (!loc) {
        loc = await window.sosDB.getLastKnownLocation();
    }

    if (loc && loc.latitude !== undefined && loc.longitude !== undefined) {
        if (latEl) latEl.textContent = loc.latitude.toFixed(6);
        if (lngEl) lngEl.textContent = loc.longitude.toFixed(6);
        if (accEl) accEl.textContent = loc.accuracy ? `±${Math.round(loc.accuracy)}m` : "N/A";
        if (timeEl) timeEl.textContent = new Date(loc.timestamp).toLocaleTimeString();
    } else {
        if (latEl) latEl.textContent = "Not saved";
        if (lngEl) lngEl.textContent = "Not saved";
        if (accEl) accEl.textContent = "N/A";
        if (timeEl) timeEl.textContent = "N/A";
    }
}

/**
 * Countdown Controller & SOS Trigger
 */
function startSOSCountdown() {
    const overlay = document.getElementById("countdown-overlay");
    const numberEl = document.getElementById("countdown-number");
    const messageEl = document.getElementById("sos-feedback-msg");

    if (messageEl) messageEl.textContent = "";

    let secondsLeft = 5;
    if (numberEl) numberEl.textContent = secondsLeft;
    if (overlay) overlay.classList.remove("hidden");

    if (countdownInterval) clearInterval(countdownInterval);

    countdownInterval = setInterval(() => {
        secondsLeft--;
        if (numberEl) numberEl.textContent = secondsLeft;

        if (secondsLeft <= 0) {
            clearInterval(countdownInterval);
            countdownInterval = null;
            if (overlay) overlay.classList.add("hidden");
            executeSOSActivation();
        }
    }, 1000);
}

function cancelSOSCountdown() {
    if (countdownInterval) {
        clearInterval(countdownInterval);
        countdownInterval = null;
    }
    const overlay = document.getElementById("countdown-overlay");
    if (overlay) overlay.classList.add("hidden");

    const messageEl = document.getElementById("sos-feedback-msg");
    if (messageEl) messageEl.textContent = "🚨 SOS Trigger Cancelled.";
    console.log("SOS countdown cancelled by user. No request or local record created.");
}

/**
 * Execute SOS Activation:
 * 1. Obtain location (Live GPS -> Last Known -> Unavailable)
 * 2. Store in IndexedDB
 * 3. Attempt online submission if connected, or queue offline if disconnected
 */
async function executeSOSActivation() {
    console.log("Executing SOS Activation...");
    const feedbackEl = document.getElementById("sos-feedback-msg");
    if (feedbackEl) feedbackEl.textContent = "Acquiring location and activating SOS...";

    // 1. Resolve Location
    const loc = await window.sosLocation.getSOSLocation();

    // 2. Build local SOS record
    const localRecord = {
        local_sos_id: crypto.randomUUID(),
        tourist_id: window.sosAPI.getTouristId(),
        triggered_at: new Date().toISOString(),
        latitude: loc.latitude,
        longitude: loc.longitude,
        accuracy: loc.accuracy,
        location_source: loc.location_source,
        description: `Emergency SOS Alert (${loc.location_source})`,
        severity: "HIGH",
        status: "QUEUED_OFFLINE"
    };

    // 3. Save to IndexedDB
    activeSOSRecord = await window.sosDB.queueSOSRecord(localRecord);
    await updateLastKnownLocationUI(loc);
    await updateDebugPanel();

    // 4. Update UI with Active SOS
    displayActiveSOSCard(activeSOSRecord);

    // 5. If Online, attempt immediate backend transmission
    if (navigator.onLine && window.sosAPI.getAuthToken()) {
        try {
            if (feedbackEl) feedbackEl.textContent = "Transmitting SOS to FastAPI backend...";
            const res = await window.sosAPI.submitSOSOnline(activeSOSRecord);
            activeSOSRecord = await window.sosDB.updateSOSRecordStatus(activeSOSRecord.local_sos_id, "SYNCED", {
                server_sos_id: res.sos_id,
                server_incident_id: res.incident_id
            });
            displayActiveSOSCard(activeSOSRecord);
            if (feedbackEl) feedbackEl.textContent = "🟢 SOS Transmitted & Synced with Server!";
        } catch (err) {
            console.warn("Online transmission attempt failed, record remains QUEUED_OFFLINE:", err);
            if (feedbackEl) feedbackEl.textContent = "🔴 Transmit failed. Saved locally; will auto-sync when network improves.";
        }
    } else {
        if (feedbackEl) feedbackEl.textContent = "🔴 OFFLINE: SOS saved locally & queued for auto-sync.";
    }

    // 6. Start periodic 2-min location update if active
    startPeriodicLocationTracking();
}

/**
 * Display Active SOS Card
 */
function displayActiveSOSCard(record) {
    const card = document.getElementById("active-sos-card");
    if (!card) return;

    card.classList.remove("hidden");

    const statusBadge = document.getElementById("sos-card-status-badge");
    const sourceBadge = document.getElementById("sos-card-source-badge");
    const latLngEl = document.getElementById("sos-card-coords");
    const serverIdEl = document.getElementById("sos-card-server-id");
    const localIdEl = document.getElementById("sos-card-local-id");
    const msgEl = document.getElementById("sos-card-message");

    if (record.status === "SYNCED") {
        card.className = "card sos-active-card synced";
        if (statusBadge) {
            statusBadge.className = "sos-status-tag synced";
            statusBadge.textContent = "SYNCED WITH SERVER";
        }
        if (msgEl) msgEl.textContent = "Your SOS alert has been received by emergency services.";
    } else {
        card.className = "card sos-active-card";
        if (statusBadge) {
            statusBadge.className = "sos-status-tag queued";
            statusBadge.textContent = "QUEUED OFFLINE";
        }
        if (msgEl) msgEl.textContent = "Your SOS has been saved locally and will be transmitted automatically when connectivity returns.";
    }

    if (sourceBadge) {
        sourceBadge.textContent = (record.location_source || "UNAVAILABLE").toUpperCase();
    }

    if (latLngEl) {
        if (record.latitude !== null && record.longitude !== null) {
            latLngEl.textContent = `${Number(record.latitude).toFixed(6)}, ${Number(record.longitude).toFixed(6)}`;
        } else {
            latLngEl.textContent = "Location Unavailable";
        }
    }

    if (localIdEl) localIdEl.textContent = record.local_sos_id;
    if (serverIdEl) serverIdEl.textContent = record.server_sos_id || "Pending Sync";

    // Update map marker if available
    updateMap(record.latitude, record.longitude);
}

/**
 * Restore UI state from stored IndexedDB records
 */
async function restoreActiveSOSUI() {
    try {
        const records = await window.sosDB.getAllSOSRecords();
        if (records && records.length > 0) {
            activeSOSRecord = records[0];
            displayActiveSOSCard(activeSOSRecord);
        }
    } catch (e) {
        console.warn("Could not restore active SOS UI:", e);
    }
}

/**
 * Automatic Sync Trigger
 */
async function triggerAutoSync() {
    const feedbackEl = document.getElementById("sos-feedback-msg");
    console.log("Triggering background sync process...");

    const result = await window.sosAPI.syncQueuedSOS(async (status, record, serverRes) => {
        if (status === "SYNCED" && activeSOSRecord && activeSOSRecord.local_sos_id === record.local_sos_id) {
            activeSOSRecord.status = "SYNCED";
            activeSOSRecord.server_sos_id = serverRes ? serverRes.sos_id : record.server_sos_id;
            displayActiveSOSCard(activeSOSRecord);
        }
        await updateDebugPanel();
    });

    if (result.synced > 0) {
        if (feedbackEl) feedbackEl.textContent = `🟢 Successfully synchronized ${result.synced} offline SOS alert(s)!`;
        await restoreActiveSOSUI();
    }
    await updateDebugPanel();
}

/**
 * Map Integration (Leaflet fallback)
 */
function updateMap(lat, lng) {
    const mapDiv = document.getElementById("map");
    if (!mapDiv || lat === null || lng === null || typeof L === "undefined") return;

    try {
        if (!leafletMap) {
            leafletMap = L.map('map').setView([lat, lng], 14);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                maxZoom: 19,
                attribution: '© OpenStreetMap'
            }).addTo(leafletMap);
        } else {
            leafletMap.setView([lat, lng], 14);
        }

        if (leafletMarker) {
            leafletMarker.setLatLng([lat, lng]);
        } else {
            leafletMarker = L.marker([lat, lng]).addTo(leafletMap)
                .bindPopup("🚨 Active SOS Location").openPopup();
        }
    } catch (err) {
        console.warn("Leaflet map rendering deferred:", err);
    }
}

/**
 * Periodic Location Tracking while SOS is active (Step 14)
 */
function startPeriodicLocationTracking() {
    if (activeLocationTimer) clearInterval(activeLocationTimer);

    // Track location every 2 minutes
    activeLocationTimer = setInterval(async () => {
        if (!activeSOSRecord || activeSOSRecord.status === "RESOLVED") {
            clearInterval(activeLocationTimer);
            return;
        }

        try {
            console.log("Periodic SOS location update check...");
            const freshLoc = await window.sosLocation.getLiveLocation();
            await updateLastKnownLocationUI(freshLoc);
            if (activeSOSRecord) {
                activeSOSRecord.latitude = freshLoc.latitude;
                activeSOSRecord.longitude = freshLoc.longitude;
                updateMap(freshLoc.latitude, freshLoc.longitude);
            }
        } catch (err) {
            console.warn("Periodic location check skipped:", err);
        }
    }, 120000);
}

/**
 * Debug Panel Data Renderer
 */
async function updateDebugPanel() {
    const networkVal = document.getElementById("dbg-network");
    const lastLocVal = document.getElementById("dbg-last-loc");
    const idbVal = document.getElementById("dbg-idb");
    const queueVal = document.getElementById("dbg-queue");
    const backendVal = document.getElementById("dbg-backend");

    if (networkVal) networkVal.textContent = navigator.onLine ? "ONLINE" : "OFFLINE";

    try {
        const lastLoc = await window.sosDB.getLastKnownLocation();
        if (lastLocVal) lastLocVal.textContent = lastLoc ? "PRESENT" : "NOT PRESENT";
    } catch (e) {
        if (lastLocVal) lastLocVal.textContent = "ERROR";
    }

    if (idbVal) idbVal.textContent = "WORKING";

    try {
        const queued = await window.sosDB.getQueuedSOSRecords();
        if (queueVal) queueVal.textContent = `${queued.length} Pending`;
    } catch (e) {
        if (queueVal) queueVal.textContent = "0";
    }

    if (backendVal) {
        backendVal.textContent = window.sosAPI.getAuthToken() ? "TOKEN LOADED" : "NO TOKEN";
    }
}

// Global Exports
window.sosApp = {
    startSOSCountdown,
    cancelSOSCountdown,
    saveConfigToStorage,
    refreshGPS,
    triggerAutoSync
};
