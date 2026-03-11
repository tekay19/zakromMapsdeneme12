import http from "node:http";

type FetchRouteHandler = (request: Request) => Promise<Response> | Response;

async function readRequestBody(req: http.IncomingMessage): Promise<Buffer | undefined> {
  const method = (req.method || "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") {
    return undefined;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  if (chunks.length === 0) return undefined;
  return Buffer.concat(chunks);
}

function copyHeadersToWeb(req: http.IncomingMessage): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === "undefined") continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
      continue;
    }
    headers.set(key, value);
  }
  return headers;
}

export function createFetchRouteServer(
  handler: FetchRouteHandler,
  baseUrl = "http://127.0.0.1"
) {
  return http.createServer(async (req, res) => {
    try {
      const bodyBuf = await readRequestBody(req);
      const request = new Request(`${baseUrl}${req.url || "/"}`, {
        method: req.method || "GET",
        headers: copyHeadersToWeb(req),
        body: bodyBuf ? new Uint8Array(bodyBuf) : null,
      });

      const response = await handler(request);
      res.statusCode = response.status;

      response.headers.forEach((value, key) => {
        if (key.toLowerCase() === "set-cookie") {
          res.setHeader("set-cookie", value);
          return;
        }
        res.setHeader(key, value);
      });

      const responseBody = Buffer.from(await response.arrayBuffer());
      res.end(responseBody);
    } catch (error: any) {
      res.statusCode = 500;
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          ok: false,
          message: error?.message || "Route adapter failure",
        })
      );
    }
  });
}

