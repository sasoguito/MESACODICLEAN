import {
  AUTH_FIRST_TIMEOUT_MS,
  DEFAULT_TIMEOUT_MS,
  isAbortError,
  isAuthPath,
  isIdempotentGet,
  isRetriableTransportError,
  timeoutMsFor,
} from "./networkPolicy.ts";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

assert(isAuthPath("/api/v1/auth/login") === true, "auth path");
assert(isAuthPath("/api/v1/sales") === false, "non-auth");
assert(timeoutMsFor("/api/v1/auth/login", true) === AUTH_FIRST_TIMEOUT_MS, "auth first 60s");
assert(timeoutMsFor("/api/v1/auth/login", false) === DEFAULT_TIMEOUT_MS, "auth later 20s");
assert(timeoutMsFor("/api/v1/products", true) === DEFAULT_TIMEOUT_MS, "products 20s");
assert(isIdempotentGet("GET") === true, "GET idempotent");
assert(isIdempotentGet("POST") === false, "POST not retried");
assert(isRetriableTransportError({ code: "TIMEOUT" }) === true, "timeout retriable");
assert(isRetriableTransportError({ code: "RED" }) === true, "red retriable");
assert(isRetriableTransportError({ status: 503 }) === true, "5xx retriable");
assert(isRetriableTransportError({ status: 400, code: "HTTP_400" }) === false, "4xx no");
assert(isAbortError({ name: "AbortError" }) === true, "abort detect");

console.log("ok");
