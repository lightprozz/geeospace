export type BadgeSkill = 'listening' | 'speaking' | 'reading' | 'writing' | 'phonics';
export type BadgeSignal = { id: string; studentId: string; outcomeId: string; outcomeTitle: string; skill: BadgeSkill; type: 'outcome_mastered'; instrumentVersion: string; conditionPolicyVersion: string; evidenceIds: string[]; emittedAt: string; revokedAt?: string };
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export type BadgeIconKey = 'sparkles' | 'ear' | 'mic' | 'book' | 'pen' | 'music' | 'compass' | 'crown' | 'gem' | 'heart' | 'bulb' | 'flame' | 'hand';
export type BadgeRule =
 | { kind: 'mastered_count'; tiers: number[] }
 | { kind: 'skill'; skill: BadgeSkill }
 | { kind: 'distinct_skills'; count: number }
 | { kind: 'manual' };
export type BadgeDef = { id: string; name: string; description: string; category: 'Năng lực' | 'Khám phá' | 'Ghi nhận'; rarity: Rarity; xp: number; icon: BadgeIconKey; color: string; rule: BadgeRule; hidden?: boolean };
export type ManualAward = { id: string; studentId: string; badgeId: string; reason: string; createdAt: string; revokedAt?: string; revokeReason?: string; grantedBy?: string };
export type BadgeEventKind = 'mastered' | 'signal_revoked' | 'unlocked' | 'relocked' | 'rank_up' | 'rank_down';
export type BadgeEvent = { id: string; studentId: string; kind: BadgeEventKind; ref: string; title: string; detail: string; xpDelta: number; at: string };
export type BadgeStore = { version: 1; manual: ManualAward[]; seen: Record<string, string[]>; log: BadgeEvent[]; held: Record<string, { signals: string[]; unlocks: string[]; level?: number }> };
export type CatalogOutcome = { id: string; skill: BadgeSkill };
export type Rank = { key: string; name: string; from: number; to: number; tone: string };
export type BadgeStatus = { badge: BadgeDef; unlocked: boolean; tier: number; maxTier: number; current: number; target: number; xp: number; signalIds: string[]; award?: ManualAward; unlockedAt?: string; available: boolean; reachableTiers: number };

export const STORE_KEY = 'geeo-growth-badges-v1';
export const EMPTY_STORE: BadgeStore = { version: 1, manual: [], seen: {}, log: [], held: {} };
export const XP_PER_MASTERY = 50;
export const SKILL_LABEL: Record<BadgeSkill, string> = { listening: 'Nghe', speaking: 'Nói', reading: 'Đọc', writing: 'Viết', phonics: 'Ngữ âm' };
export const RARITY_LABEL: Record<Rarity, string> = { common: 'Phổ biến', rare: 'Hiếm', epic: 'Sử thi', legendary: 'Huyền thoại' };

