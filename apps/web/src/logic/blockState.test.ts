import assert from "node:assert/strict";
import test from "node:test";

import { blockState } from "./blockState.ts";

test("blockState: loading / error / empty / ready", () => {
  assert.equal(blockState({ loading: true, error: false, hasData: false, empty: false }), "loading");
  assert.equal(blockState({ loading: false, error: true, hasData: false, empty: false }), "error");
  assert.equal(blockState({ loading: false, error: false, hasData: false, empty: false }), "loading");
  assert.equal(blockState({ loading: false, error: false, hasData: true, empty: true }), "empty");
  assert.equal(blockState({ loading: false, error: false, hasData: true, empty: false }), "ready");
  // loading gana sobre error
  assert.equal(blockState({ loading: true, error: true, hasData: true, empty: false }), "loading");
});
