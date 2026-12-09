// Clean Air Today — Plain JavaScript application
// Uses Open-Meteo Geocoding and Air Quality APIs (free, no API key required).

const DEFAULT_CITY = "Chennai";
const GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
const AIR_QUALITY_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
const ADVICE_FUNCTION_URL = "/.netlify/functions/advice";
const CHAT_FUNCTION_URL = "/.netlify/functions/chat";
const MAX_CHAT_LENGTH = 200;

// AQI bands ordered from lowest to highest, matching the 6 segments of the scale bar.
const AQI_BANDS = [
  {
    key: "good",
    max: 50,
    label: "Good",
    advice: "Great day to be outside",
    emoji: "😊",
    className: "band-good",
    minAqi: 0,
    maxAqi: 50
  },
  {
    key: "moderate",
    max: 100,
    label: "Moderate",
    advice: "Air is okay for most people",
    emoji: "🙂",
    className: "band-moderate",
    minAqi: 51,
    maxAqi: 100
  },
  {
    key: "sensitive",
    max: 150,
    label: "Unhealthy for sensitive people",
    advice: "Children, elders, and people with asthma should take it easy outside",
    emoji: "😷",
    className: "band-sensitive",
    minAqi: 101,
    maxAqi: 150
  },
  {
    key: "unhealthy",
    max: 200,
    label: "Unhealthy",
    advice: "Limit time outside today",
    emoji: "🚨",
    className: "band-unhealthy",
    minAqi: 151,
    maxAqi: 200
  },
  {
    key: "very_unhealthy",
    max: 300,
    label: "Very unhealthy",
    advice: "Avoid outdoor activity if you can",
    emoji: "⚠️",
    className: "band-very-unhealthy",
    minAqi: 201,
    maxAqi: 300
  },
  {
    key: "hazardous",
    max: Infinity,
    label: "Hazardous",
    advice: "Stay indoors and keep windows closed",
    emoji: "☠️",
    className: "band-hazardous",
    minAqi: 301,
    maxAqi: 500
  }
];

// DOM elements
const searchForm = document.getElementById("search-form");
const cityInput = document.getElementById("city-input");
const searchButton = document.getElementById("search-button");

const loadingState = document.getElementById("loading-state");
const errorState = document.getElementById("error-state");
const errorMessage = document.getElementById("error-message");
const resultsSection = document.getElementById("results-section");

const locationName = document.getElementById("location-name");
const verdictCard = document.getElementById("verdict-card");
const verdictEmoji = document.getElementById("verdict-emoji");
const verdictLevel = document.getElementById("verdict-level");
const verdictAdvice = document.getElementById("verdict-advice");
const scaleMarker = document.getElementById("scale-marker");

const valueAqi = document.getElementById("value-aqi");
const valuePm25 = document.getElementById("value-pm25");
const valuePm10 = document.getElementById("value-pm10");

const profileButtons = document.querySelectorAll(".profile-button");
const adviceSourceLabel = document.getElementById("advice-source-label");
const adviceFallbackNote = document.getElementById("advice-fallback-note");
const adviceLoading = document.getElementById("advice-loading");
const adviceList = document.getElementById("advice-list");

const chatMessagesEl = document.getElementById("chat-messages");
const chatTyping = document.getElementById("chat-typing");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatSendButton = document.getElementById("chat-send-button");
const chatCharCount = document.getElementById("chat-char-count");
const clearChatButton = document.getElementById("clear-chat-button");

// App state for advice and chat
let selectedProfile = "general";
let currentCityName = DEFAULT_CITY;
let currentAqiData = null;
let adviceRequestId = 0;
let chatHistory = [];
let isChatWaiting = false;

// Custom error types so we can show friendly, specific messages to the user
class FriendlyError extends Error {
  constructor(message) {
    super(message);
    this.name = "FriendlyError";
  }
}

/**
 * Toggle loading indicator and disable the search button while fetching.
 */
