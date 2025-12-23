AI Email‑to‑Telegram Notifier
An automation mini‑project that watches your Gmail inbox, summarizes new emails with an AI model (Groq LLaMA‑3), and sends you real‑time Telegram notifications with short summaries.

Features
Polls Gmail for new unread emails (after script start only)

Uses Groq LLaMA‑3.1‑8B‑Instant to:

Summarize the email in 1–2 lines

Classify as IMPORTANT / NORMAL / SPAM (in the text)

Sends notifications to your Telegram chat via a bot

Marks processed emails as read so they’re not repeated

Tech Stack
Node.js (Express)

Gmail API (OAuth2)

Groq API (OpenAI‑compatible endpoint)

Telegram Bot API

Setup
1. Clone & install
bash
git clone <your-repo-url>
cd email-telegram-agent
npm install
2. Gmail API credentials
Go to Google Cloud Console → create a project.

Enable Gmail API.

Create OAuth client ID (Desktop app).

Download credentials.json into the project root.

Run a one‑time quickstart script (not included here) to generate token.json for your account and place it in the project root.

You should end up with:

credentials.json

token.json

in the same folder as index.js.

3. Groq API key
Go to https://console.groq.com → create an API key.

Copy the key.

4. Telegram bot + chat ID
In Telegram, talk to BotFather (@BotFather):

/newbot → follow prompts → get BOT_TOKEN.

Start a chat with your new bot & send any message.

Open in browser:

https://api.telegram.org/bot<BOT_TOKEN>/getUpdates

In the JSON, find "chat": { "id": ... } → that’s your CHAT_ID.

5. Environment variables
Create a .env file in the project root:

text
GROQ_API_KEY=your_groq_api_key
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
TELEGRAM_CHAT_ID=your_telegram_chat_id
Running the project
bash
node index.js
On startup:

The app records the latest existing email ID.

It won’t notify for old unread emails that were already in your inbox.

Then:

Every 15 seconds it:

Fetches unread emails in INBOX

Filters to only those newer than the last seen message

Summarizes with Groq

Sends a Telegram message

Marks those emails as read

You can also test Telegram manually:

text
GET http://localhost:3000/test-telegram
This sends a simple test message to your chat.

How it works (high level)
Gmail Auth
Uses credentials.json + token.json with Google’s OAuth2 to call Gmail API as me.

Initial snapshot
On start, initLastSeen() fetches the newest message ID and stores it in memory.

Polling
checkNewEmails() runs on an interval:

Lists INBOX with is:unread

Skips any message with ID ≤ the last seen ID

Processes only new arrivals

AI summarization
For each new email, it sends a structured prompt to Groq’s OpenAI‑compatible endpoint:

Model: llama-3.1-8b-instant

Output: short summary + importance classification

Telegram notification
The bot sends a text message to your chat with:

From

Subject

AI summary

Mark as read
After processing, the script removes the UNREAD label so the email isn’t reprocessed.

Possible improvements
Only notify when AI marks email as IMPORTANT

Add simple rules (e.g., ignore newsletters, filter by sender)

Log processed email IDs to a file/DB instead of memory

Containerize with Docker for easier deployment