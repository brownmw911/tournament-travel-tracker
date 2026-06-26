const http = require("http");
const fs = require("fs/promises");
const path = require("path");

const ROOT = __dirname;
const DEFAULT_DATA_DIR = path.join(ROOT, "data");
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : DEFAULT_DATA_DIR;
const STATE_FILE = path.join(DATA_DIR, "travel-data.json");
const RECEIPT_DIR = path.join(DATA_DIR, "receipt-files");
const RECEIPT_INDEX = path.join(DATA_DIR, "receipts.json");
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || "0.0.0.0";
const MAX_BODY_BYTES = 50 * 1024 * 1024;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

async function main() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(RECEIPT_DIR, { recursive: true });
  await ensureJson(RECEIPT_INDEX, {});

  const server = http.createServer((request, response) => {
    handleRequest(request, response).catch((error) => {
      console.error(error);
      sendJson(response, 500, { error: "Server error" });
    });
  });

  server.listen(PORT, HOST, () => {
    console.log(`Tournament Travel Tracker listening at http://${HOST}:${PORT}`);
  });
}

async function handleRequest(request, response) {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (url.pathname === "/api/state" && request.method === "GET") {
    return sendJson(response, 200, await readState());
  }

  if (url.pathname === "/api/state" && request.method === "PUT") {
    const payload = await readJsonBody(request);
    const nextState = {
      tournaments: Array.isArray(payload.tournaments) ? payload.tournaments : [],
      reservations: Array.isArray(payload.reservations) ? payload.reservations : [],
    };
    await writeJson(STATE_FILE, nextState);
    return sendJson(response, 200, nextState);
  }

  if (url.pathname === "/api/receipts" && request.method === "GET") {
    const index = await readReceiptIndex();
    if (url.searchParams.get("includeData") === "1") {
      const receipts = await Promise.all(Object.values(index).map(readReceiptData));
      return sendJson(response, 200, receipts.filter(Boolean));
    }
    return sendJson(response, 200, Object.values(index));
  }

  if (url.pathname === "/api/receipts" && request.method === "DELETE") {
    const index = await readReceiptIndex();
    await Promise.all(Object.values(index).map((receipt) => fs.rm(path.join(RECEIPT_DIR, receipt.storedName), { force: true })));
    await writeJson(RECEIPT_INDEX, {});
    return sendJson(response, 200, { ok: true });
  }

  const receiptMatch = url.pathname.match(/^\/api\/receipts\/([^/]+)$/);
  if (receiptMatch && request.method === "GET") {
    const reservationId = decodeURIComponent(receiptMatch[1]);
    const index = await readReceiptIndex();
    const receipt = index[reservationId] ? await readReceiptData(index[reservationId]) : null;
    return receipt ? sendJson(response, 200, receipt) : sendJson(response, 404, { error: "Receipt not found" });
  }

  if (receiptMatch && request.method === "PUT") {
    const reservationId = decodeURIComponent(receiptMatch[1]);
    const payload = await readJsonBody(request);
    if (!payload.dataUrl || !payload.fileName) {
      return sendJson(response, 400, { error: "Receipt fileName and dataUrl are required" });
    }

    const parsed = parseDataUrl(payload.dataUrl);
    if (!parsed) return sendJson(response, 400, { error: "Invalid receipt data" });

    const index = await readReceiptIndex();
    if (index[reservationId]?.storedName) {
      await fs.rm(path.join(RECEIPT_DIR, index[reservationId].storedName), { force: true });
    }

    const storedName = `${safeFileName(reservationId)}-${Date.now()}-${safeFileName(payload.fileName)}`;
    await fs.writeFile(path.join(RECEIPT_DIR, storedName), parsed.buffer);

    index[reservationId] = {
      reservationId,
      fileName: String(payload.fileName),
      type: String(payload.type || parsed.type || "application/octet-stream"),
      size: Number(payload.size || parsed.buffer.length),
      attachedAt: payload.attachedAt || new Date().toISOString(),
      extracted: payload.extracted || null,
      storedName,
    };
    await writeJson(RECEIPT_INDEX, index);
    return sendJson(response, 200, await readReceiptData(index[reservationId]));
  }

  if (receiptMatch && request.method === "DELETE") {
    const reservationId = decodeURIComponent(receiptMatch[1]);
    const index = await readReceiptIndex();
    if (index[reservationId]?.storedName) {
      await fs.rm(path.join(RECEIPT_DIR, index[reservationId].storedName), { force: true });
    }
    delete index[reservationId];
    await writeJson(RECEIPT_INDEX, index);
    return sendJson(response, 200, { ok: true });
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return sendJson(response, 405, { error: "Method not allowed" });
  }

  return serveStatic(url.pathname, response);
}

async function serveStatic(urlPath, response) {
  const decoded = decodeURIComponent(urlPath);
  const requested = decoded === "/" ? "/index.html" : decoded;
  const fullPath = path.resolve(ROOT, `.${requested}`);

  if (!fullPath.startsWith(ROOT)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    const stat = await fs.stat(fullPath);
    if (!stat.isFile()) throw new Error("Not a file");
    const type = MIME_TYPES[path.extname(fullPath).toLowerCase()] || "application/octet-stream";
    response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    response.end(await fs.readFile(fullPath));
  } catch (error) {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
}

async function readState() {
  await ensureJson(STATE_FILE, await initialState());
  const state = await readJson(STATE_FILE);
  return {
    tournaments: Array.isArray(state.tournaments) ? state.tournaments : [],
    reservations: Array.isArray(state.reservations) ? state.reservations : [],
  };
}

async function readReceiptIndex() {
  await ensureJson(RECEIPT_INDEX, {});
  return readJson(RECEIPT_INDEX);
}

async function readReceiptData(receipt) {
  try {
    const buffer = await fs.readFile(path.join(RECEIPT_DIR, receipt.storedName));
    const type = receipt.type || "application/octet-stream";
    return {
      reservationId: receipt.reservationId,
      fileName: receipt.fileName,
      type,
      size: receipt.size || buffer.length,
      attachedAt: receipt.attachedAt,
      extracted: receipt.extracted || null,
      dataUrl: `data:${type};base64,${buffer.toString("base64")}`,
    };
  } catch (error) {
    return null;
  }
}

async function readJsonBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("Request body is too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

async function ensureJson(file, fallback) {
  try {
    await fs.access(file);
  } catch (error) {
    await writeJson(file, fallback);
  }
}

async function initialState() {
  if (DATA_DIR === DEFAULT_DATA_DIR) return { tournaments: [], reservations: [] };
  try {
    return JSON.parse(await fs.readFile(path.join(DEFAULT_DATA_DIR, "travel-data.json"), "utf8"));
  } catch (error) {
    return { tournaments: [], reservations: [] };
  }
}

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, "utf8"));
}

async function writeJson(file, data) {
  await fs.writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
}

function parseDataUrl(dataUrl) {
  const match = String(dataUrl).match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return {
    type: match[1],
    buffer: Buffer.from(match[2], "base64"),
  };
}

function safeFileName(value) {
  return String(value || "file")
    .trim()
    .replace(/[^a-z0-9._-]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
}

function sendJson(response, status, data) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(data));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
