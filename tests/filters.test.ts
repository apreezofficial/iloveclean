import test from "node:test";
import assert from "node:assert/strict";
import { LEVELS, buildFilter, parseSettings } from "../lib/filters";

test("cleanup levels progressively increase reduction and noise floor", () => {
  for (let i = 1; i < LEVELS.length; i++) {
    assert.ok(LEVELS[i].reduction > LEVELS[i - 1].reduction);
    assert.ok(LEVELS[i].floor > LEVELS[i - 1].floor);
  }
});
test("optional filters can be independently disabled", () => {
  const plain = buildFilter({ level: 2, rumble: false, gate: false });
  assert.ok(!plain.includes("highpass"));
  assert.ok(!plain.includes("agate"));
  const full = buildFilter({ level: 5, rumble: true, gate: true });
  assert.ok(full.startsWith("highpass="));
  assert.ok(full.includes("agate="));
});
test("settings reject arbitrary filter injection and out-of-range strength", () => {
  for (const level of ["0", "6", "2.5", "NaN", "2,volume=100", ""]) {
    const data = new FormData();
    data.set("level", level);
    data.set("rumble", "true");
    data.set("gate", "false");
    assert.throws(() => parseSettings(data));
  }
  const data = new FormData();
  data.set("level", "3");
  data.set("rumble", "true");
  data.set("gate", "false");
  assert.deepEqual(parseSettings(data), {
    level: 3,
    rumble: true,
    gate: false,
  });
  data.set("gate", "anything");
  assert.throws(() => parseSettings(data));
});