function setLoading(isLoading) {
  loadingState.hidden = !isLoading;
  searchButton.disabled = isLoading;
  if (isLoading) {
    errorState.hidden = true;
    resultsSection.hidden = true;
  }
}

/**
 * Display a friendly error message and hide results.
 */
function showError(message) {
  errorMessage.textContent = message;
  errorState.hidden = false;
  resultsSection.hidden = true;
}

/**
 * Fetch JSON from a URL with offline and HTTP error handling.
 */
async function fetchJson(url) {
  if (!navigator.onLine) {
    throw new FriendlyError("No internet connection. Please check your connection and try again.");
  }

  let response;
  try {
    response = await fetch(url);
  } catch (err) {
    // Network errors (e.g., offline or DNS failure) throw TypeError in fetch
    if (!navigator.onLine || err instanceof TypeError) {
      throw new FriendlyError("No internet connection. Please check your connection and try again.");
    }
    throw new FriendlyError("Something went wrong while checking the air quality. Please try again.");
  }

  if (!response.ok) {
    throw new FriendlyError("The air quality service is temporarily unavailable. Please try again in a moment.");
  }

  try {
    return await response.json();
  } catch {
    throw new FriendlyError("We received an unexpected response. Please try again in a moment.");
  }
}

/**
 * Look up a city's coordinates using the Open-Meteo Geocoding API.
 */
async function fetchCityCoordinates(cityName) {
  const url = `${GEOCODING_URL}?name=${encodeURIComponent(cityName)}&count=1`;
  const data = await fetchJson(url);

  if (!data.results || data.results.length === 0) {
    throw new FriendlyError(`We couldn't find "${cityName}". Please check the spelling and try another city.`);
  }

  const place = data.results[0];
  const displayParts = [place.name, place.country].filter(Boolean);

  return {
    latitude: place.latitude,
    longitude: place.longitude,
    displayName: displayParts.join(", ")
  };
}

/**
 * Fetch current air quality metrics for the given coordinates.
 */
async function fetchAirQuality(latitude, longitude) {
  const url = `${AIR_QUALITY_URL}?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&current=us_aqi,pm2_5,pm10`;
  const data = await fetchJson(url);

  if (!data.current || typeof data.current.us_aqi !== "number") {
    throw new FriendlyError("Air quality data is not available for this location right now.");
  }

  return data.current;
}

/**
 * Find the matching AQI band and its index (0 to 5) for a given US AQI value.
 */
function getAqiBand(aqi) {
  const index = AQI_BANDS.findIndex((band) => aqi <= band.max);
  const safeIndex = index === -1 ? AQI_BANDS.length - 1 : index;
  return { band: AQI_BANDS[safeIndex], index: safeIndex };
}

/**
 * Map an AQI value to a percentage (2% to 98%) across the 6 equal-width scale segments
 * so the marker always lands inside the matching color band.
 */
function getScaleMarkerPercent(aqi) {
  const { band, index } = getAqiBand(aqi);
  const segmentWidth = 100 / AQI_BANDS.length;
  const clampedAqi = Math.min(Math.max(aqi, band.minAqi), band.maxAqi);
  const progressInBand = (clampedAqi - band.minAqi) / (band.maxAqi - band.minAqi);
  const rawPercent = index * segmentWidth + progressInBand * segmentWidth;

  return Math.min(Math.max(rawPercent, 2), 98);
}

/**
 * Format a numeric reading cleanly, or show a friendly fallback if missing.
 */
function formatReading(value) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "Not available";
  }
  return Math.round(value).toString();
}

/**
 * Update the UI with the fetched location and air quality data.
 */
