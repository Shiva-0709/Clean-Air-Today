# Clean Air Today 🌿

**Air quality in plain language, for people who don't know what "AQI" means.**

🔗 **Live demo:** https://clean-air-today.netlify.app

Most air quality apps show numbers and abbreviations that ordinary people can't act on. Clean Air Today leads with a simple verdict ("Unhealthy: limit time outside today"), explains every technical term in everyday words, and gives practical advice based on who you are.

## Features

- **City search** with live air quality data (default city: Chennai)
- **Plain-language verdict** with colors and an emoji, based on the US AQI scale (Good to Hazardous)
- **Friendly names and tooltips** for AQI, PM2.5 and PM10, so nobody needs to know the jargon
- **Scale bar** showing where today's air sits
- **Profile-based advice** for four everyday situations: breathing problems, travelling by bike or bus, exercising outside, and kids or elderly parents at home
- **Advice card** with 3 short tips on masks, going outside and home ventilation
- **Airo**, a friendly AI assistant that answers follow-up questions using today's air data. Airo only answers air quality questions and politely refuses anything else
- **Works even when AI is unavailable:** built-in written tips are shown as a fallback

## How it works

1. The city name is converted to coordinates with the Open-Meteo Geocoding API.
2. Live US AQI, PM2.5 and PM10 come from the Open-Meteo Air Quality API (free, no key needed).
3. The advice card and Airo use the Google Gemini API (`gemini-3.5-flash-lite`) through two Netlify serverless functions, so the API key stays on the server and is never visible in the browser.
4. If the AI call fails or the quota runs out, the app falls back to the written tips.

## Tech stack

- HTML, CSS and vanilla JavaScript (no frameworks)
- Netlify (hosting and serverless functions)
- Open-Meteo APIs (air quality and geocoding)
- Google Gemini API
- Built with the help of Google Antigravity

## Project structure

```
index.html
style.css
script.js
netlify.toml
package.json
netlify/
  functions/
    advice.js   # generates the 3 tips
    chat.js     # powers Airo
```

## Run it yourself

1. Fork or clone this repository.
2. Create a Gemini API key in Google AI Studio.
3. Deploy to Netlify (Import from Git), then add an environment variable named `GEMINI_API_KEY` with your key and redeploy.
4. For local testing, create a `.env` file containing `GEMINI_API_KEY=your_key_here` (never commit it), then run `netlify dev`.

The app also works without a key: it shows the built-in written tips, and Airo shows a friendly "not available" message.

## Safety and privacy

- The API key is stored only as a Netlify environment variable. It is not in this repository.
- The functions validate all inputs, limit message length and history size, and apply a best-effort rate limit to protect the free quota.
- Airo's rules are stored on the server, so they can't be changed from the browser.
- Only a city's air numbers, the chosen profile and the chat messages are sent to the AI. No personal information is collected.
- Free-tier Gemini usage may be used by Google to improve its products.

## Limitations

- The advice is general guidance, **not medical advice**. For breathing trouble or other symptoms, see a doctor.
- The free AI quota is limited. When it runs out, standard advice is shown.
- Air data comes from model-based estimates and may differ from a local monitoring station.

## Possible future improvements

- Tamil language support
- Hourly forecast with "best time to go outside today"

## Credits

Air quality data by [Open-Meteo](https://open-meteo.com/). AI by Google Gemini.
