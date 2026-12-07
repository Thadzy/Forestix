export const demoSeed = 20261206;
export const independentSeed = 20261219;
export const syntheticPlotCount = 107;
export const trainingPlotCount = 93;
export const farmerCount = 120;
export const purchasesPerSeason = 280;
export const intakesPerSeason = 20;
export const seasonCount = 3;

export function fixedRandom(seed: number) {
  return () => {
    seed = (Math.imul(1_664_525, seed) + 1_013_904_223) >>> 0;
    return seed / 4_294_967_296;
  };
}

export function shuffle<T>(values: readonly T[], random: () => number) {
  const shuffled = [...values];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

const indices = (length: number, offset = 0) => Array.from({ length }, (_, i) => i + offset);

// The injection plan is chosen before generating plots, model outputs or purchases.
export function scenarioPlan(seed: number) {
  const random = fixedRandom(seed);
  const positions = shuffle(indices(syntheticPlotCount), random);
  const overlapPairs = indices(13).map((i) => [positions[i * 2], positions[i * 2 + 1]] as const);
  const red = positions.slice(26, 39);
  const noResult = positions.slice(39, 51);
  const small = positions.slice(51, 59);
  const notEligible = positions.slice(59, 63);
  const suspended = positions.slice(63, 67);
  const phones = shuffle(indices(farmerCount), random);
  const sharedPhones = indices(12).map((i) => phones.slice(i * 3, i * 3 + 3));
  const ineligibleSales = shuffle([...red.slice(0, 4), ...notEligible, ...suspended], random);
  const flows = indices(seasonCount).map((season) => {
    const starts = shuffle(indices(120, 8), random).slice(0, season === 0 ? 5 : 4).map((i) => 2 * i);
    const reserved = new Set(starts.flatMap((i) => [i, i + 1]));
    const purchaseSlots = shuffle(indices(purchasesPerSeason - 12, 12).filter((i) => !reserved.has(i)), random);
    const yieldCount = season === 1 ? 5 : 4;
    const tail = shuffle(indices(8, 12), random);
    return {
      duplicates: starts.map((i) => i + 1),
      yieldMismatch: purchaseSlots.slice(0, yieldCount),
      ineligibleSales: purchaseSlots.slice(yieldCount, yieldCount + 4).map((index, i) => ({
        index, plotIndex: trainingPlotCount + ineligibleSales[season * 4 + i],
      })),
      missingTrace: tail.slice(0, 4),
      overdraw: tail.slice(4),
    };
  });
  return { overlapPairs, red, noResult, small, notEligible, suspended, sharedPhones, flows };
}

export type ScenarioPlan = ReturnType<typeof scenarioPlan>;
