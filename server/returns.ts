export interface DayMoney {
  start: number;
  closing: number;
  carried: number;
  cameIn: number;
  wentOut: number;
  fees: number;
  inHome: { start: number; carried: number };
}

const between = (v: number, a: number, b: number) => Math.min(Math.max(v, Math.min(a, b)), Math.max(a, b));

export function dayReturn({ start, closing, carried, cameIn, wentOut, fees, inHome }: DayMoney) {
  const allMoney = closing + wentOut;
  if (start <= 0) {
    return cameIn > 0 ? allMoney / cameIn : 1;
  }
  if (cameIn <= 0) {
    return allMoney / start;
  }
  const marketMove = carried / start;
  const newMoneyInvested = Math.max(cameIn - fees, 0);
  const feesPaid = cameIn - newMoneyInvested;
  const pricePaid = newMoneyInvested > 0 ? (allMoney - carried) / newMoneyInvested : 1;
  const fairPrice = between(pricePaid, 1, inHome.carried / inHome.start);
  const moneyAtWork = carried + newMoneyInvested * fairPrice + feesPaid;
  const lossBeyondFair = allMoney / moneyAtWork;
  return marketMove * lossBeyondFair;
}
