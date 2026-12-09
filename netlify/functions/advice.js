// Netlify serverless function: /.netlify/functions/advice
// Generates 3 short, plain-language air quality tips using Gemini.

const GEMINI_MODEL = "gemini-3.5-flash-lite";
const ALLOWED_PROFILES = new Set(["general", "breathing", "commuter", "exercise", "family"]);

const PROFILE_LABELS = {
  general: "General public",
  breathing: "I have breathing problems",
  commuter: "I travel by bike or bus",
  exercise: "I exercise outside",
  family: "I have kids or elderly parents at home"
};

// Best-effort in-memory rate limit: max 10 requests per minute per IP
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 10;
const ipRequests = new Map();

function getClientIp(headers) {
  const forwarded = headers["x-forwarded-for"] || headers["x-nf-client-connection-ip"] || "";
  return forwarded.split(",")[0].trim() || "unknown";
}

function isRateLimited(ip) {
  const now = Date.now();
  const entry = ipRequests.get(ip);

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    ipRequests.set(ip, { count: 1, windowStart: now });
    return false;
  }

  if (entry.count >= RATE_LIMIT_MAX) {
    return true;
  }

  entry.count += 1;
  return false;
}

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  };
}

function isValidNumber(value, min, max) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function getAqiLabel(aqi) {
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Moderate";
  if (aqi <= 150) return "Unhealthy for sensitive people";
  if (aqi <= 200) return "Unhealthy";
  if (aqi <= 300) return "Very unhealthy";
  return "Hazardous";
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return jsonResponse(405, { error: "Method not allowed." });
  }

  const clientIp = getClientIp(event.headers || {});
  if (isRateLimited(clientIp)) {
    return jsonResponse(429, { error: "Too many requests right now. Please wait a minute and try again." });
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return jsonResponse(503, { error: "AI advice is not configured." });
  }

  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch {
    return jsonResponse(400, { error: "Invalid JSON request." });
  }

  const { aqi, pm25, pm10, profile } = payload;

  if (
    !isValidNumber(aqi, 0, 1000) ||
    !isValidNumber(pm25, 0, 2000) ||
    !isValidNumber(pm10, 0, 2000) ||
    typeof profile !== "string" ||
    !ALLOWED_PROFILES.has(profile)
  ) {
    return jsonResponse(400, { error: "Invalid air quality data or profile." });
  }

  const roundedAqi = Math.round(aqi);
  const aqiLabel = getAqiLabel(roundedAqi);
  const profileText = PROFILE_LABELS[profile];
  const doctorInstruction = roundedAqi >= 151
    ? 'Include the exact sentence "If you feel unwell or have trouble breathing, see a doctor." in one of the tips.'
    : "";

  const prompt = [
    `Current air quality: United States Air Quality Index (US AQI) ${roundedAqi} (${aqiLabel}), PM2.5 ${Math.round(pm25)} micrograms per cubic meter, PM10 ${Math.round(pm10)} micrograms per cubic meter.`,
    `Person profile: ${profileText}.`,
    "Write exactly 3 short tips for ordinary citizens with no technical knowledge:",
    "1) Mask use",
    "2) Going outside",
    "3) Home ventilation",
    "Rules: Use simple words, short sentences, specific actions, no medical jargon, no diagnoses.",
    doctorInstruction,
    'Return ONLY a JSON array of 3 strings, like ["tip 1", "tip 2", "tip 3"].'
  ].filter(Boolean).join("\n");

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.4,
          maxOutputTokens: 220
        }
      })
    });

    if (!response.ok) {
      return jsonResponse(502, { error: "AI advice is temporarily unavailable." });
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof rawText !== "string" || !rawText.trim()) {
      return jsonResponse(502, { error: "AI advice is temporarily unavailable." });
    }

    const cleaned = rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    const parsed = JSON.parse(cleaned);

    if (
      !Array.isArray(parsed) ||
      parsed.length !== 3 ||
      !parsed.every((tip) => typeof tip === "string" && tip.trim().length > 0)
    ) {
      return jsonResponse(502, { error: "AI advice is temporarily unavailable." });
    }

    return jsonResponse(200, parsed.map((tip) => tip.trim()));
  } catch {
    return jsonResponse(502, { error: "AI advice is temporarily unavailable." });
  }
};