export const badgeCatalog: BadgeDef[] = [
 { id: 'first-step', name: 'Bước đầu tỏa sáng', description: 'Làm chủ outcome đầu tiên, có bằng chứng qua hai buổi.', category: 'Năng lực', rarity: 'common', xp: 30, icon: 'sparkles', color: 'peach', rule: { kind: 'mastered_count', tiers: [1] } },
 { id: 'collector', name: 'Người gom sao', description: 'Làm chủ 2 / 4 / 6 outcome. Mỗi cấp mở một khung mới.', category: 'Năng lực', rarity: 'rare', xp: 40, icon: 'gem', color: 'blue', rule: { kind: 'mastered_count', tiers: [2, 4, 6] } },
 { id: 'sharp-ears', name: 'Đôi tai tinh tường', description: 'Làm chủ một outcome Nghe.', category: 'Năng lực', rarity: 'common', xp: 40, icon: 'ear', color: 'green', rule: { kind: 'skill', skill: 'listening' } },
 { id: 'brave-voice', name: 'Tự tin cất lời', description: 'Làm chủ một outcome Nói.', category: 'Năng lực', rarity: 'rare', xp: 60, icon: 'mic', color: 'purple', rule: { kind: 'skill', skill: 'speaking' } },
 { id: 'little-reader', name: 'Mọt sách nhí', description: 'Làm chủ một outcome Đọc.', category: 'Năng lực', rarity: 'common', xp: 40, icon: 'book', color: 'yellow', rule: { kind: 'skill', skill: 'reading' } },
 { id: 'little-writer', name: 'Cây bút nhỏ', description: 'Làm chủ một outcome Viết.', category: 'Năng lực', rarity: 'rare', xp: 60, icon: 'pen', color: 'pink', rule: { kind: 'skill', skill: 'writing' } },
 { id: 'sound-magic', name: 'Phép màu âm thanh', description: 'Làm chủ một outcome Ngữ âm.', category: 'Năng lực', rarity: 'rare', xp: 50, icon: 'music', color: 'blue', rule: { kind: 'skill', skill: 'phonics' } },
 { id: 'explorer', name: 'Nhà khám phá', description: 'Làm chủ outcome ở hai kỹ năng khác nhau.', category: 'Khám phá', rarity: 'epic', xp: 100, icon: 'compass', color: 'green', rule: { kind: 'distinct_skills', count: 2 } },
 { id: 'all-rounder', name: 'Ngôi sao toàn diện', description: 'Làm chủ đủ bốn kỹ năng Nghe, Nói, Đọc, Viết.', category: 'Khám phá', rarity: 'legendary', xp: 200, icon: 'crown', color: 'yellow', rule: { kind: 'distinct_skills', count: 4 }, hidden: true },
 { id: 'kind-friend', name: 'Người bạn tuyệt vời', description: 'Giáo viên ghi nhận một hành động tử tế.', category: 'Ghi nhận', rarity: 'common', xp: 20, icon: 'heart', color: 'pink', rule: { kind: 'manual' } },
 { id: 'bright-idea', name: 'Ý tưởng lấp lánh', description: 'Ghi nhận sự sáng tạo và tinh thần thử nghiệm.', category: 'Ghi nhận', rarity: 'common', xp: 20, icon: 'bulb', color: 'yellow', rule: { kind: 'manual' } },
 { id: 'helping-hand', name: 'Bàn tay giúp đỡ', description: 'Chủ động hỗ trợ bạn cùng lớp trong giờ học.', category: 'Ghi nhận', rarity: 'common', xp: 20, icon: 'hand', color: 'peach', rule: { kind: 'manual' } },
];

export const LEVEL_XP = [0, 60, 140, 240, 360, 500, 660, 840, 1040, 1260];
export const ranks: Rank[] = [
 { key: 'seed', name: 'Hạt mầm', from: 1, to: 2, tone: 'seed' },
 { key: 'sprout', name: 'Chồi non', from: 3, to: 4, tone: 'sprout' },
 { key: 'leaf', name: 'Lá xanh', from: 5, to: 6, tone: 'leaf' },
 { key: 'tree', name: 'Cây vững', from: 7, to: 8, tone: 'tree' },
 { key: 'grove', name: 'Đại thụ', from: 9, to: 10, tone: 'grove' },
];

export function activeSignals(signals: BadgeSignal[], studentId: string) {
 const seen = new Set<string>();
 return signals.filter(s => s.studentId === studentId && s.type === 'outcome_mastered' && !s.revokedAt && s.evidenceIds.length > 0)
  .sort((a, b) => a.emittedAt.localeCompare(b.emittedAt))
  .filter(s => (seen.has(s.outcomeId) ? false : (seen.add(s.outcomeId), true)));
}
export function activeAwards(store: BadgeStore, studentId: string) { return store.manual.filter(a => a.studentId === studentId && !a.revokedAt); }

export function reachableTiers(badge: BadgeDef, outcomes?: CatalogOutcome[]) {
 const r = badge.rule;
 if (r.kind === 'manual') return 1;
 if (!outcomes) return r.kind === 'mastered_count' ? r.tiers.length : 1;
 const skills = new Set(outcomes.map(o => o.skill));
 if (r.kind === 'mastered_count') return r.tiers.filter(t => t <= new Set(outcomes.map(o => o.id)).size).length;
 if (r.kind === 'skill') return skills.has(r.skill) ? 1 : 0;
 return (r.count >= 4 ? [...skills].filter(k => k !== 'phonics').length : skills.size) >= r.count ? 1 : 0;
}

