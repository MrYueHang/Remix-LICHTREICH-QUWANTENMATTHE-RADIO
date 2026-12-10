import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBeatPhase,
  computeBipolarFilterParams,
  computeCrossfaderGains,
  computeSyncedPhaseOffsetSec,
  eqNormalizedToDb,
  evaluateAutoTransitionFrame,
  transitionDurationSec,
} from '../src/utils/djTransitions.ts';

test('smooth crossfader keeps equal-power unity energy and cut curve stays full through center', () => {
  const centerSmooth = computeCrossfaderGains(0.5, 'smooth');
  const powerSum = centerSmooth.gainA ** 2 + centerSmooth.gainB ** 2;
  assert.ok(Math.abs(powerSum - 1) < 1e-6);

  const leftSmooth = computeCrossfaderGains(0, 'smooth');
  assert.equal(leftSmooth.gainA, 1);
  assert.ok(leftSmooth.gainB < 1e-9);

  const centerCut = computeCrossfaderGains(0.5, 'cut');
  assert.equal(centerCut.gainA, 1);
  assert.equal(centerCut.gainB, 1);

  const edgeCut = computeCrossfaderGains(0.03, 'cut');
  assert.equal(edgeCut.gainA, 1);
  assert.ok(edgeCut.gainB > 0.15 && edgeCut.gainB < 0.25);
});

test('3-band EQ maps kill, unity center, and +6dB boost cleanly', () => {
  assert.equal(eqNormalizedToDb(0), -26);
  assert.equal(eqNormalizedToDb(0.02), -26);
  assert.equal(eqNormalizedToDb(0.5), 0);
  assert.equal(eqNormalizedToDb(1), 6);
  assert.ok(eqNormalizedToDb(0.25) < -5);
});

test('bipolar filter bypasses center and sweeps LPF left / HPF right', () => {
  const center = computeBipolarFilterParams(0.5);
  assert.equal(center.mode, 'bypass');

  const lpf = computeBipolarFilterParams(0.1);
  assert.equal(lpf.mode, 'lowpass');
  assert.equal(lpf.type, 'lowpass');
  assert.ok(lpf.frequency >= 140 && lpf.frequency < 2000);

  const hpf = computeBipolarFilterParams(0.9);
  assert.equal(hpf.mode, 'highpass');
  assert.equal(hpf.type, 'highpass');
  assert.ok(hpf.frequency > 500 && hpf.frequency <= 6500);
});

test('beat phase and SYNC alignment keep sub-beat phase locked across BPM changes', () => {
  // At 120 BPM (0.5s per beat), 1.25s is beat 2.5 -> phase 0.5, barBeat 3
  const master = computeBeatPhase(1.25, 120);
  assert.ok(Math.abs(master.beatPhase - 0.5) < 1e-6);
  assert.equal(master.barBeat, 3);

  const syncedOffset = computeSyncedPhaseOffsetSec(1.25, 120, 4.1, 120);
  const syncedPhase = computeBeatPhase(syncedOffset, 120);
  assert.ok(Math.abs(syncedPhase.beatPhase - master.beatPhase) < 1e-6);
});

test('DJ.Studio auto-transition curves handle blend, bass-swap, filter-drop, and bar duration', () => {
  assert.equal(transitionDurationSec(4, 120), 8);
  assert.equal(transitionDurationSec(8, 128), 15);

  const bassPre = evaluateAutoTransitionFrame('A', 'B', 'bass-swap', 0.25);
  assert.equal(bassPre.fromEq.low, 0.5);
  assert.ok((bassPre.toEq.low ?? 1) <= 0.1);

  const bassPost = evaluateAutoTransitionFrame('A', 'B', 'bass-swap', 0.75);
  assert.ok((bassPost.fromEq.low ?? 1) <= 0.1);
  assert.equal(bassPost.toEq.low, 0.5);
  assert.ok(bassPost.crossfader > 0.75);

  const filterMid = evaluateAutoTransitionFrame('B', 'A', 'filter-drop', 0.5);
  assert.ok((filterMid.fromEq.filter ?? 0.5) > 0.65);
  assert.equal(filterMid.toEq.filter, 0.5);
  assert.ok(filterMid.crossfader < 0.6 && filterMid.crossfader > 0.4);
});