function renderResults(placeName, current) {
  const aqi = Math.round(current.us_aqi);
  const { band } = getAqiBand(aqi);

  locationName.textContent = placeName;

  // Reset band classes and apply the current one
  verdictCard.className = `verdict-card ${band.className}`;
  verdictEmoji.textContent = band.emoji;
  verdictLevel.textContent = `${band.label}: ${band.advice}`;
  verdictAdvice.textContent = `Today's Air Quality Score (AQI) is ${aqi}.`;

  // Position the scale marker
  scaleMarker.style.left = `${getScaleMarkerPercent(aqi)}%`;

  // Supporting numbers
  valueAqi.textContent = formatReading(current.us_aqi);
  valuePm25.textContent = formatReading(current.pm2_5);
  valuePm10.textContent = formatReading(current.pm10);

  // Save latest air quality data and load tailored advice
  currentCityName = placeName;
  currentAqiData = {
    aqi,
    pm25: typeof current.pm2_5 === "number" && Number.isFinite(current.pm2_5) ? current.pm2_5 : 0,
    pm10: typeof current.pm10 === "number" && Number.isFinite(current.pm10) ? current.pm10 : 0,
    bandKey: band.key,
    bandLabel: band.label
  };
  updateAdviceCard();

  resultsSection.hidden = false;
}

// Plain-language profile names for the AI prompt
const PROFILE_LABELS = {
  general: "General public",
  breathing: "I have breathing problems",
  commuter: "I travel by bike or bus",
  exercise: "I exercise outside",
  family: "I have kids or elderly parents at home"
};

// Standard written tips: 5 profiles x 6 air quality levels, 3 short tips each
// Order of tips: [1. Mask use, 2. Going outside, 3. Home ventilation]
const DOCTOR_WARNING = "If you feel unwell or have trouble breathing, see a doctor.";

