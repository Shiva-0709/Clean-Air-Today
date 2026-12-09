# Clean Air Today

**Clean Air Today** is a simple, mobile-friendly air quality web app built with plain HTML, CSS, JavaScript, and Netlify serverless functions. It shows today's air quality verdict, dust particle readings, plain-language explanations, tailored daily tips, and **Airo**, a friendly air quality chat helper.

**Visitors do not need any API key.** All AI features run through Netlify Functions using a server-side `GEMINI_API_KEY` environment variable, and the app automatically falls back to built-in standard advice if the AI service is unavailable.

## Setting `GEMINI_API_KEY` on Netlify

1. Deploy this project to Netlify.
2. In the Netlify dashboard, open your site and go to **Site configuration** > **Environment variables**.
3. Click **Add a variable**, set the key name to `GEMINI_API_KEY`, and paste your Gemini API key as the value.
4. Trigger a new deploy so the serverless functions pick up the variable.

## Testing Locally

1. Install the Netlify CLI if you do not already have it:
   ```bash
   npm install -g netlify-cli
   ```
2. Create a `.env` file in the project root (this file is excluded by `.gitignore` and should never be committed):
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
3. Start the local Netlify dev server from the project folder:
   ```bash
   netlify dev
   ```
4. Open the local URL shown in your terminal.

## Privacy & Gemini Free Tier Note

If you use the free Gemini API tier, please note that Google may use prompts and responses sent to the API to improve Google's products. Do not enter personal, medical, or sensitive information into the chat.
