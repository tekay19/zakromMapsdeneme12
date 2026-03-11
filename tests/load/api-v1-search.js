import http from "k6/http";
import { check, sleep } from "k6";
import { Counter, Rate } from "k6/metrics";

const replayHeaderSeen = new Counter("idempotency_replay_header_seen");
const replaySuccessRate = new Rate("idempotency_replay_success_rate");

const BASE_URL = __ENV.BASE_URL || "http://127.0.0.1:3001";
const API_KEY = __ENV.API_KEY || "replace_me";
const CITY = __ENV.CITY || "Istanbul";
const KEYWORD = __ENV.KEYWORD || "Cafe";

export const options = {
  scenarios: {
    steady_100rps: {
      executor: "constant-arrival-rate",
      exec: "steadySearch",
      rate: 100,
      timeUnit: "1s",
      duration: "1m",
      preAllocatedVUs: 50,
      maxVUs: 300,
    },
    idempotency_replay: {
      executor: "constant-arrival-rate",
      exec: "replaySearch",
      rate: 20,
      timeUnit: "1s",
      duration: "1m",
      preAllocatedVUs: 20,
      maxVUs: 100,
      startTime: "5s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.05"],
    http_req_duration: ["p(95)<3000", "p(99)<7000"],
    idempotency_replay_success_rate: ["rate>0.95"],
  },
};

function baseHeaders(idemKey) {
  return {
    Authorization: `Bearer ${API_KEY}`,
    "Content-Type": "application/json",
    "Idempotency-Key": idemKey,
  };
}

function payload() {
  return JSON.stringify({
    city: CITY,
    keyword: KEYWORD,
    deepSearch: false,
  });
}

export function steadySearch() {
  const idemKey = `steady-${__VU}-${__ITER}-${Date.now()}`;
  const res = http.post(`${BASE_URL}/api/v1/search`, payload(), {
    headers: baseHeaders(idemKey),
    timeout: "10s",
  });

  check(res, {
    "steady: status is 200/402/429": (r) => [200, 402, 429].includes(r.status),
    "steady: json response": (r) => (r.headers["Content-Type"] || "").includes("application/json"),
  });

  sleep(0.01);
}

export function replaySearch() {
  const idemKey = `replay-${__VU}-${__ITER}`;
  const url = `${BASE_URL}/api/v1/search`;
  const body = payload();
  const params = { headers: baseHeaders(idemKey), timeout: "10s" };

  const first = http.post(url, body, params);
  const second = http.post(url, body, params);

  const firstOk = [200, 402, 429].includes(first.status);
  const secondOk = [200, 402, 409, 429].includes(second.status);
  const replayHeader =
    second.headers["X-Idempotent-Replay"] ||
    second.headers["x-idempotent-replay"] ||
    "";

  if (String(replayHeader).toLowerCase() === "true") {
    replayHeaderSeen.add(1);
  }

  replaySuccessRate.add(firstOk && secondOk);

  check(first, {
    "replay:first acceptable": () => firstOk,
  });
  check(second, {
    "replay:second acceptable": () => secondOk,
  });
}

