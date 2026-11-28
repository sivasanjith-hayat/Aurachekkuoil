import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceDrumAngle,
  CHEKKU_PART_HOTSPOTS,
  CHEKKU_SEED_PROFILES,
  computePestlePulse,
  projectCylinderPoint,
} from './chekkuSimulation';

test('advanceDrumAngle rotates accurately at 14 RPM (84 deg/sec) and pauses cleanly', () => {
  // 14 RPM = 14 * 360 / 60 = 84 degrees per second => 100ms = 8.4 degrees
  const next = advanceDrumAngle(0, 100, 14, true);
  assert.ok(Math.abs(next - 8.4) < 0.001, `Expected 8.4 deg, got ${next}`);

  // Wraps around 360 cleanly
  const wrapped = advanceDrumAngle(355, 100, 14, true);
  assert.ok(Math.abs(wrapped - 3.4) < 0.001, `Expected 3.4 deg, got ${wrapped}`);

  // Clamps large tab-sleep deltas to 250ms max
  const clamped = advanceDrumAngle(0, 5000, 14, true);
  assert.ok(Math.abs(clamped - 21) < 0.001, `Expected 21 deg (250ms clamp), got ${clamped}`);

  // When paused, angle stays fixed
  assert.equal(advanceDrumAngle(123.5, 100, 14, false), 123.5);
});

test('projectCylinderPoint maps front/back arcs and depth correctly for rotating silver drum', () => {
  // 90 deg is dead-center front (closest to viewer)
  const front = projectCylinderPoint(90, 100, 24, 260, 160);
  assert.ok(Math.abs(front.x - 260) < 0.001);
  assert.ok(Math.abs(front.y - 184) < 0.001);
  assert.equal(front.visibleOnFront, true);
  assert.ok(front.depth > 0.99);

  // 270 deg is dead-center back (hidden behind front drum wall)
  const back = projectCylinderPoint(270, 100, 24, 260, 160);
  assert.ok(Math.abs(back.x - 260) < 0.001);
  assert.ok(Math.abs(back.y - 136) < 0.001);
  assert.equal(back.visibleOnFront, false);
  assert.ok(back.depth < -0.99);
});

test('computePestlePulse yields subtle bounded mechanical motion when running and zero when paused', () => {
  const paused = computePestlePulse(45, false);
  assert.deepEqual(paused, { tiltOffsetDeg: 0, springCompressionPx: 0, oilFlowPulse: 0 });

  for (let deg = 0; deg < 360; deg += 30) {
    const p = computePestlePulse(deg, true);
    assert.ok(Math.abs(p.tiltOffsetDeg) <= 1.0);
    assert.ok(p.springCompressionPx >= -0.2 && p.springCompressionPx <= 2.5);
    assert.ok(p.oilFlowPulse >= 0 && p.oilFlowPulse <= 1);
  }
});

test('CHEKKU_SEED_PROFILES and CHEKKU_PART_HOTSPOTS define all 3 oils and 4 machine parts below 42°C', () => {
  const seeds = Object.values(CHEKKU_SEED_PROFILES);
  assert.equal(seeds.length, 3);
  for (const s of seeds) {
    assert.ok(s.pressTempC < 42, `Expected ${s.id} press temp < 42C`);
    assert.equal(s.rpm, 14);
  }
  assert.equal(CHEKKU_PART_HOTSPOTS.length, 4);
  assert.deepEqual(
    CHEKKU_PART_HOTSPOTS.map((h) => h.id),
    ['drum', 'pestle', 'scraper', 'spout']
  );
});