export function badgeStatuses(signals: BadgeSignal[], store: BadgeStore, studentId: string, outcomes?: CatalogOutcome[]): BadgeStatus[] {
 const active = activeSignals(signals, studentId);
 return badgeCatalog.map(badge => ({ ...statusFor(badge, active, store, studentId), reachableTiers: reachableTiers(badge, outcomes) })).map(s => ({ ...s, available: s.unlocked || s.reachableTiers > 0 }));
}
function statusFor(badge: BadgeDef, active: BadgeSignal[], store: BadgeStore, studentId: string): Omit<BadgeStatus, 'available' | 'reachableTiers'> {
  const r = badge.rule;
  if (r.kind === 'manual') {
   const award = activeAwards(store, studentId).find(a => a.badgeId === badge.id);
   return { badge, unlocked: !!award, tier: award ? 1 : 0, maxTier: 1, current: award ? 1 : 0, target: 1, xp: award ? badge.xp : 0, signalIds: [], award, unlockedAt: award?.createdAt };
  }
  let used: BadgeSignal[] = []; let current = 0; let targets: number[] = [1];
  if (r.kind === 'mastered_count') { used = active; current = active.length; targets = r.tiers; }
  if (r.kind === 'skill') { used = active.filter(s => s.skill === r.skill); current = Math.min(1, used.length); }
  if (r.kind === 'distinct_skills') {
   const first = new Map<BadgeSkill, BadgeSignal>();
   for (const s of active) if (s.skill !== 'phonics' || r.count < 4) if (!first.has(s.skill)) first.set(s.skill, s);
   used = [...first.values()]; current = r.count === 4 ? used.filter(s => s.skill !== 'phonics').length : used.length; targets = [r.count];
  }
  const tier = targets.filter(t => current >= t).length;
  const target = targets[Math.min(tier, targets.length - 1)];
  const unlockSignal = tier > 0 ? used[targets[tier - 1] - 1] ?? used.at(-1) : undefined;
  return { badge, unlocked: tier > 0, tier, maxTier: targets.length, current: Math.min(current, targets.at(-1)!), target, xp: tier * badge.xp, signalIds: used.map(s => s.id), unlockedAt: unlockSignal?.emittedAt };
}
export function unlockKey(s: BadgeStatus) { return `${s.badge.id}:${s.tier}`; }

export function totalXp(signals: BadgeSignal[], store: BadgeStore, studentId: string) {
 return activeSignals(signals, studentId).length * XP_PER_MASTERY + badgeStatuses(signals, store, studentId).reduce((sum, s) => sum + s.xp, 0);
}
export function levelFor(xp: number) {
 const level = LEVEL_XP.filter(t => xp >= t).length;
 const floor = LEVEL_XP[level - 1]; const next = LEVEL_XP[level];
 const rank = ranks.find(r => level >= r.from && level <= r.to)!;
 return { level, rank, floor, next, toNext: next === undefined ? 0 : next - xp, progress: next === undefined ? 100 : Math.round((xp - floor) / (next - floor) * 100) };
}

