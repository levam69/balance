// Generated from src/comparison.ts by node src/emit-limits.mjs
import { installment } from './schedule.js';

// Equal monthly cash flow. Any reduction in the instalment is set aside
// at month end, at the same rate as the alternative deposit.
export function comparePayments(principal       , amount       , apr       , yieldRate       , months       ) {
  function series(p       ) {
    const regular = installment(p, apr, months);
    const payments = [];
    for (let n = 1; n <= months; n++) {
      p += Math.round(p * apr / 1200);
      const payment = n === months ? p : Math.min(p, regular);
      payments.push(payment);
      p -= payment;
    }
    return payments;
  }
  const before = series(principal), after = series(principal - amount);
  let deposit = amount, fund = 0, freed = 0;
  for (let i = 0; i < months; i++) {
    const delta = before[i] - after[i];
    deposit += Math.round(deposit * yieldRate / 1200);
    fund += Math.round(fund * yieldRate / 1200) + delta;
    freed += delta;
    if (![deposit, fund, freed].every(Number.isSafeInteger)) throw Error('Слишком большой результат для расчёта.');
  }
  return { saved: freed - amount, reinvested: fund - freed, interest: deposit - amount, advantage: fund - deposit };
}
