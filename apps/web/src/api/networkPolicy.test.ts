import assert from "node:assert/strict";
import test from "node:test";

import {
  AUTH_FIRST_TIMEOUT_MS,
  DEFAULT_TIMEOUT_MS,
  isAbortError,
  isAuthPath,
  isIdempotentGet,
  isRetriableTransportError,
  timeoutMsFor,
} from "./networkPolicy.ts";

test("timeouts auth first vs default", () => {
  assert.equal(isAuthPath("/api/v1/auth/login"), true);
  assert.equal(isAuthPath("/api/v1/sales"), false);
  assert.equal(timeoutMsFor("/api/v1/auth/login", true), AUTH_FIRST_TIMEOUT_MS);
  assert.equal(timeoutMsFor("/api/v1/auth/login", false), DEFAULT_TIMEOUT_MS);
  assert.equal(timeoutMsFor("/api/v1/products", true), DEFAULT_TIMEOUT_MS);
});

test("solo GET es idempotente para reintento", () => {
  assert.equal(isIdempotentGet("GET"), true);
  assert.equal(isIdempotentGet("POST"), false);
});

test("errores reintentables", () => {
  assert.equal(isRetriableTransportError({ code: "TIMEOUT" }), true);
  assert.equal(isRetriableTransportError({ code: "RED" }), true);
  assert.equal(isRetriableTransportError({ status: 503 }), true);
  assert.equal(isRetriableTransportError({ status: 400, code: "HTTP_400" }), false);
  assert.equal(isAbortError({ name: "AbortError" }), true);
});
