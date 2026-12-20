import type { AppwriteBackend } from './appwrite';
import type { BadgeStore, ManualAward } from './badges';
import type { Award } from './model';

export type ManualGrantInput = { id: string; studentId: string; badgeId: string; reason: string };
export type RemoteBadgeActions = {
 grant: (input: ManualGrantInput) => Promise<ManualAward>;
 revoke: (input: { id: string; reason: string }) => Promise<ManualAward>;
};

/** Replace the remote snapshot, never merge in browser-only awards. Keep the journal/seen state. */
export function syncRemoteAwards(store: BadgeStore, awards: ManualAward[]): BadgeStore {
 const fields = ['id', 'studentId', 'badgeId', 'reason', 'createdAt', 'revokedAt', 'revokeReason', 'grantedBy'] as const;
 if (store.manual.length === awards.length && store.manual.every((a, i) => fields.every(k => a[k] === awards[i][k]))) return store;
 let seen = store.seen;
 for (const old of store.manual.filter(a => !a.revokedAt)) {
  if (awards.some(a => a.id === old.id && !a.revokedAt)) continue;
  if (seen[old.studentId]) seen = { ...seen, [old.studentId]: seen[old.studentId].filter(k => k !== `${old.badgeId}:1`) };
 }
 return { ...store, manual: awards, seen };
}

/** No optimistic XP and no local fallback: publish only a confirmed server row. */
export function createRemoteBadgeActions(backend: Pick<AppwriteBackend, 'grantBadge' | 'revokeBadge'>, onSaved: (award: Award) => void): RemoteBadgeActions {
 async function confirmed(result: Awaited<ReturnType<AppwriteBackend['grantBadge']>>) {
  if (!result.ok) throw new Error(result.code === 'network'
   ? 'Chưa nhận xác nhận từ Appwrite. Dữ liệu trên màn hình chưa thay đổi; thử lại để kiểm tra cùng yêu cầu.'
   : `Appwrite chưa xác nhận lưu: ${result.message}`);
  onSaved(result.value);
  return result.value;
 }
 return {
  grant: async input => confirmed(await backend.grantBadge(input)),
  revoke: async input => confirmed(await backend.revokeBadge(input)),
 };
}