export function newlyUnlocked(statuses: BadgeStatus[], store: BadgeStore, studentId: string) {
 const seen = new Set(store.seen[studentId] ?? []);
 return statuses.filter(s => s.unlocked && !seen.has(unlockKey(s)));
}
export function markSeen(store: BadgeStore, studentId: string, statuses: BadgeStatus[]): BadgeStore {
 const keys = statuses.filter(s => s.unlocked).map(unlockKey);
 const prev = store.seen[studentId] ?? [];
 if (keys.every(k => prev.includes(k))) return store;
 return { ...store, seen: { ...store.seen, [studentId]: [...new Set([...prev, ...keys])] } };
}
export function grantManual(store: BadgeStore, input: { id: string; studentId: string; badgeId: string; reason: string; now?: string; grantedBy?: string }): BadgeStore {
 const badge = badgeCatalog.find(b => b.id === input.badgeId);
 if (!badge || badge.rule.kind !== 'manual') throw new Error('Huy hiệu này mở khóa tự động từ kết quả outcome, không trao tay.');
 if (input.reason.trim().length < 8) throw new Error('Vui lòng ghi lý do ít nhất 8 ký tự.');
 if (store.manual.some(a => a.id === input.id || (a.studentId === input.studentId && a.badgeId === input.badgeId && !a.revokedAt))) return store;
 return { ...store, manual: [...store.manual, { id: input.id, studentId: input.studentId, badgeId: input.badgeId, reason: input.reason.trim(), createdAt: input.now ?? new Date().toISOString(), ...(input.grantedBy ? { grantedBy: input.grantedBy } : {}) }] };
}
export function revokeManual(store: BadgeStore, awardId: string, reason: string, now = new Date().toISOString()): BadgeStore {
 const award = store.manual.find(a => a.id === awardId);
 if (!award || award.revokedAt) return store;
 if (reason.trim().length < 8) throw new Error('Lý do thu hồi cần ít nhất 8 ký tự.');
 const seen = store.seen[award.studentId]?.filter(k => k !== `${award.badgeId}:1`);
 return { ...store, manual: store.manual.map(a => a.id === awardId ? { ...a, revokedAt: now, revokeReason: reason.trim() } : a), seen: seen ? { ...store.seen, [award.studentId]: seen } : store.seen };
}
export function parseStore(raw: string | null): BadgeStore {
 if (!raw) return EMPTY_STORE;
 try {
  const v = JSON.parse(raw);
  if (v?.version === 1 && Array.isArray(v.manual) && v.seen && typeof v.seen === 'object') return { version: 1, manual: v.manual.filter((a: ManualAward) => typeof a?.id === 'string' && typeof a.studentId === 'string' && typeof a.badgeId === 'string'), seen: v.seen, log: Array.isArray(v.log) ? v.log.filter((e: BadgeEvent) => typeof e?.id === 'string' && typeof e.at === 'string') : [], held: v.held && typeof v.held === 'object' ? v.held : {} };
 } catch {}
 return EMPTY_STORE;
}

const tierKeys = (statuses: BadgeStatus[]) => statuses.filter(s => s.badge.rule.kind !== 'manual').flatMap(s => Array.from({ length: s.tier }, (_, i) => `${s.badge.id}:${i + 1}`));