const STANDARD_ADVICE = {
  general: {
    good: [
      "No mask is needed today.",
      "Enjoy outdoor plans and normal daily activities.",
      "Open your windows to let fresh air inside."
    ],
    moderate: [
      "Most people do not need a mask today.",
      "Spend time outside as usual, and take breaks if the air feels dusty.",
      "Open windows during quieter traffic hours for fresh air."
    ],
    sensitive: [
      "Carry a clean mask in case you pass dusty or smoky roads.",
      "Keep outdoor trips shorter and avoid busy main roads.",
      "Keep windows closed during rush hour and open them when air clears."
    ],
    unhealthy: [
      "Wear a well-fitting dust mask (like an N95) whenever you step outside.",
      `Cut down outdoor time and avoid heavy work outside. ${DOCTOR_WARNING}`,
      "Keep windows and doors closed to block outside dust."
    ],
    very_unhealthy: [
      "Wear a tight-fitting N95 mask if you must go outside at all.",
      `Stay indoors as much as possible and cancel outdoor plans. ${DOCTOR_WARNING}`,
      "Keep all windows shut and avoid burning incense, candles, or trash."
    ],
    hazardous: [
      "Wear a snug N95 mask even for a quick step outside.",
      `Stay inside all day and avoid any outdoor travel. ${DOCTOR_WARNING}`,
      "Seal gaps around windows and doors with damp cloths if smoke gets in."
    ]
  },
  breathing: {
    good: [
      "No mask is needed today, though carrying one is always fine.",
      "Today is a good day for a calm walk outside.",
      "Open windows for fresh air, and keep your regular inhaler or medicine handy."
    ],
    moderate: [
      "Wear a light mask on busy or dusty streets.",
      "Take short, easy trips outside and rest if your chest feels tight.",
      "Keep windows closed near busy roads and use a fan indoors."
    ],
    sensitive: [
      "Wear a well-fitting N95 mask every time you go outside.",
      "Stay indoors as much as you can and skip outdoor chores.",
      "Keep windows shut and use a damp mop instead of dry sweeping."
    ],
    unhealthy: [
      "Wear a snug N95 mask even for short trips outside.",
      `Stay indoors and avoid all outdoor effort today. ${DOCTOR_WARNING}`,
      "Keep windows closed, and run an air purifier or fan with clean filters if you have one."
    ],
    very_unhealthy: [
      "Put on a tight-fitting N95 mask before opening the door to go out.",
      `Do not go outside unless it is urgent. ${DOCTOR_WARNING}`,
      "Stay in one closed room with clean air and avoid cooking smoke."
    ],
    hazardous: [
      "Wear an N95 mask indoors too if outside smoke or dust leaks inside.",
      `Stay indoors completely and rest. ${DOCTOR_WARNING}`,
      "Keep every window closed tight and block door gaps with a rolled towel."
    ]
  },
  commuter: {
    good: [
      "No mask is needed for your ride or bus trip today.",
      "Enjoy your commute, even on an open bike or at an open stop.",
      "Air out your home before you leave or when you get back."
    ],
    moderate: [
      "Wear a simple mask if you ride behind buses, trucks, or road dust.",
      "Pick side streets with fewer vehicles when you can.",
      "Keep windows closed while parked in traffic, and air out your home at night."
    ],
    sensitive: [
      "Wear a snug N95 mask on your bike or while waiting at bus stops.",
      "Choose a closed bus or car over an open two-wheeler if possible.",
      "Change dusty outer clothes when you get home and keep front windows shut."
    ],
    unhealthy: [
      "Always wear a tight-fitting N95 mask on two-wheelers and at bus stops.",
      `Skip non-essential travel and work from home if you can. ${DOCTOR_WARNING}`,
      "Keep home windows closed, especially facing the street."
    ],
    very_unhealthy: [
      "Wear a well-sealed N95 mask for any essential commute.",
      `Avoid two-wheeler rides and limit travel to urgent trips only. ${DOCTOR_WARNING}`,
      "Keep windows shut all day and wipe dust off surfaces near doors."
    ],
    hazardous: [
      "Use a snug N95 mask and protective glasses if you must travel.",
      `Do not travel by bike or wait outdoors today. ${DOCTOR_WARNING}`,
      "Keep all windows closed and stay inside until the air improves."
    ]
  },
  exercise: {
    good: [
      "No mask is needed while running, walking, or playing sports.",
      "Great day for your full outdoor workout.",
      "Open windows after your workout to cool down your home."
    ],
    moderate: [
      "No mask is needed for light exercise, but skip heavy sprints near traffic.",
      "Work out in a park or early in the morning when roads are quiet.",
      "Open windows in the morning before traffic picks up."
    ],
    sensitive: [
      "Wear a mask for light walks, or move hard workouts indoors.",
      "Cut workout time in half and avoid running near busy roads.",
      "Keep windows closed while exercising indoors and use a fan."
    ],
    unhealthy: [
      "Do not exercise in a mask outdoors; move your workout inside instead.",
      `Skip outdoor runs and sports completely today. ${DOCTOR_WARNING}`,
      "Keep windows closed during indoor stretching or yoga."
    ],
    very_unhealthy: [
      "Wear an N95 mask for short errands, and do not exercise outside.",
      `Keep all workouts indoors and stick to light movement only. ${DOCTOR_WARNING}`,
      "Keep all windows shut so heavy outdoor dust stays out."
    ],
    hazardous: [
      "Wear an N95 mask if you step out, and avoid any hard breathing outside.",
      `Skip workouts today and rest indoors. ${DOCTOR_WARNING}`,
      "Keep every window closed and avoid stirring up indoor dust."
    ]
  },
  family: {
    good: [
      "Kids and elders do not need masks outside today.",
      "Let children play outside and take elders for a nice walk.",
      "Open windows across the house to bring in fresh air."
    ],
    moderate: [
      "Masks are not needed, though elders with sensitive lungs may want one near traffic.",
      "Outdoor play is fine; just avoid dusty construction areas.",
      "Open windows for short periods when outdoor air looks clear."
    ],
    sensitive: [
      "Have kids and elders wear a well-fitting mask on busy roads.",
      "Keep outdoor play short and choose shaded, quiet areas.",
      "Close street-facing windows and wipe floors with a wet cloth."
    ],
    unhealthy: [
      "Have family members wear a well-fitting N95 mask if they must go out.",
      `Keep kids playing indoors and ask elders to stay inside today. ${DOCTOR_WARNING}`,
      "Keep all windows and balcony doors shut all day."
    ],
    very_unhealthy: [
      "Make sure anyone stepping outside wears a snug N95 mask.",
      `Keep children and elderly parents indoors all day. ${DOCTOR_WARNING}`,
      "Keep windows shut and use exhaust fans only briefly while cooking."
    ],
    hazardous: [
      "Use snug N95 masks if anyone has to step outside for an emergency.",
      `Keep kids and elders indoors in a closed room. ${DOCTOR_WARNING}`,
      "Seal window gaps with damp cloths and keep doors shut."
    ]
  }
};

