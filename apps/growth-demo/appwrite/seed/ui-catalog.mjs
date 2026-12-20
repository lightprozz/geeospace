// Seed rows built from the UI's badge catalog and level table (lib/badges.ts), so backend and UI share one source.
export const badgeRows = catalog => catalog.map((b, i) => {
  const { kind, ...params } = b.rule;
  // lib/badges.ts counts only Nghe/Nói/Đọc/Viết toward the 4-skill badge; the row states that instead of hiding it in code.
  if (kind === 'distinct_skills' && params.count >= 4) params.excludeSkills = ['phonics'];
  return {
    code: b.id, name: b.name, description: b.description, category: b.category, xpReward: b.xp, color: b.color, iconKey: b.icon,
    rule: kind, ruleParams: JSON.stringify(params), hidden: !!b.hidden, rarity: b.rarity, status: 'published', sortOrder: i,
  };
});

export const levelRows = (levelXp, ranks) => levelXp.map((xpRequired, i) => {
  const level = i + 1;
  const rank = ranks.find(r => level >= r.from && level <= r.to);
  return { level, xpRequired, rankKey: rank.key, rankNameVi: rank.name };
});
