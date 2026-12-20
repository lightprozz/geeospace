// Seed rows are created once; reruns keep rows an operator has edited unless overwrite is explicitly requested.
export function createSeedWriter(db, { overwrite = false } = {}) {
  const stats = { created: 0, kept: 0, overwritten: 0 };
  async function write(databaseId, tableId, rowId, data, permissions) {
    const args = { databaseId, tableId, rowId, data, ...(permissions && { permissions }) };
    if (overwrite) { await db.upsertRow(args); stats.overwritten++; return; }
    try { await db.createRow(args); stats.created++; }
    catch (e) { if (e.code !== 409) throw e; stats.kept++; }
  }
  return Object.assign(write, { stats });
}
