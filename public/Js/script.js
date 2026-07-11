const socket = io();

const statusEl = document.getElementById("connection-status");
const peerCountEl = document.getElementById("peer-count");
const mapStateEl = document.getElementById("map-state");
const coordinatesEl = document.getElementById("coordinates");
const lastUpdatedEl = document.getElementById("last-updated");
const nameInputEl = document.getElementById("name-input");
const nameSubmitButtonEl = document.getElementById("name-submit-button");
const nameFeedbackEl = document.getElementById("name-feedback");
const shareButtonEl = document.getElementById("share-link-button");
const shareFeedbackEl = document.getElementById("share-feedback");

const formatCoordinate = (value) => Number(value).toFixed(5);
const formatTimestamp = () => new Intl.DateTimeFormat([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
}).format(new Date());

const updateStatus = (label, tone) => {
    if (statusEl) {
        statusEl.textContent = label;
        statusEl.dataset.state = tone;
    }
};

const updatePeerCount = (markers) => {
    if (peerCountEl) {
        peerCountEl.textContent = String(Object.keys(markers).length).padStart(2, "0");
    }
};

const getStoredName = () => localStorage.getItem("realtime-tracking-name") || "";

const normalizeName = (value) => value.trim().replace(/\s+/g, " ").slice(0, 24);

const setNameFeedback = (message) => {
    if (nameFeedbackEl) {
        nameFeedbackEl.textContent = message;
    }
};

const getActiveName = () => normalizeName(getStoredName() || (nameInputEl ? nameInputEl.value : ""));

const setMarkerLabel = (marker, name) => {
    const safeName = name || "Unknown user";
    marker.bindTooltip(safeName, {
        permanent: true,
        direction: "top",
        offset: [0, -10],
        className: "user-label"
    });
};

const setShareFeedback = (message) => {
    if (shareFeedbackEl) {
        shareFeedbackEl.textContent = message;
    }
};

const getShareLink = () => `${window.location.origin}${window.location.pathname}`;

const copyShareLink = async () => {
    const shareUrl = getShareLink();

    if (navigator.share) {
        try {
            await navigator.share({
                title: document.title,
                text: "Open this live location tracking map",
                url: shareUrl
            });
            setShareFeedback("Share sheet opened");
            return;
        } catch (error) {
            if (error && error.name === "AbortError") {
                setShareFeedback("Share cancelled");
                return;
            }
        }
    }

    try {
        await navigator.clipboard.writeText(shareUrl);
        setShareFeedback("Link copied to clipboard");
    } catch (error) {
        window.prompt("Copy this link:", shareUrl);
        setShareFeedback("Copy the link from the prompt");
    }
};

const beginTracking = () => {
    const name = normalizeName(nameInputEl ? nameInputEl.value : "");

    if (!name) {
        setNameFeedback("Please enter your name first");
        if (nameInputEl) {
            nameInputEl.focus();
        }
        return;
    }

    localStorage.setItem("realtime-tracking-name", name);
    setNameFeedback(`Tracking as ${name}`);

    if (nameSubmitButtonEl) {
        nameSubmitButtonEl.textContent = "Tracking enabled";
        nameSubmitButtonEl.disabled = true;
    }

    if (nameInputEl) {
        nameInputEl.disabled = true;
    }

    if (mapStateEl) {
        mapStateEl.textContent = "Live";
    }
};

if (nameInputEl) {
    const storedName = getStoredName();

    if (storedName) {
        nameInputEl.value = storedName;
        beginTracking();
    }
}

const updateCoordinatePanel = (latitude, longitude) => {
    if (coordinatesEl) {
        coordinatesEl.textContent = `${formatCoordinate(latitude)}, ${formatCoordinate(longitude)}`;
    }

    if (lastUpdatedEl) {
        lastUpdatedEl.textContent = `Updated at ${formatTimestamp()}`;
    }

    if (mapStateEl) {
        mapStateEl.textContent = "Live";
    }
};

const map = L.map("map", {
    zoomControl: true
}).setView([0, 0], 2);

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png").addTo(map);

socket.on("connect", () => {
    updateStatus("Connected", "online");
});

socket.on("disconnect", () => {
    updateStatus("Disconnected", "offline");
});

if (shareButtonEl) {
    shareButtonEl.addEventListener("click", copyShareLink);
}

if (nameSubmitButtonEl) {
    nameSubmitButtonEl.addEventListener("click", beginTracking);
}

if (nameInputEl) {
    nameInputEl.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            beginTracking();
        }
    });
}

if(navigator.geolocation){
    navigator.geolocation.watchPosition((position) => {
       const {latitude, longitude} =  position.coords;
       const name = getActiveName();

       if (!name) {
           updateStatus("Add name first", "warning");
           setNameFeedback("Please enter your name to start tracking");
           return;
       }

       socket.emit("send-location", {latitude, longitude, name})

       map.flyTo([latitude, longitude], 16, {
        animate: true,
        duration: 1
       });
       updateCoordinatePanel(latitude, longitude);
    },(error) => {
        console.log(error);
        if (mapStateEl) {
            mapStateEl.textContent = "Location access needed";
        }
        updateStatus("Location blocked", "warning");
    },
    {
        enableHighAccuracy: true,
        timeout: 5000,
        maximumAge: 0
    }
    );
}

const markers = {};

socket.on("location",(data) => {
    const {id, latitude, longitude, name} = data;
    // map.setView([latitude, longitude], 10);  
    const markerName = normalizeName(name || "Unknown user");

    if(markers[id]){
        markers[id].setLatLng([latitude, longitude]);
        setMarkerLabel(markers[id], markerName);
    }else{
        markers[id] = L.marker([latitude, longitude]).addTo(map);
        setMarkerLabel(markers[id], markerName);
    }

    updatePeerCount(markers);
});

socket.on("User-disconnected", (id) => {
    if(markers[id]){
        map.removeLayer(markers[id]);
        delete markers[id];
    }

    updatePeerCount(markers);
});