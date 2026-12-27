// Optional AI-based PDF assistance service.
// Extracts text from PDF buffers using built-in zlib and optionally calls
// a free Hugging Face Inference API model when HF_API_TOKEN is configured.
// Always falls back gracefully so CampusDrive core features never break.
const zlib = require('zlib');
const { env } = require('../config/env');

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was', 'were',
  'will', 'have', 'has', 'had', 'not', 'but', 'can', 'all', 'one', 'two',
  'our', 'your', 'you', 'they', 'them', 'their', 'into', 'than', 'then',
  'also', 'more', 'some', 'such', 'only', 'over', 'when', 'where', 'which',
  'while', 'about', 'after', 'before', 'between', 'under', 'above', 'been',
  'being', 'both', 'each', 'other', 'does', 'did', 'done', 'using', 'used',
  'use', 'may', 'must', 'should', 'could', 'would', 'page', 'pdf', 'obj',
  'endobj', 'stream', 'endstream', 'true', 'false', 'null', 'font', 'type',
]);

function extractPrintableText(buffer) {
  const chunks = [];
  const raw = buffer.toString('latin1');

  // Attempt to decompress FlateDecode streams (covers most standard PDFs)
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streamRegex.exec(raw)) !== null && chunks.length < 30) {
    const streamBuf = Buffer.from(match[1], 'latin1');
    let decoded = match[1];
    try {
      decoded = zlib.inflateSync(streamBuf).toString('latin1');
    } catch {
      // Not zlib-compressed, keep raw text
    }

    // Grab parenthesized PDF text literals: (Hello World) Tj
    const litRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let lit;
    while ((lit = litRegex.exec(decoded)) !== null) {
      const cleaned = lit[1]
        .replace(/\\n/g, ' ')
        .replace(/\\r/g, ' ')
        .replace(/\\t/g, ' ')
        .replace(/\\\(/g, '(')
        .replace(/\\\)/g, ')')
        .replace(/[^\x20-\x7E]/g, ' ')
        .trim();
      if (cleaned.length >= 2) chunks.push(cleaned);
    }
  }

  let text = chunks.join(' ').replace(/\s+/g, ' ').trim();
  if (text.length < 40) {
    // Fallback: extract long readable ASCII runs
    const runs = raw.match(/[A-Za-z][A-Za-z0-9 ,.;:!?'-]{20,}/g) || [];
    text = runs
      .filter((r) => !/^(xref|trailer|startxref|FontDescriptor|MediaBox)/i.test(r))
      .slice(0, 20)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return text.slice(0, 4000);
}

function extractKeywordsAndTags(text, fileName) {
  const source = `${fileName.replace(/[_\-.]/g, ' ')} ${text}`.toLowerCase();
  const words = source.match(/[a-z]{4,}/g) || [];
  const freq = new Map();
  for (const w of words) {
    if (STOP_WORDS.has(w)) continue;
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  const sorted = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([w]) => w);

  const keywords = sorted.slice(0, 8);
  const tagRules = [
    { tag: 'Academic', match: /(syllabus|exam|lecture|semester|course|assignment|college|abes|university|notes)/i },
    { tag: 'Technical', match: /(api|server|cloud|database|docker|react|node|express|code|architecture|software|system)/i },
    { tag: 'Report', match: /(report|analysis|summary|result|testing|evaluation|benchmark|performance)/i },
    { tag: 'Finance', match: /(budget|invoice|expense|cost|payment|billing|receipt|fund)/i },
    { tag: 'Event', match: /(hackathon|event|club|workshop|seminar|schedule|registration|team)/i },
    { tag: 'Policy', match: /(policy|guideline|rule|requirement|compliance|security|privacy|terms)/i },
  ];

  const tags = tagRules
    .filter((r) => r.match.test(source))
    .map((r) => r.tag)
    .slice(0, 4);

  if (tags.length === 0) tags.push('Document', 'PDF');
  return { keywords, tags };
}

function buildExtractiveSummary(text) {
  if (!text || text.length < 30) {
    return null;
  }
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 280);
  if (sentences.length > 0) {
    return sentences.slice(0, 3).join(' ');
  }
  return `${text.slice(0, 260).trim()}${text.length > 260 ? '...' : ''}`;
}

async function analyzePdfBuffer(buffer, fileName) {
  const extractedText = extractPrintableText(buffer);
  const { keywords, tags } = extractKeywordsAndTags(extractedText, fileName);

  // If HF_API_TOKEN is configured, try the free Hugging Face Inference API
  if (env.hfApiToken && extractedText.length >= 60) {
    try {
      const response = await fetch(
        `https://api-inference.huggingface.co/models/${env.hfModel}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.hfApiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            inputs: extractedText.slice(0, 2000),
            parameters: { max_length: 120, min_length: 25, do_sample: false },
          }),
          signal: AbortSignal.timeout(10000),
        }
      );

      if (response.ok) {
        const result = await response.json();
        const hfSummary = Array.isArray(result)
          ? result[0]?.summary_text
          : result?.summary_text;
        if (hfSummary) {
          return {
            provider: 'huggingface',
            model: env.hfModel,
            summary: hfSummary.trim(),
            tags,
            keywords,
            extractedCharacters: extractedText.length,
          };
        }
      }
    } catch (err) {
      console.warn('[AI] Hugging Face call failed, using local fallback:', err.message);
    }
  }

  // Graceful local fallback (works offline with zero API keys!)
  const summary =
    buildExtractiveSummary(extractedText) ||
    `PDF document "${fileName}" indexed locally. Configure HF_API_TOKEN on the backend to enable cloud LLM summarization.`;

  return {
    provider: env.hfApiToken ? 'local-fallback' : 'local-extractive',
    model: env.hfApiToken ? env.hfModel : 'built-in-pdf-analyzer',
    summary,
    tags,
    keywords,
    extractedCharacters: extractedText.length,
  };
}

module.exports = { analyzePdfBuffer, extractPrintableText, extractKeywordsAndTags };
