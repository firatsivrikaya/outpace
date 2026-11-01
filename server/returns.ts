export interface DayMoney {
  // What the day opened with, and what it closed with plus anything taken out.
  start: number;
  end: number;
  // What the opening holdings were worth at the day's closing prices.
  carried: number;
  cameIn: number;
  wentOut: number;
  fees: number;
}

const between = (v: number, a: number, b: number) => Math.min(Math.max(v, Math.min(a, b)), Math.max(a, b));

// What one day did to the money at work. The opening holdings' move is the day's return, so a large deposit can't water
// it down. New money that paid anywhere between the old price and the close paid a fair price. What it lost beyond that,
// and every fee, is charged against all the money at work, so a day can never lose more than everything.
export function dayReturn({ start, end, carried, cameIn, wentOut, fees }: DayMoney) {
  const closed = end + wentOut;
  if (start <= 0) {
    return cameIn > 0 ? closed / cameIn : 1;
  }
  if (cameIn <= 0) {
    return closed / start;
  }
  const move = carried / start;
  const traded = Math.max(cameIn - fees, 0);
  const paid = traded > 0 ? (closed - carried) / traded : 1;
  return (move * closed) / (carried + traded * between(paid, 1, move) + (cameIn - traded));
}
