export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    const form = await req.formData();
    const file = form.get('pdf');
    const priceStr = form.get('price') || '';
    const focus = JSON.parse(form.get('focus') || '[]');

    if (!file) return Response.json({ error: 'Missing PDF' }, { status: 400 });

    const buffer = Buffer.from(await file.arrayBuffer());

    const rawText = await extractTextWithPdf2json(buffer);

    const rawChunks = rawText.split(/\n{2,}/g).filter(Boolean);
    const chunks = [];
    let current = '';
    for (const part of rawChunks) {
      if ((current + '\n\n' + part).length > 2800) {
        if (current) chunks.push(current);
        current = part;
      } else {
        current = current ? current + '\n\n' + part : part;
      }
    }
    if (current) chunks.push(current);

    const scalars = pickFromText(rawText);

    const maps = [];
    for (const [i, chunk] of chunks.entries()) {
      const prompt = buildMapPrompt(chunk, i + 1);
      const out = await ollamaGenerate(prompt);
      maps.push(safeJSON(out) ?? { summary: out });
    }
    const reducePrompt = buildReducePrompt(maps, focus);
    const roughStr = await ollamaGenerate(reducePrompt);
    const roughJSON = safeJSON(roughStr) ?? { executive_summary: roughStr };

    const price = priceStr ? Number(priceStr) : null;
    const { equityOwners, netIncomeParent, epsBasic, shares } = scalars;
    let pbv = null, peTTM = null, peANZ = null;
    if (price && shares && equityOwners) {
      const bvps = (equityOwners * 1_000_000) / shares;
      pbv = Number((price / bvps).toFixed(2));
    }
    if (price && epsBasic) peTTM = Number((price / epsBasic).toFixed(2));
    peANZ = null;

    let polished = { skipped: true, reason: 'IBM env not set' };
    if (process.env.IBM_API_KEY && process.env.IBM_REGION && process.env.IBM_WX_PROJECT_ID) {
      try {
        polished = await granitePolish({
          rough: roughJSON,
          focusPoints: focus,
          locals: {
            price_per_share_idr: price ?? null,
            equity_owners_mio_idr: equityOwners ?? null,
            net_income_parent_mio_idr: netIncomeParent ?? null,
            eps_basic_idr: epsBasic ?? null,
            shares_outstanding_est: shares ?? null,
            PBV: pbv, PE_TTM: peTTM, PE_ANZ: peANZ
          }
        });
      } catch (e) {
        polished = { error: String(e?.message || e) };
      }
    }

    return Response.json({
      rough: roughJSON,
      polished,
      metrics: {
        unit_note: 'values from PDF are in million IDR unless noted',
        equity_owners_mio_idr: equityOwners ?? null,
        net_income_parent_mio_idr: netIncomeParent ?? null,
        eps_basic_idr: epsBasic ?? null,
        shares_outstanding_est: shares ?? null,
        price_per_share_idr: price ?? null,
        PBV: pbv, PE_TTM: peTTM, PE_ANZ: peANZ,
      }
    });
  } catch (e) {
    console.error(e);
    return Response.json({ error: String(e?.message || e) }, { status: 500 });
  }
}

async function extractTextWithPdf2json(buffer) {
  const { createRequire } = await import('module');
  const require = createRequire(import.meta.url);
  const PDFParser = require('pdf2json');

  const parser = new PDFParser();
  return await new Promise((resolve, reject) => {
    parser.on('pdfParser_dataError', err => reject(err?.parserError || err));
    parser.on('pdfParser_dataReady', pdfData => {
      const pages = pdfData?.Pages || [];
      const chunks = [];
      for (const page of pages) {
        const texts = page?.Texts || [];
        const parts = [];
        for (const t of texts) {
          for (const run of (t.R || [])) {
            const raw = run.T || '';
            parts.push(decodeURIComponent(raw.replace(/\+/g, '%20')));
          }
        }
        chunks.push(parts.join(' ').trim());
      }
      resolve(chunks.join('\n\n'));
    });
    parser.parseBuffer(buffer);
  });
}

function buildMapPrompt(chunk, idx) {
  return `System: You are a precise financial analyst. Cite figures verbatim.
User:
Summarize this financial-report chunk (#{${idx}}).
Return STRICT JSON:
{ "summary": "...",
  "key_metrics": [{"name":"Revenue","value":"...","unit":"..."}, {"name":"Gross Margin","value":"..."}],
  "guidance": [],
  "risks": [],
  "citations": [{"source":"page?","note":"if known"}]
}
Chunk:
${chunk}`;
}

