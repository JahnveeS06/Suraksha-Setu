/**
 * Smart Tourist Safety — Geolocation & Fallback Manager
 */

/**
 * Fetch fresh GPS location from browser Geolocation API
 */
async function getLiveLocation(options = { timeout: 6000, maxAge: 0, enableHighAccuracy: true }) {
    if (!navigator.geolocation) {
        throw new Error("Geolocation API not supported by browser");
    }

    return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const locData = {
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    accuracy: position.coords.accuracy,
                    timestamp: new Date(position.timestamp).toISOString(),
                    location_source: "live"
                };

                // Persist fresh location as last-known location in IndexedDB
                try {
                    await window.sosDB.saveLastKnownLocation(locData);
                } catch (err) {
                    console.warn("Could not save last known location to IndexedDB:", err);
                }

                resolve(locData);
            },
            (error) => {
                reject(error);
            },
            options
        );
    });
}

/**
 * Robust SOS Location Resolver:
 * 1. Tries live GPS position
 * 2. Falls back to last-known position in IndexedDB
 * 3. Falls back to "unavailable" (Never blocks SOS activation!)
 */
async function getSOSLocation() {
    try {
        console.log("Attempting live GPS location acquisition...");
        const liveLoc = await getLiveLocation();
        console.log("Live GPS acquired:", liveLoc);
        return liveLoc;
    } catch (gpsError) {
        console.warn("Live GPS unavailable or timed out:", gpsError.message || gpsError);

        // Fallback 1: Try reading last-known location from IndexedDB
        try {
            const lastKnown = await window.sosDB.getLastKnownLocation();
            if (lastKnown && lastKnown.latitude && lastKnown.longitude) {
                console.log("Using last-known location from IndexedDB:", lastKnown);
                return {
                    latitude: lastKnown.latitude,
                    longitude: lastKnown.longitude,
                    accuracy: lastKnown.accuracy || null,
                    timestamp: lastKnown.timestamp,
                    location_source: "last_known"
                };
            }
        } catch (dbError) {
            console.warn("Could not read last-known location from IndexedDB:", dbError);
        }

        // Fallback 2: Unavailable (SOS proceeds without location)
        console.log("No GPS or last-known location available. Proceeding with 'unavailable'.");
        return {
            latitude: null,
            longitude: null,
            accuracy: null,
            timestamp: new Date().toISOString(),
            location_source: "unavailable"
        };
    }
}

window.sosLocation = {
    getLiveLocation,
    getSOSLocation
};