/**
 * Single entry point for all advice.
 * Calls the Netlify advice function; falls back to standard written tips on any failure.
 */
async function getAdvice(aqiData, profile) {
  const safeProfile = STANDARD_ADVICE[profile] ? profile : "general";
  const standardTips = STANDARD_ADVICE[safeProfile][aqiData.bandKey] || STANDARD_ADVICE.general.moderate;

  try {
    if (!navigator.onLine) {
      throw new Error("Offline");
    }

    const response = await fetch(ADVICE_FUNCTION_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        aqi: aqiData.aqi,
        pm25: aqiData.pm25,
        pm10: aqiData.pm10,
        profile: safeProfile
      })
    });

    if (!response.ok) {
      throw new Error(`Advice request failed with ${response.status}`);
    }

    const parsed = await response.json();
    if (!Array.isArray(parsed) || parsed.length !== 3 || !parsed.every((tip) => typeof tip === "string" && tip.trim().length > 0)) {
      throw new Error("Unexpected advice response");
    }

    return {
      tips: parsed.map((tip) => tip.trim()),
      source: "ai",
      fallbackNote: ""
    };
  } catch {
    return {
      tips: standardTips,
      source: "standard",
      fallbackNote: "Showing standard advice (AI is not available right now)."
    };
  }
}

/**
 * Render the 3 tips, source label, and any fallback note in the advice card.
 */
async function updateAdviceCard() {
  if (!currentAqiData) return;

  const requestId = ++adviceRequestId;
  adviceLoading.hidden = false;
  adviceList.innerHTML = "";
  adviceFallbackNote.hidden = true;

  const result = await getAdvice(currentAqiData, selectedProfile);

  // Ignore stale responses if the user switched profiles or searched another city
  if (requestId !== adviceRequestId) return;

  adviceLoading.hidden = true;

  if (result.source === "ai") {
    adviceSourceLabel.textContent = "AI-generated advice";
    adviceSourceLabel.classList.add("is-ai");
  } else {
    adviceSourceLabel.textContent = "Standard advice";
    adviceSourceLabel.classList.remove("is-ai");
  }

  if (result.fallbackNote) {
    adviceFallbackNote.textContent = result.fallbackNote;
    adviceFallbackNote.hidden = false;
  } else {
    adviceFallbackNote.hidden = true;
  }

  adviceList.innerHTML = "";
  result.tips.forEach((tip) => {
    const li = document.createElement("li");
    li.textContent = tip;
    adviceList.appendChild(li);
  });
}

/**
 * Main workflow: geocode a city, fetch its air quality, and update the page.
 */
async function checkCityAirQuality(cityName) {
  const trimmedCity = cityName.trim();
  if (!trimmedCity) {
    showError("Please enter a city name to check the air quality.");
    return;
  }

  setLoading(true);
  try {
    const place = await fetchCityCoordinates(trimmedCity);
    const current = await fetchAirQuality(place.latitude, place.longitude);
    renderResults(place.displayName, current);
  } catch (err) {
    if (err instanceof FriendlyError) {
      showError(err.message);
    } else {
      showError("Something went wrong while checking the air quality. Please try again.");
    }
  } finally {
    setLoading(false);
  }
}

/**
 * Wire up info icon buttons to toggle their plain-language explanations.
 */
