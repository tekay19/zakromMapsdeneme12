#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const path = require("node:path");

const APP_DIR = process.env.APP_DIR || path.resolve(__dirname, "..");
const LISTEN_HOST = process.env.THREEPROXY_LISTEN_HOST || "127.0.0.1";
const PORT = Number(process.env.THREEPROXY_PORT || 3128);
const LOG_DIR = path.join(APP_DIR, ".logs");
const RUNTIME_DIR = path.join(APP_DIR, ".runtime");
const LOG_FILE = path.join(LOG_DIR, "3proxy.log");
const PID_FILE = path.join(RUNTIME_DIR, "3proxy.pid");

if (!Number.isInteger(PORT) || PORT <= 0 || PORT > 65535) {
  throw new Error(`Invalid THREEPROXY_PORT value: ${process.env.THREEPROXY_PORT || ""}`);
}

fs.mkdirSync(LOG_DIR, { recursive: true });
fs.mkdirSync(RUNTIME_DIR, { recursive: true });
fs.writeFileSync(PID_FILE, `${process.pid}\n`, "utf8");

function appendLog(kind, target, status) {
  const line = `${new Date().toISOString()} ${kind} ${target} ${status}\n`;
  fs.appendFile(LOG_FILE, line, () => {
    // Best-effort logging only.
  });
}

function cleanup() {
  try {
    if (fs.existsSync(PID_FILE)) {
      fs.unlinkSync(PID_FILE);
    }
  } catch {
    // ignore cleanup failures
  }
}

function buildTargetUrl(req) {
  if (!req.url) return null;

  try {
    return new URL(req.url);
  } catch {
    if (!req.headers.host) return null;
    return new URL(`http://${req.headers.host}${req.url}`);
  }
}

const server = http.createServer((req, res) => {
  const targetUrl = buildTargetUrl(req);
  if (!targetUrl || !/^https?:$/.test(targetUrl.protocol)) {
    appendLog("HTTP", req.url || "-", "invalid-target");
    res.writeHead(400, { "Content-Type": "text/plain" });
    res.end("Invalid proxy target");
    return;
  }

  const transport = targetUrl.protocol === "https:" ? https : http;
  const headers = { ...req.headers };
  delete headers["proxy-connection"];
  delete headers["proxy-authorization"];

  const upstream = transport.request(
    {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: Number(targetUrl.port || (targetUrl.protocol === "https:" ? 443 : 80)),
      method: req.method,
      path: `${targetUrl.pathname}${targetUrl.search}`,
      headers: {
        ...headers,
        host: targetUrl.host,
      },
    },
    (upstreamRes) => {
      appendLog("HTTP", `${targetUrl.protocol}//${targetUrl.host}`, String(upstreamRes.statusCode || 0));
      res.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    }
  );

  upstream.on("error", (error) => {
    appendLog("HTTP", `${targetUrl.protocol}//${targetUrl.host}`, `error:${error.code || error.message}`);
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "text/plain" });
    }
    res.end("Bad Gateway");
  });

  req.pipe(upstream);
});

server.on("connect", (req, clientSocket, head) => {
  const [host, rawPort] = (req.url || "").split(":");
  const port = Number(rawPort || 443);
  if (!host || !Number.isInteger(port) || port <= 0 || port > 65535) {
    appendLog("CONNECT", req.url || "-", "invalid-target");
    clientSocket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
    clientSocket.destroy();
    return;
  }

  const upstreamSocket = net.connect(port, host, () => {
    appendLog("CONNECT", `${host}:${port}`, "200");
    clientSocket.write("HTTP/1.1 200 Connection Established\r\nProxy-agent: ZakromLocalProxy\r\n\r\n");
    if (head && head.length > 0) {
      upstreamSocket.write(head);
    }
    upstreamSocket.pipe(clientSocket);
    clientSocket.pipe(upstreamSocket);
  });

  upstreamSocket.on("error", (error) => {
    appendLog("CONNECT", `${host}:${port}`, `error:${error.code || error.message}`);
    try {
      clientSocket.write("HTTP/1.1 502 Bad Gateway\r\n\r\n");
    } catch {
      // ignore socket teardown errors
    }
    clientSocket.destroy();
  });

  clientSocket.on("error", () => {
    upstreamSocket.destroy();
  });
});

server.on("clientError", (error, socket) => {
  appendLog("CLIENT", socket.remoteAddress || "-", `error:${error.code || error.message}`);
  socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
});

server.listen(PORT, LISTEN_HOST, () => {
  appendLog("START", `${LISTEN_HOST}:${PORT}`, "listening");
  process.stdout.write(`Zakrom local proxy listening on http://${LISTEN_HOST}:${PORT}\n`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    cleanup();
    server.close(() => process.exit(0));
  });
}

process.on("exit", cleanup);
