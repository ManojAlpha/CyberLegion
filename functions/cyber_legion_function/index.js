'use strict';

require('dotenv').config();
const axios = require('axios');
const catalyst = require('zcatalyst-sdk-node');

/**
 * This function is a "raw" Advanced I/O function (module.exports = (req, res) => {...}),
 * NOT an Express app. That means req is a plain Node http.IncomingMessage — it does
 * NOT have a `.body` property unless you read the request stream yourself.
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') {
      return resolve(req.body);
    }

    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error(`Invalid JSON in request body: ${err.message}`));
      }
    });
    req.on('error', reject);
  });
}

/* ------------------------------------------------------------
   DATA STORE HELPERS
   ------------------------------------------------------------
   ZCQL caps `SELECT *` at 300 rows per call (Catalyst platform
   limit), so a table with more rows (Crime has 500) needs to be
   paged with LIMIT <offset>,<count> until a short page comes back.
   Each row comes back as { <TableName>: { col: val, ... } } and
   needs to be unwrapped.
------------------------------------------------------------ */
async function fetchAllRows(zcql, tableName, maxRows = 1000) {
  const pageSize = 300;
  let offset = 1; // ZCQL LIMIT offset is 1-based
  let rows = [];

  while (rows.length < maxRows) {
    const query = `SELECT * FROM ${tableName} LIMIT ${offset},${pageSize}`;
    const page = await zcql.executeZCQLQuery(query);
    const mapped = page.map((r) => r[tableName]);
    rows = rows.concat(mapped);
    if (mapped.length < pageSize) break; // last page was short -> done
    offset += pageSize;
  }

  return rows;
}

function buildCrimeSummary(crimes) {
  const byType = {};
  const byDistrict = {};
  const byStatus = {};

  crimes.forEach((c) => {
    if (c.CrimeType) byType[c.CrimeType] = (byType[c.CrimeType] || 0) + 1;
    if (c.District) byDistrict[c.District] = (byDistrict[c.District] || 0) + 1;
    if (c.Status) byStatus[c.Status] = (byStatus[c.Status] || 0) + 1;
  });

  return { total: crimes.length, byType, byDistrict, byStatus };
}

