const express = require("express");
const app = express();

app.use(express.json());

const PORT = process.env.PORT || 3000;
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN || "";

let autoStop = false;
let queue = [];
const seenCommands = new Set();

function isAuthorized(req) {
  if (!BRIDGE_TOKEN) return true;
  const headerToken = req.header("x-bridge-token") || "";
  const authHeader = req.header("authorization") || "";
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  return headerToken === BRIDGE_TOKEN || bearerToken === BRIDGE_TOKEN;
}

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    service: "strongrock-cloud-bridge",
    autoStop,
    pending: queue.length,
    time: new Date().toISOString()
  });
});

app.post("/api/strongrock", (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  const body = req.body || {};
  const action = String(body.action || "").toUpperCase();

  if (action === "AUTO_STOP_ON" || body.autoStop === true) {
    autoStop = true;
    queue = [];
    return res.json({ ok: true, autoStop: true, cleared: true });
  }

  if (action === "AUTO_STOP_OFF" || body.autoStop === false) {
    autoStop = false;
    return res.json({ ok: true, autoStop: false });
  }

  if (autoStop) {
    return res.status(423).json({
      ok: false,
      autoStop: true,
      error: "Auto-stop is active"
    });
  }

  const commandId =
    body.commandId ||
    `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  if (seenCommands.has(commandId)) {
    return res.json({ ok: true, duplicate: true, commandId });
  }

  seenCommands.add(commandId);
  if (seenCommands.size > 5000) {
    const first = seenCommands.values().next().value;
    seenCommands.delete(first);
  }

  const item = {
    commandId,
    symbol: body.symbol || "EURUSD",
    side: body.side || body.action || "BUY",
    lot: Number(body.lot || 0.01),
    sl: Number(body.sl || 0),
    tp: Number(body.tp || 0),
    comment: body.comment || "StrongRockPro",
    createdAt: Date.now()
  };

  queue.push(item);
  return res.json({ ok: true, queued: item });
});

app.get("/api/strongrock/poll", (req, res) => {
  if (!isAuthorized(req)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  const nextCommand = autoStop ? null : queue.shift() || null;
  res.json({
    ok: true,
    autoStop,
    command: nextCommand
  });
});

app.listen(PORT, () => {
  console.log(`StrongRock Cloud Bridge listening on port ${PORT}`);
});
