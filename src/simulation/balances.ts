const epsilon = 1e-8;
export type Balance<T> = T & { minutes: number; change: T };
// Compress consecutive opening values with a constant draw. Keep the first
// sample exact and split whenever any resource changes slope.
export function append<K extends string>(
  rows: Balance<Record<K, number>>[],
  start: Record<K, number>,
  goods: readonly K[],
  drop: boolean,
) {
  const last = rows.at(-1);
  if (last?.minutes === 1) {
    for (const id of goods) last.change[id] = start[id] - last[id];
    last.minutes++;
  } else if (
    last &&
    goods.every(
      (id) =>
        Math.abs(start[id] - last[id] - last.change[id] * last.minutes) <
        epsilon,
    )
  ) {
    last.minutes++;
  } else {
    const change = { ...start };
    for (const id of goods) change[id] = 0;
    rows.push({
      ...start,
      minutes: 1,
      change,
    });
  }
  const first = rows[0];
  if (first && drop) {
    if (--first.minutes === 0) rows.shift();
    else {
      const values: Record<K, number> = first;
      for (const id of goods)
        values[id] = Math.max(0, first[id] + first.change[id]);
    }
  }
}
