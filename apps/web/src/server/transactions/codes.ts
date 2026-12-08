export const transactionSequence = (code: string) => Number(/^TXN-(\d+)$/.exec(code)?.[1] ?? 0);
export const transactionCode = (sequence: number) => "TXN-" + String(sequence).padStart(4, "0");

export function compareTransactionCodes(a: string, b: string) {
  const left = transactionSequence(a);
  const right = transactionSequence(b);
  if (left && right) return left - right;
  if (left || right) return left ? -1 : 1;
  return a.localeCompare(b);
}
