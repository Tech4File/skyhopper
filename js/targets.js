/*
 * Challenge level target-score scaling.
 *
 *   S_i = Math.round(S_max * (i / N) ^ 1.35)   for i = 1..N
 *
 * Guaranteed invariants on the returned roadmap:
 *   - every S_i is a strict integer (Number.isInteger)
 *   - S_1 >= 100
 *   - strict monotonic progression S_1 < S_2 < ... < S_N === S_max
 * If the requested S_max is too small, it is raised to the smallest value
 * that satisfies the invariants (reported through `adjusted`).
 */

export const TARGET_EXPONENT = 1.35;
export const MIN_FIRST_TARGET = 100;
export const MAX_TARGET_INPUT = 1_000_000;

export const ROULETTE_VALUES = [1500, 2500, 4000, 5000, 7500, 10000, 12500, 15000, 20000];

export function rawTargets(n, smax) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    out.push(Math.round(smax * Math.pow(i / n, TARGET_EXPONENT)));
  }
  return out;
}

export function isValidRoadmap(targets, n, smax) {
  if (targets.length !== n || n < 1) return false;
  if (targets[n - 1] !== smax) return false;
  for (let i = 0; i < n; i++) {
    if (!Number.isInteger(targets[i])) return false;
    if (targets[i] <= 0) return false;
    if (i === 0 && targets[i] < MIN_FIRST_TARGET) return false;
    if (i > 0 && targets[i] <= targets[i - 1]) return false; // strictly increasing, no duplicates
  }
  return true;
}

export function solveTargets(n, requested) {
  const count = Math.min(10, Math.max(1, Math.floor(Number.isFinite(n) ? n : 1)));
  let req = Math.floor(Number.isFinite(requested) ? requested : MIN_FIRST_TARGET);
  req = Math.min(MAX_TARGET_INPUT, Math.max(1, req));
  let smax = req;
  let targets = rawTargets(count, smax);
  // Smallest S_max >= requested that satisfies every invariant. Gaps grow with
  // S_max, so rounding-induced duplicates disappear and S_1 crosses 100 quickly.
  let guard = 0;
  while (!isValidRoadmap(targets, count, smax) && guard < 200000) {
    smax++;
    targets = rawTargets(count, smax);
    guard++;
  }
  if (!isValidRoadmap(targets, count, smax)) {
    // Deterministic fallback (not reachable in practice): arithmetic ladder.
    targets = targets.map(
      (_, i) => MIN_FIRST_TARGET + i * Math.ceil((smax - MIN_FIRST_TARGET) / Math.max(1, count - 1 || 1)),
    );
    targets[count - 1] = smax;
  }
  return { targets, smax, requested: req, adjusted: smax !== req };
}

/** Smallest final target that yields a valid roadmap for N levels. */
export function minTargetFor(n) {
  return solveTargets(n, MIN_FIRST_TARGET).smax;
}

/** Platform speed multiplier for a 1-based challenge level. */
export function levelSpeedMult(level) {
  return 1 + 0.08 * Math.max(0, level - 1);
}