function setupInfoButtons() {
  const buttons = document.querySelectorAll(".info-button");
  buttons.forEach((button) => {
    button.addEventListener("click", () => {
      const targetId = button.getAttribute("aria-controls");
      const target = document.getElementById(targetId);
      if (!target) return;

      const isExpanded = button.getAttribute("aria-expanded") === "true";
      button.setAttribute("aria-expanded", String(!isExpanded));
      target.hidden = isExpanded;
    });
  });
}

/**
 * Wire up profile buttons (pick one at a time; clicking again returns to general tips).
 */
function setupProfileButtons() {
  profileButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const clickedProfile = button.getAttribute("data-profile");
      const isAlreadySelected = selectedProfile === clickedProfile;

      selectedProfile = isAlreadySelected ? "general" : clickedProfile;

      profileButtons.forEach((btn) => {
        const isActive = btn.getAttribute("data-profile") === selectedProfile;
        btn.setAttribute("aria-pressed", String(isActive));
      });

      updateAdviceCard();
    });
  });
}

/**
 * Append a plain-text message bubble to the Airo chat window.
 */
function appendChatBubble(text, type) {
  const bubble = document.createElement("div");
  bubble.className = `chat-bubble chat-bubble-${type}`;
  bubble.textContent = text;
  chatMessagesEl.appendChild(bubble);
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

/**
 * Update the chat character counter and Send button state.
 */
function updateChatControls() {
  const length = chatInput.value.length;
  chatCharCount.textContent = `${length} / ${MAX_CHAT_LENGTH} characters`;
  chatSendButton.disabled = isChatWaiting;
  chatTyping.hidden = !isChatWaiting;
}

/**
 * Wire up Airo chat: 200-character limit, typing indicator, Clear chat, and plain-text rendering.
 */
function setupChat() {
  chatInput.addEventListener("input", () => {
    if (chatInput.value.length > MAX_CHAT_LENGTH) {
      chatInput.value = chatInput.value.slice(0, MAX_CHAT_LENGTH);
    }
    updateChatControls();
  });

  clearChatButton.addEventListener("click", () => {
    chatHistory = [];
    chatMessagesEl.innerHTML = "";
    chatInput.value = "";
    isChatWaiting = false;
    updateChatControls();
  });

  chatForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isChatWaiting || !currentAqiData) return;

    const messageText = chatInput.value.trim().slice(0, MAX_CHAT_LENGTH);
    if (!messageText) return;

    appendChatBubble(messageText, "user");
    chatHistory.push({ role: "user", content: messageText });
    chatInput.value = "";
    isChatWaiting = true;
    updateChatControls();

    try {
      if (!navigator.onLine) {
        throw new FriendlyError("No internet connection. Please check your connection and try again.");
      }

      const response = await fetch(CHAT_FUNCTION_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city: currentCityName,
          aqi: currentAqiData.aqi,
          pm25: currentAqiData.pm25,
          pm10: currentAqiData.pm10,
          profile: selectedProfile,
          messages: chatHistory.slice(-6)
        })
      });

      const data = await response.json().catch(() => ({}));

      if (response.status === 429) {
        throw new FriendlyError(data.error || "Too many messages right now. Please wait a minute and try again.");
      }

      if (!response.ok || typeof data.reply !== "string" || !data.reply.trim()) {
        throw new FriendlyError("Airo is not available right now. Please try again in a moment.");
      }

      const replyText = data.reply.trim();
      chatHistory.push({ role: "assistant", content: replyText });
      appendChatBubble(replyText, "assistant");
    } catch (err) {
      const friendly = err instanceof FriendlyError
        ? err.message
        : "Airo is not available right now. Please try again in a moment.";
      appendChatBubble(friendly, "error");
    } finally {
      isChatWaiting = false;
      updateChatControls();
    }
  });

  updateChatControls();
}

// Event listeners
searchForm.addEventListener("submit", (event) => {
  event.preventDefault();
  checkCityAirQuality(cityInput.value);
});

document.addEventListener("DOMContentLoaded", () => {
  setupInfoButtons();
  setupProfileButtons();
  setupChat();
  cityInput.value = DEFAULT_CITY;
  checkCityAirQuality(DEFAULT_CITY);
});