// Finds records relevant to a chat message so the model can answer with
// real numbers instead of disclaiming it has no live data access.
function findRelevantCrimes(crimes, message) {
  const crimeNumberMatch = message.match(/CR-\d{4}-\d{6}/i);
  if (crimeNumberMatch) {
    const hit = crimes.find(
      (c) => c.CrimeNumber && c.CrimeNumber.toLowerCase() === crimeNumberMatch[0].toLowerCase()
    );
    return hit ? [hit] : [];
  }

  const q = message.toLowerCase();
  return crimes
    .filter(
      (c) =>
        (c.District && q.includes(c.District.toLowerCase())) ||
        (c.CrimeType && q.includes(c.CrimeType.toLowerCase())) ||
        (c.PoliceStation && q.includes(c.PoliceStation.toLowerCase()))
    )
    .slice(0, 5);
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    return res.end();
  }

  let action = 'chat';

  try {
    const body = await readJsonBody(req);
    console.log('BODY:', JSON.stringify(body));

    action = typeof body.action === 'string' && body.action ? body.action : 'chat';
    const catalystApp = catalyst.initialize(req);
    const zcql = catalystApp.zcql();

    /* --------------------------------------------------------
       ACTION: getCrimes
       Used by the frontend to populate Dashboard, Crime Map,
       Reports, Analytics, and Search FIR from the real Crime
       table instead of hardcoded demo arrays.
    -------------------------------------------------------- */
    if (action === 'getCrimes') {
      const crimes = await fetchAllRows(zcql, 'Crime');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: true, crimes }));
    }

    /* --------------------------------------------------------
       ACTION: getLookups
       The Crime table only stores PoliceStationId / DistrictId,
       not names, so the frontend needs these two small reference
       tables to resolve IDs to human-readable names for the
       Crime Map and Reports views.
    -------------------------------------------------------- */
    if (action === 'getLookups') {
      const [policeStations, districts] = await Promise.all([
        fetchAllRows(zcql, 'PoliceStation'),
        fetchAllRows(zcql, 'District')
      ]);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ success: true, policeStations, districts }));
    }

    /* --------------------------------------------------------
       ACTION: chat (default) — AI Assistant
    -------------------------------------------------------- */
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const lang = typeof body.lang === 'string' ? body.lang : 'en';

    if (!message) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        success: false,
        error: "Missing or empty 'message' field in request body."
      }));
    }

    if (!process.env.GROQ_API_KEY) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        success: false,
        error: 'GROQ_API_KEY is not set. Add it under Catalyst Console → Functions → cyber_legion_function → Environment Variables (a bundled .env file is not reliably picked up in production).'
      }));
    }

    console.log('PROMPT:', message, '| lang hint:', lang);

    // Pull real Data Store context so the model is grounded in actual
    // Crime table data instead of guessing or disclaiming.
    let dataContext = 'No live crime data could be retrieved for this query.';
    try {
      const crimes = await fetchAllRows(zcql, 'Crime');
      const relevant = findRelevantCrimes(crimes, message);
      const summary = buildCrimeSummary(crimes);
      dataContext = JSON.stringify({
        totalCrimesOnRecord: summary.total,
        countsByCrimeType: summary.byType,
        countsByDistrict: summary.byDistrict,
        countsByStatus: summary.byStatus,
        matchingRecords: relevant
      });
    } catch (dsErr) {
      console.error('Data Store fetch failed:', dsErr.message || dsErr);
      dataContext = `Data Store query failed: ${dsErr.message || dsErr}`;
    }

    const groq = await axios.post(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        model: 'llama-3.3-70b-versatile',
        temperature: 0.4,
        messages: [
          {
            role: 'system',
            content: `You are CyberLegion AI, an advanced cybersecurity assistant for police officers, students, ethical hackers, and investigators.

Rules:
- Answer the user's exact question directly. Never claim the user "didn't ask a question" if a message is present below — always address it.
- Do not give unnecessary greetings.
- Detect the language/script the user actually writes in and reply in that same language:
  - Plain English -> reply in English.
  - Kannada script -> reply in Kannada script.
  - Kanglish (Kannada spoken language typed in Roman/English letters) -> reply in Kanglish, not English and not Kannada script.
- The UI's selected language hint for this message is "${lang}" (en = English, kn = Kannada/Kanglish) — treat it only as a hint; always match the actual script/language of the user's message above it.
- Give simple, practical explanations with examples.
- Stay accurate and concise.
- You DO have access to live data from the Catalyst Data Store's Crime table, provided below as JSON. When a question can be answered from it (counts, a specific crime number, district breakdowns, status), answer directly from this data and cite the numbers. Only say you lack real-time access if the data below genuinely has nothing relevant.

Live Catalyst Data Store context (JSON, real data from the Crime table):
${dataContext}`
          },
          {
            role: 'user',
            content: message
          }
        ]
      },
      {
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          'Content-Type': 'application/json'
        },
        timeout: 25000
      }
    );

    const reply = groq.data?.choices?.[0]?.message?.content;

    if (!reply) {
      throw new Error('Groq returned no completion content.');
    }

    console.log('GROQ REPLY:', reply);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      success: true,
      reply
    }));

  } catch (err) {
    const groqError = err.response?.data;
    console.error(`ERROR [action=${action}]:`, groqError || err.message || err);

    res.writeHead(err.response?.status && err.response.status < 500 ? 400 : 500, {
      'Content-Type': 'application/json'
    });

    res.end(JSON.stringify({
      success: false,
      error: groqError?.error?.message || err.message || 'Internal server error'
    }));
  }
};