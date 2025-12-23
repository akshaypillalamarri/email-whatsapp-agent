require('dotenv').config();
const express = require('express');
const axios = require('axios');
const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());

// Serve static frontend from /public
app.use(express.static('public'));

const TOKEN_PATH = path.join(process.cwd(), 'token.json');
const CREDENTIALS_PATH = path.join(process.cwd(), 'credentials.json');

// Track latest message seen (so we only notify after script start)
let latestSeenMessageId = null;

// Store recent notifications for frontend
const recentNotifications = [];

// Simple in-memory settings
let telegramEnabled = true;

// ---------- GMAIL AUTH ----------
function getAuthClient() {
  const token = JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8'));
  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf8'));
  const { client_id, client_secret } = credentials.installed;

  const oAuth2Client = new google.auth.OAuth2(client_id, client_secret);
  oAuth2Client.setCredentials(token);
  return oAuth2Client;
}

// ---------- INIT LAST SEEN ----------
async function initLastSeen() {
  const auth = getAuthClient();
  const gmail = google.gmail({ version: 'v1', auth });

  const res = await gmail.users.messages.list({
    userId: 'me',
    labelIds: ['INBOX'],
    q: '',
    maxResults: 1,
  });

  const messages = res.data.messages || [];
  if (messages.length) {
    latestSeenMessageId = messages[0].id;
    console.log('Initialized latestSeenMessageId to', latestSeenMessageId);
  } else {
    console.log('No messages in inbox at init');
  }
}

// ---------- GROQ SUMMARY ----------
async function summarizeEmail(subject, from, snippet) {
  const prompt = `
You are an assistant that summarizes emails.
Summarize this email in 1-2 lines and classify it as IMPORTANT, NORMAL, or SPAM.

From: ${from}
Subject: ${subject}
Snippet: ${snippet}
`;

  const url = 'https://api.groq.com/openai/v1/chat/completions';

  const resp = await axios.post(
    url,
    {
      model: 'llama-3.1-8b-instant',
      messages: [
        { role: 'user', content: prompt }
      ]
    },
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
    }
  );

  return resp.data.choices?.[0]?.message?.content || '';
}

// ---------- TELEGRAM SENDER ----------
async function sendTelegramMessage(text) {
  const url = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`;

  await axios.post(url, {
    chat_id: process.env.TELEGRAM_CHAT_ID,
    text,
  });
}

// ---------- GMAIL POLLING ----------
async function checkNewEmails() {
  const auth = getAuthClient();
  const gmail = google.gmail({ version: 'v1', auth });

  const res = await gmail.users.messages.list({
    userId: 'me',
    labelIds: ['INBOX'],
    q: 'is:unread',
    maxResults: 10,
  });

  const messages = res.data.messages || [];
  if (!messages.length) {
    console.log('No new unread emails');
    return;
  }

  console.log(`Found ${messages.length} unread email(s)`);

  // Process from oldest to newest
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];

    // Skip emails that existed before script started
    if (latestSeenMessageId && msg.id <= latestSeenMessageId) {
      continue;
    }

    const full = await gmail.users.messages.get({
      userId: 'me',
      id: msg.id,
      format: 'full',
    });

    const headers = full.data.payload.headers;
    const subject = headers.find(h => h.name === 'Subject')?.value || '(no subject)';
    const from = headers.find(h => h.name === 'From')?.value || '(unknown sender)';
    const snippet = full.data.snippet || '';

    console.log('New unread email AFTER script start:');
    console.log('From:', from);
    console.log('Subject:', subject);
    console.log('Snippet:', snippet);

    let summary = '';
    try {
      summary = await summarizeEmail(subject, from, snippet);
      console.log('AI summary:\n', summary);
    } catch (err) {
      console.error('AI summary error:', err.response?.data || err.message);
      summary = '(AI summary failed)';
    }

    // ---- store for frontend ----
    recentNotifications.push({
      time: new Date().toISOString(),
      from,
      subject,
      summary,
    });
    if (recentNotifications.length > 20) recentNotifications.shift();
    // ----------------------------

    const text =
      `📧 New email:\n` +
      `From: ${from}\n` +
      `Subject: ${subject}\n\n` +
      `Summary:\n${summary}`;

    if (telegramEnabled) {
      try {
        await sendTelegramMessage(text);
        console.log('Sent Telegram notification');
      } catch (err) {
        console.error('Telegram send error:', err.response?.data || err.message);
      }
    } else {
      console.log('Telegram notifications disabled, not sending.');
    }

    await gmail.users.messages.modify({
      userId: 'me',
      id: msg.id,
      resource: {
        removeLabelIds: ['UNREAD'],
      },
    });

    // Update latestSeenMessageId to newest processed
    latestSeenMessageId = msg.id;
  }
}

// ---------- ROUTES ----------
app.get('/', (req, res) => res.send('Email + AI + Telegram agent running'));

// API for frontend
app.get('/recent-notifications', (req, res) => {
  res.json(recentNotifications);
});

// Settings API: get current flags
app.get('/settings', (req, res) => {
  res.json({ telegramEnabled });
});

// Settings API: update flags
app.post('/settings', (req, res) => {
  if (typeof req.body.telegramEnabled === 'boolean') {
    telegramEnabled = req.body.telegramEnabled;
  }
  res.json({ telegramEnabled });
});

app.get('/test-telegram', async (req, res) => {
  try {
    await sendTelegramMessage('Test message from my email AI agent.');
    res.send('Telegram test sent');
  } catch (err) {
    console.error('Telegram test error:', err.response?.data || err.message);
    res.status(500).send(err.response?.data || err.message);
  }
});

// ---------- START ----------
app.listen(3000, async () => {
  console.log('Server started on 3000');
  await initLastSeen();
  setInterval(() => {
    checkNewEmails().catch(err => console.error('Error in checkNewEmails:', err.message));
  }, 15000);
});
