// DRAINING THE CHILDREN OF A ROW BEFORE DELETING IT.
//
// A cascade that reads `.take(n)` children and then deletes the parent leaves
// every child past the n-th behind, pointing at nothing. `drain` reads page
// after page until the query comes back empty, in the same transaction. Each
// page must leave the query (`onRow` deletes the row, or patches it out of the
// index), otherwise the loop never ends. Should the children outgrow one
// transaction, Convex aborts it and nothing is deleted: never a half cascade.

export const DRAIN_PAGE = 200;

export async function drain<T>(
  page: (size: number) => Promise<T[]>,
  onRow: (row: T) => Promise<void>,
): Promise<number> {
  let total = 0;
  for (;;) {
    const rows = await page(DRAIN_PAGE);
    for (const row of rows) await onRow(row);
    total += rows.length;
    if (rows.length < DRAIN_PAGE) return total;
  }
}