function buildReducePrompt(maps, focusPoints) {
  const fixed = [
    "PBV (Price-to-Book Value)",
    "P/E TTM (Trailing 12M)",
    "P/E ANZ (Annualized)"
  ];
  return `System: Merge section summaries into a concise executive report. Do not invent numbers.
User:
Given these JSON section summaries:
${JSON.stringify(maps).slice(0, 400000)}
Return STRICT JSON:
{
 "executive_summary": "...",
 "by_focus": ${JSON.stringify(fixed.map(p => ({ point: p, summary: "", figures: [], citations: [] })))},
 "risks": [],
 "guidance": [],
 "notes": []
}`;
}

async function ollamaGenerate(prompt) {
  const base = process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434';
  const res = await fetch(`${base}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'llama3.1:8b', prompt, stream: false, options: { temperature: 0.2 } })
  });
  if (!res.ok) throw new Error(`Ollama error: ${await res.text()}`);
  const data = await res.json();
  return data.response;
}

function safeJSON(s) { try { return JSON.parse(s); } catch { return null; } }

/* ---------- IBM Granite AI ---------- */
async function granitePolish({ rough, focusPoints, locals }) {
  const token = await ibmIamToken();
  const region = process.env.IBM_REGION;
  const projectId = process.env.IBM_WX_PROJECT_ID;
  const modelId = 'ibm/granite-3-8b-instruct';
  const url = `https://${region}.ml.cloud.ibm.com/ml/v1/text/generation?version=2025-02-11`;

  const input = `
Role: Senior Equity Research Analyst.
Task: Turn ROUGH_JSON into a concise investment memo in clear PARAGRAPHS (plain text).
Do NOT output JSON or code fences. Do NOT fabricate numbers.

Structure & rules:
- Title line: "Valuation Snapshot"
- Executive view: 2–4 sentences from an investor perspective.
- Valuation line: "PBV: <value>x (<assessment>) | P/E TTM: <value>x (<assessment>) | P/E ANZ: <value or N/A>"
  • Format multiples to 2 decimals and add "x".
  • Assessments: PBV < 1.0 → Undervalued; > 2.0 → Overvalued; otherwise Neutral.
    P/E TTM < 10 → Undervalued; > 25 → Overvalued; otherwise Neutral.
- Key drivers: up to 3 • bullet points.
- Risks: up to 3 • bullet points.
- Guidance / Outlook: 1–2 bullet points or 1 short paragraph.
- Data gaps (if any): one sentence noting what’s missing.
- Keep any cited figures from ROUGH_JSON as-is. Use LOCALS only if consistent.
- If a metric is unavailable, write "N/A".

LOCALS (precomputed): ${JSON.stringify(locals)}
FOCUS_ORDER: ${JSON.stringify(focusPoints)}
ROUGH_JSON:
${JSON.stringify(rough)}
  `.trim();

  const body = {
    model_id: modelId,
    project_id: projectId,
    input,
    parameters: { max_new_tokens: 900, temperature: 0.1 }
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`Granite error: ${await res.text()}`);

  const data = await res.json();
  const raw = data?.results?.[0]?.generated_text ?? data?.generated_text ?? '';
  return stripCodeFences(raw).trim();
}


function stripCodeFences(s = '') {
  return String(s).replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
}

async function ibmIamToken() {
  const params = new URLSearchParams();
  params.append('grant_type', 'urn:ibm:params:oauth:grant-type:apikey');
  params.append('apikey', process.env.IBM_API_KEY);
  const res = await fetch('https://iam.cloud.ibm.com/identity/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: params
  });
  if (!res.ok) throw new Error(`IBM IAM token error: ${await res.text()}`);
  const data = await res.json();
  return data.access_token;
}

function toNumberIDR(s) {
  const cleaned = (s || '').toString().replace(/[^\d.-]/g, '');
  return cleaned ? Number(cleaned) : null;
}
function pickFromText(raw) {
  const t = raw.replace(/\s+/g, ' ');
  const equityOwners = toNumberIDR((t.match(/Jumlah\s+ekuitas[^]*?pemilik[^]*?\b([\d.,]+)\b/i) || [])[1]);
  const netIncomeParent = toNumberIDR((t.match(/Laba\s*\(rugi\)\s+yang\s+dapat\s+diatribusikan\s+ke\s+entitas\s+induk[^]*?\b([\d.,]+)\b/i) || [])[1]);
  const epsBasic = toNumberIDR((t.match(/Laba\s+per\s+saham\s+dasar[^]*?\b(\d+)\b/i) || [])[1]);
  let shares = null;
  if (netIncomeParent && epsBasic) shares = Math.round((netIncomeParent * 1_000_000) / epsBasic);
  return { equityOwners, netIncomeParent, epsBasic, shares };
}
