# Smart Tourist Safety — Standalone Offline-First SOS Module

An offline-first Emergency SOS module built with plain HTML5, CSS3, JavaScript, IndexedDB, Service Worker PWA caching, and automatic synchronization with the FastAPI + Supabase backend.

---

## 📁 File Structure

```
sos-demo/
├── index.html        # Mobile-first SOS user interface & countdown controller
├── authority.html    # Local Offline Dispatcher View (IndexedDB local queue inspector)
├── styles.css        # Modern glassmorphic styling & responsive layouts
├── app.js            # Main application controller & state manager
├── db.js             # IndexedDB wrapper (last_location & sos_queue object stores)
├── location.js       # Geolocation API wrapper with last-known position fallback
├── api.js            # FastAPI & Supabase HTTP client & background sync worker
├── manifest.json     # Web App Manifest for PWA installation
├── sw.js             # Service Worker for offline application shell caching
└── README.md         # Testing procedures and teammate integration guide
```

---

## 🚀 How to Run the Demo

### 1. Ensure Backend is Running
Start your FastAPI backend server:

```bash
cd backend
uvicorn main:app --reload --port 8000
```

### 2. Start a Local Static Web Server for `sos-demo`
Serve the `sos-demo/` directory using Python's built-in HTTP server:

```bash
cd sos-demo
python -m http.server 8080
```

Open your browser to: **`http://localhost:8080`**

---

## 🧪 Exact Step-by-Step Testing Procedure

### TEST A — ONLINE SOS
1. Ensure your FastAPI server is running on `http://localhost:8000`.
2. Open `http://localhost:8080` in Chrome/Edge/Firefox.
3. Verify the header shows `🟢 ONLINE`.
4. In the **Auth & Configuration** card, paste a valid Supabase JWT Access Token (or click *Save Credentials*).
5. Click **Refresh GPS** to capture a fresh location. Verify the **Last Known Location** card updates with coordinates.
6. Click the big red **🚨 SOS PRESS FOR HELP** button.
7. Observe the 5-second countdown timer. Allow it to reach zero.
8. **Result**:
   * Current GPS position is captured (`location_source = LIVE`).
   * HTTP POST request is transmitted to `http://localhost:8000/api/v1/sos`.
   * FastAPI responds with `201 Created`.
   * UI displays **ACTIVE SOS STATUS** with `SYNCED WITH SERVER` and returned Server SOS ID.

---

### TEST B — CANCEL SOS COUNTDOWN
1. Click the big red **🚨 SOS PRESS FOR HELP** button.
2. During the 5-second countdown, click the prominent **CANCEL** button.
3. **Result**:
   * Countdown stops immediately and overlay closes.
   * Feedback message shows `🚨 SOS Trigger Cancelled.`
   * **No backend HTTP request is sent and no IndexedDB record is created.**

---

### TEST C — OFFLINE SOS ACTIVATION
1. Ensure you have previously captured a location (so **Last Known Location** shows coordinates).
2. Open Chrome DevTools (`F12`) -> **Network** tab -> Check **Offline** (or disconnect Wi-Fi / mobile data).
3. Confirm the UI header status updates to `🔴 OFFLINE`.
4. Click the **🚨 SOS PRESS FOR HELP** button and let the countdown reach zero.
5. **Result**:
   * Live GPS attempt falls back seamlessly to IndexedDB last-known location (`location_source = LAST KNOWN`).
   * An SOS record is generated (`local_sos_id = <uuid>`) and saved to IndexedDB with status `QUEUED_OFFLINE`.
   * UI displays **🚨 ACTIVE SOS STATUS** with `QUEUED OFFLINE` and message: *"Your SOS has been saved locally and will be transmitted automatically when connectivity returns."*
6. Open **`http://localhost:8080/authority.html`** while offline.
7. **Result**:
   * The Local Offline Dispatcher view renders the queued SOS record directly from IndexedDB without requiring internet connectivity!

---

### TEST D — AUTOMATIC NETWORK SYNCHRONIZATION
1. Re-enable network connectivity (Uncheck **Offline** in Chrome DevTools or reconnect Wi-Fi).
2. Observe the UI header status switch back to `🟢 ONLINE`.
3. The `window.addEventListener("online")` event triggers `sosAPI.syncQueuedSOS()`.
4. **Result**:
   * Background sync worker submits all `QUEUED_OFFLINE` records to `http://localhost:8000/api/v1/sos`.
   * FastAPI receives the payload and inserts the incident into Supabase PostgreSQL.
   * Server returns `201 Created` with real `sos_id` and `incident_id`.
   * Local IndexedDB record updates to status `SYNCED`.
   * Active SOS UI card automatically switches to `SYNCED WITH SERVER` and displays the Server SOS ID.

---

## 🔗 Teammate Integration Guide

When ready to integrate this offline-first SOS module into your team's main frontend codebase, expose these clean JavaScript modules:

### Integration Interface

```javascript
// 1. Trigger SOS (initiates location acquisition & local queueing/transmission)
const sosRecord = await window.sosApp.executeSOSActivation();

// 2. Fetch last-known location
const lastLoc = await window.sosDB.getLastKnownLocation();

// 3. Check current pending offline queue
const queuedRecords = await window.sosDB.getQueuedSOSRecords();

// 4. Manually trigger synchronization
const syncResult = await window.sosAPI.syncQueuedSOS();

// 5. Cancel active countdown
window.sosApp.cancelSOSCountdown();
```

*To integrate later, your team's main SOS button simply calls `sosApp.startSOSCountdown()` or `sosApp.executeSOSActivation()`.*