// Append-only achievement log. Diffs the current signals/awards against the last reconciled snapshot,
// so corrections show up as explicit revoke/re-lock entries instead of silently disappearing.
export function reconcile(store: BadgeStore, signals: BadgeSignal[], studentId: string, now = new Date().toISOString()): BadgeStore {
 const prev = store.held[studentId] ?? { signals: [], unlocks: [] };
 const own = signals.filter(s => s.studentId === studentId && s.type === 'outcome_mastered' && s.evidenceIds.length > 0);
 const active = activeSignals(signals, studentId);
 const activeIds = active.map(s => s.id);
 const flash = own.filter(s => s.revokedAt && !prev.signals.includes(s.id) && !store.log.some(e => e.kind === 'signal_revoked' && e.ref === s.id && e.at === s.revokedAt) && !activeIds.includes(s.id) && !own.some(o => o.outcomeId === s.outcomeId && activeIds.includes(o.id)));
 const peakSignals = signals.map(s => (flash.includes(s) ? { ...s, revokedAt: undefined } : s));
 const current = badgeStatuses(signals, store, studentId);
 const peak = badgeStatuses(peakSignals, store, studentId);
 const curKeys = tierKeys(current);
 const peakKeys = tierKeys(peak);
 const lastRevoke = own.map(s => s.revokedAt).filter((t): t is string => !!t).sort().at(-1) ?? now;
 const titleOf = (id: string) => own.find(s => s.id === id)?.outcomeTitle ?? store.log.find(e => e.ref === id && e.kind === 'mastered')?.title.replace(/^Làm chủ: /, '') ?? 'outcome';
 const events: BadgeEvent[] = [];
 const add = (kind: BadgeEventKind, ref: string, at: string, title: string, detail: string, xpDelta: number) => events.push({ id: `${kind}:${studentId}:${ref}:${at}`, studentId, kind, ref, title, detail, xpDelta, at });
 for (const s of [...active, ...flash]) if (!prev.signals.includes(s.id)) add('mastered', s.id, s.emittedAt, `Làm chủ: ${s.outcomeTitle}`, `${SKILL_LABEL[s.skill]} · ${s.evidenceIds.length} bằng chứng`, XP_PER_MASTERY);
 for (const id of new Set([...prev.signals, ...flash.map(s => s.id)])) if (!activeIds.includes(id)) add('signal_revoked', id, own.find(s => s.id === id)?.revokedAt ?? now, `Thu hồi tín hiệu: ${titleOf(id)}`, 'Đánh giá được điều chỉnh, outcome không còn vững vàng.', -XP_PER_MASTERY);
 for (const key of new Set([...peakKeys, ...curKeys])) if (!prev.unlocks.includes(key)) {
  const st = (peak.find(s => key.startsWith(`${s.badge.id}:`)) ?? current.find(s => key.startsWith(`${s.badge.id}:`)))!;
  const tier = Number(key.split(':')[1]);
  add('unlocked', key, st.unlockedAt ?? now, `Mở khóa ${st.badge.name}${st.maxTier > 1 ? ` · cấp ${tier}` : ''}`, st.award ? st.award.reason : `${st.signalIds.length} tín hiệu outcome đã xác thực`, st.badge.xp);
 }
 for (const key of new Set([...prev.unlocks, ...peakKeys])) if (!curKeys.includes(key)) {
  const badge = badgeCatalog.find(b => key.startsWith(`${b.id}:`));
  if (!badge) continue;
  const award = badge.rule.kind === 'manual' ? store.manual.filter(a => a.studentId === studentId && a.badgeId === badge.id && a.revokedAt).sort((a, b) => a.revokedAt!.localeCompare(b.revokedAt!)).at(-1) : undefined;
  add('relocked', key, lastRevoke, `Khóa lại ${badge.name}${badge.rule.kind === 'mastered_count' && badge.rule.tiers.length > 1 ? ` · cấp ${key.split(':')[1]}` : ''}`, 'Tín hiệu nguồn bị thu hồi sau điều chỉnh đánh giá.', -badge.xp);
 }
 for (const a of store.manual.filter(a => a.studentId === studentId)) {
  const badge = badgeCatalog.find(b => b.id === a.badgeId);
  if (!badge) continue;
  add('unlocked', a.id, a.createdAt, `Được trao ${badge.name}`, `${a.grantedBy ?? 'Giáo viên'}: “${a.reason}”`, badge.xp);
  if (a.revokedAt) add('relocked', a.id, a.revokedAt, `Thu hồi ${badge.name}`, a.revokeReason ?? 'Giáo viên thu hồi.', -badge.xp);
 }
 const lv = levelFor(totalXp(signals, store, studentId));
 if (prev.level !== undefined && prev.level !== lv.level) {
  const from = levelFor(LEVEL_XP[prev.level - 1]);
  const up = lv.level > prev.level;
  const at = events.map(e => e.at).sort().at(-1) ?? now;
  add(up ? 'rank_up' : 'rank_down', `level:${lv.level}`, at, from.rank.key === lv.rank.key ? `${up ? 'Lên' : 'Xuống'} cấp ${lv.level}` : `${up ? 'Lên hạng' : 'Xuống hạng'} ${lv.rank.name}`, `${from.rank.name} cấp ${prev.level} → ${lv.rank.name} cấp ${lv.level}`, 0);
 }
 const known = new Set(store.log.map(e => e.id));
 const sameHeld = prev.signals.join() === activeIds.join() && prev.unlocks.join() === curKeys.join() && prev.level === lv.level;
 if (events.every(e => known.has(e.id)) && sameHeld && store.held[studentId]) return store;
 const ids = new Set(store.log.map(e => e.id));
 return { ...store, log: [...store.log, ...events.filter(e => !ids.has(e.id))], held: { ...store.held, [studentId]: { signals: activeIds, unlocks: curKeys, level: lv.level } } };
}
export function reconcileAll(store: BadgeStore, signals: BadgeSignal[], studentIds: string[], now?: string) {
 return studentIds.reduce((s, id) => reconcile(s, signals, id, now), store);
}
const KIND_ORDER: BadgeEventKind[] = ['mastered', 'signal_revoked', 'unlocked', 'relocked', 'rank_up', 'rank_down'];
export function badgeLogEntries(store: BadgeStore, studentId?: string) {
 return store.log.map((e, i) => ({ e, i })).filter(({ e }) => !studentId || e.studentId === studentId).sort((a, b) => b.e.at.localeCompare(a.e.at) || KIND_ORDER.indexOf(a.e.kind) - KIND_ORDER.indexOf(b.e.kind) || a.i - b.i).map(({ e }) => e);
}
