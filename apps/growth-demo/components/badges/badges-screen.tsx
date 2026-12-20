'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog as Primitive } from 'radix-ui';
import { ArrowDown, ArrowUp, Check, ChevronRight, History, LockKeyhole, Sparkles, Trophy, Undo2 } from 'lucide-react';
import { Button } from '../ui/button';
import { Modal } from '../ui/dialog';
import { activeSignals, badgeLogEntries, badgeStatuses, reconcileAll, EMPTY_STORE, grantManual, levelFor, markSeen, newlyUnlocked, parseStore, ranks, LEVEL_XP, RARITY_LABEL, revokeManual, SKILL_LABEL, STORE_KEY, totalXp, unlockKey, XP_PER_MASTERY } from '../../lib/badges';
import type { BadgeSignal, BadgeStatus, BadgeStore, CatalogOutcome } from '../../lib/badges';
import { syncRemoteAwards } from '../../lib/remote-badges';
import type { RemoteBadgeActions } from '../../lib/remote-badges';
import type { ManualAward } from '../../lib/badges';
import { RARITY_FRAMES } from '../../lib/design-tokens';
import { BadgeMedal, RankMedal } from './medals';
import './badges.css';

export type BadgeStudent = { id: string; name: string; initials: string; color: string };
const categories = ['Năng lực', 'Khám phá', 'Ghi nhận'] as const;
const NEW_MS = 3 * 24 * 3600 * 1000;
const fmt = (iso?: string) => iso ? new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';

export function BadgesScreen({ students, signals, selectedStudentId, onSelectStudent, onStoreChange, modeLabel = 'Dữ liệu demo cục bộ', outcomes, canManage = true, actorName = 'Giáo viên', persist = true, initialStore = EMPTY_STORE, remoteActions, remoteAwards }: { students: BadgeStudent[]; signals: BadgeSignal[]; selectedStudentId: string; onSelectStudent: (id: string) => void; onStoreChange?: (store: BadgeStore) => void; modeLabel?: string; outcomes?: CatalogOutcome[]; canManage?: boolean; actorName?: string; persist?: boolean; initialStore?: BadgeStore; remoteActions?: RemoteBadgeActions; remoteAwards?: ManualAward[] }) {
 const onChange = useRef(onStoreChange);
 useEffect(() => { onChange.current = onStoreChange; }, [onStoreChange]);
 const [store, setStore] = useState<BadgeStore>(EMPTY_STORE);
 const [ready, setReady] = useState(false);
 const [detail, setDetail] = useState<string | null>(null);
 const [reason, setReason] = useState('');
 const [error, setError] = useState('');
 const [celebrate, setCelebrate] = useState<BadgeStatus[]>([]);
 const [confirming, setConfirming] = useState(false);
 const [limit, setLimit] = useState(8);
 const [awardTo, setAwardTo] = useState('');
 const [pending, setPending] = useState(false);
 const grantRequest = useRef<{ key: string; id: string } | null>(null);
 const [now] = useState(() => Date.now());
 const student = students.find(s => s.id === selectedStudentId) ?? students[0];

 useEffect(() => {
  const frame=requestAnimationFrame(()=>{
  let next = remoteAwards ? syncRemoteAwards(initialStore, remoteAwards) : initialStore;
  if (persist) try { next = parseStore(localStorage.getItem(STORE_KEY)); } catch {}
  for (const s of students) if (!next.seen[s.id]) next = markSeen({ ...next, seen: { ...next.seen, [s.id]: [`rank:${levelFor(totalXp(signals, next, s.id)).level}`] } }, s.id, badgeStatuses(signals, next, s.id));
  setStore(next); setReady(true);
  });return()=>cancelAnimationFrame(frame);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);
 useEffect(() => { if (!ready) return; if (persist) try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch {} onChange.current?.(store); }, [store, ready, persist]);

 const statuses = useMemo(() => student ? badgeStatuses(signals, store, student.id, outcomes) : [], [signals, store, student, outcomes]);
 useEffect(() => { if (!ready) return; let next = remoteAwards ? syncRemoteAwards(store, remoteAwards) : store; next = reconcileAll(next, signals, students.map(s => s.id)); for (const st of students) if (!(next.seen[st.id] ?? []).some(k => k.startsWith('rank:'))) next = { ...next, seen: { ...next.seen, [st.id]: [...(next.seen[st.id] ?? []), `rank:${levelFor(totalXp(signals, next, st.id)).level}`] } }; if (next !== store) { const frame = requestAnimationFrame(() => setStore(next)); return () => cancelAnimationFrame(frame); } }, [ready, store, signals, students, remoteAwards]);
 useEffect(() => { if (ready && student && !celebrate.length) { const fresh = newlyUnlocked(statuses, store, student.id); if (fresh.length) { const frame=requestAnimationFrame(()=>setCelebrate(fresh));return()=>cancelAnimationFrame(frame); } } }, [ready, statuses, store, student, celebrate.length]);
 if (!student) return null;

 const xp = totalXp(signals, store, student.id);
 const lv = levelFor(xp);
 const mastered = activeSignals(signals, student.id);
 const unlocked = statuses.filter(s => s.unlocked);
 const open = statuses.find(s => s.badge.id === detail);
 const available = statuses.filter(s => s.available);
 const log = badgeLogEntries(store, student.id);
 const timeline = log.slice(0, limit).map(e => ({ id: e.id, at: e.at, title: e.title, detail: e.xpDelta ? `${e.detail} · ${e.xpDelta > 0 ? '+' : '−'}${Math.abs(e.xpDelta)} XP` : e.detail, tone: e.kind === 'mastered' ? 'xp' : e.kind === 'unlocked' ? 'up' : e.kind === 'rank_up' ? 'rank' : e.kind === 'rank_down' ? 'rank down' : 'down' }));
 const seenRank = Math.max(0, ...(store.seen[student.id] ?? []).filter(k => k.startsWith('rank:')).map(k => Number(k.slice(5))));
 const rankUp = seenRank > 0 && lv.level > seenRank ? { from: levelFor(LEVEL_XP[seenRank - 1]), to: lv } : null;
 const history = open ? store.manual.filter(a => a.studentId === student.id && a.badgeId === open.badge.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : [];
 const recipient = students.find(s => s.id === awardTo) ?? student;
 const recipientHas = !!open && store.manual.some(a => a.studentId === recipient.id && a.badgeId === open.badge.id && !a.revokedAt);
 const secretOpen = !!open && !!open.badge.hidden && !open.unlocked;

 function openDetail(id: string) { setDetail(id); setReason(''); setError(''); setConfirming(false); setAwardTo(''); }
 async function grant() {
  if (pending) return;
  const to = awardTo || student.id;
  const key = JSON.stringify([to, detail, reason.trim()]);
  if (grantRequest.current?.key !== key) grantRequest.current = { key, id: crypto.randomUUID() };
  const input = { id: grantRequest.current.id, studentId: to, badgeId: detail!, reason };
  setPending(true); setError('');
  try {
   let next: BadgeStore;
   if (remoteActions) {
    const award = await remoteActions.grant(input);
    next = syncRemoteAwards(store, [...store.manual.filter(a => a.id !== award.id), award]);
   } else next = grantManual(store, { ...input, grantedBy: actorName });
   setStore(markSeen(next, to, []));
   const unlocked = badgeStatuses(signals, next, to).find(x => x.badge.id === detail);
   grantRequest.current = null; setDetail(null);
   if (to !== student.id) onSelectStudent(to);
   if (unlocked) setCelebrate([unlocked]);
  } catch (e) { setError((e as Error).message); } finally { setPending(false); }
 }
 async function revoke(awardId: string) {
  if (pending) return;
  if (!confirming) { if (reason.trim().length < 8) { setError('Lý do thu hồi cần ít nhất 8 ký tự.'); return; } setError(''); setConfirming(true); return; }
  setPending(true); setError('');
  try {
   if (remoteActions) {
    const award = await remoteActions.revoke({ id: awardId, reason });
    setStore(syncRemoteAwards(store, store.manual.map(a => a.id === award.id ? award : a)));
   } else setStore(revokeManual(store, awardId, reason));
   setDetail(null);
  } catch (e) { setError((e as Error).message); } finally { setPending(false); }
 }
 function closeCelebration() { const marked = markSeen(store, student.id, statuses); const ranks = (marked.seen[student.id] ?? []).filter(k => !k.startsWith('rank:')); setStore({ ...marked, seen: { ...marked.seen, [student.id]: [...ranks, `rank:${lv.level}`] } }); setCelebrate([]); }

 return <div className="gb-screen">
  <aside className="panel gb-profile">
   <div className="gb-profile-cover"><RankMedal rank={lv.rank} level={lv.level} size={104}/></div>
   <div className="gb-profile-body">
    <span className="avatar gb-avatar" style={{ background: student.color }}>{student.initials}</span>
    <label className="gb-select"><span>Hành trình của</span><select aria-label="Học sinh xem huy hiệu" value={student.id} onChange={e => onSelectStudent(e.target.value)}>{students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <div className="gb-rank-line"><strong>{lv.rank.name}</strong><span>Cấp {lv.level}</span></div>
    <div className="gb-xp"><div className="gb-xp-top"><b>{xp} XP</b><small>{lv.next === undefined ? 'Đã đạt cấp tối đa' : `còn ${lv.toNext} XP lên cấp ${lv.level + 1}`}</small></div><div className="gb-bar"><span style={{ width: `${lv.progress}%` }}/></div></div>
    <div className="gb-stats"><div><b>{mastered.length}</b><small>Outcome làm chủ</small></div><div><b>{unlocked.length}<i>/{available.length}</i></b><small>Huy hiệu</small></div><div><b>{available.length ? Math.round(unlocked.length / available.length * 100) : 0}%</b><small>Bộ sưu tập</small></div></div>
   </div>
   <div className="gb-journey"><h3>Hành trình hạng của riêng em</h3><p className="gb-journey-note">Hạng đo tiến bộ của chính em theo XP, không xếp hạng hay so sánh với bạn cùng lớp. Hai chấm là hai cấp trong mỗi hạng.</p><ol>{ranks.map((r, i) => { const reached = lv.level >= r.from; const current = lv.rank.key === r.key; return <li key={r.key} className={`${reached ? 'reached' : ''} ${current ? 'current' : ''}`}><RankMedal rank={r} size={36 + i * 4} level={current ? lv.level : reached ? r.to : undefined} dim={!reached}/><span>{r.name}<small>Cấp {r.from}–{r.to}</small></span>{current && <em>Bạn ở đây</em>}</li>; })}</ol></div>
   <div className="gb-how"><Sparkles size={15}/><p><span className="gb-mode">{modeLabel}</span>XP chỉ đến từ <b>outcome làm chủ</b> (+{XP_PER_MASTERY}) và <b>huy hiệu</b>. Không ảnh hưởng điểm năng lực.</p></div>
  </aside>
  <div className="gb-main">
   {xp === 0 && unlocked.length === 0 && <div className="panel gb-start"><Sparkles size={18}/><div><strong>{student.name} đang ở vạch xuất phát</strong><p>Huy hiệu đầu tiên mở khi em đạt cùng một outcome ở 2 buổi đánh giá khác ngày.{canManage ? ' Thầy cô cũng có thể trao một huy hiệu ghi nhận bên dưới.' : ''}</p></div></div>}
   {categories.map(cat => <section key={cat} className="gb-section">
    <div className="gb-section-head"><h2>{cat === 'Năng lực' ? 'Thành tựu năng lực' : cat === 'Khám phá' ? 'Thử thách khám phá' : 'Giáo viên ghi nhận'}</h2><span>{cat === 'Ghi nhận' ? 'Trao tay, có lý do và lịch sử' : 'Tự mở khóa từ kết quả outcome đã xác thực'}</span></div>
    <div className="gb-grid">{statuses.filter(s => s.badge.category === cat).map(s => {
     const fresh = s.unlocked && s.unlockedAt && now - new Date(s.unlockedAt).getTime() < NEW_MS;
     const secret = s.badge.hidden && !s.unlocked;
     const label = secret ? `Huy hiệu bí ẩn, ${RARITY_LABEL[s.badge.rarity]}, chưa mở` : `${s.badge.name}, ${RARITY_LABEL[s.badge.rarity]}, ${!s.available ? 'chưa có outcome trong chương trình' : s.unlocked ? `đã mở${s.maxTier > 1 ? ` cấp ${s.tier}/${s.maxTier}` : ''}` : s.current > 0 ? `đang tiến ${s.current}/${s.target}` : 'chưa mở'}`;
     return <button key={s.badge.id} aria-label={label} className={`gb-card ${s.unlocked ? 'unlocked' : 'locked'} ${s.available ? '' : 'unavailable'}`} onClick={() => openDetail(s.badge.id)}>
      {fresh && <span className="gb-new">Mới</span>}
      <span className="gb-card-meta"><span className={`gb-rarity ${s.badge.rarity}`} style={{ color: RARITY_FRAMES[s.badge.rarity].label }}>{RARITY_LABEL[s.badge.rarity]}</span>{!secret && <span className="gb-card-xp">+{s.badge.xp} XP{s.maxTier > 1 ? ' / cấp' : ''}</span>}</span>
      <BadgeMedal badge={s.badge} locked={!s.unlocked} tier={s.tier} size={78}/>
      <strong>{secret ? 'Huy hiệu bí ẩn' : s.badge.name}</strong>
      <small>{secret ? 'Tiếp tục khám phá để hé lộ.' : s.badge.description}</small>
      {!s.available ? <span className="gb-foot">Chưa có outcome phù hợp trong chương trình</span> : secret ? <span className="gb-foot">???</span> : s.badge.rule.kind === 'manual' ? <span className="gb-foot">{s.unlocked ? <><Check size={12}/> Đã ghi nhận {fmt(s.unlockedAt)}</> : 'Giáo viên trao'}</span>
       : <span className="gb-progress"><span className="gb-bar small"><span style={{ width: `${Math.min(100, s.current / s.target * 100)}%` }}/></span><em>{s.unlocked && s.tier === s.maxTier ? <><Check size={11}/> Hoàn thành</> : `${s.current}/${s.target}`}</em></span>}
      {s.maxTier > 1 && !secret && <span className="gb-tiers">{Array.from({ length: s.maxTier }, (_, i) => <i key={i} className={i < s.tier ? 'on' : i >= s.reachableTiers ? 'off' : ''} title={i >= s.reachableTiers ? 'Cần thêm outcome trong chương trình' : undefined}/>)}</span>}
     </button>;
    })}</div>
   </section>)}
   <section className="panel gb-timeline"><div className="gb-section-head"><h2><History size={16}/> Dòng thời gian thành tựu</h2><span>Ghi thêm, không xóa · mỗi dòng kèm ±XP</span></div>
    {timeline.length === 0 ? <p className="gb-empty">Chưa có thành tựu. Làm chủ outcome đầu tiên để mở khóa huy hiệu.</p> : <><ul>{timeline.map(t => <li key={t.id} className={t.tone}><span>{t.tone.startsWith('rank') ? (t.tone === 'rank' ? <ArrowUp size={10}/> : <ArrowDown size={10}/>) : null}</span><div><strong>{t.title}</strong><small>{t.detail}</small></div><time>{fmt(t.at)}</time></li>)}</ul>{log.length > limit && <Button variant="outline" className="gb-more" onClick={() => setLimit(l => l + 10)}>Xem thêm {Math.min(10, log.length - limit)} mục</Button>}</>}
   </section>
  </div>

  <Modal open={!!open} onOpenChange={v => { if (!v && !pending) setDetail(null); }} title={open ? (open.badge.hidden && !open.unlocked ? 'Huy hiệu bí ẩn' : open.badge.name) : ''} description={open ? (secretOpen ? `${RARITY_LABEL[open.badge.rarity]} · Bí ẩn` : `${RARITY_LABEL[open.badge.rarity]} · ${open.badge.category} · +${open.badge.xp} XP${open.maxTier > 1 ? ' mỗi cấp' : ''}`) : undefined}>
   {open && <div className="gb-detail" aria-busy={pending}>
    <BadgeMedal badge={open.badge} locked={!open.unlocked} tier={open.tier} size={128}/>
    <p>{open.badge.hidden && !open.unlocked ? 'Điều kiện sẽ hé lộ khi em tiến gần hơn.' : open.badge.description}</p>
    {secretOpen ? <div className="gb-rule"><LockKeyhole size={15}/><span>Huy hiệu này là bất ngờ. Cứ tiếp tục học, em sẽ biết khi nhận được.</span></div> : open.badge.rule.kind !== 'manual' ? <>
     <div className="gb-rule"><LockKeyhole size={15}/><span>Tự động mở khi em <b>làm chủ</b> một mục tiêu học tập: đạt ở 2 buổi đánh giá khác ngày, có bài làm làm bằng chứng. Điểm một bài lẻ không được tính, và thầy cô không trao tay huy hiệu này.</span></div>
     <h4>Mục tiêu đã làm chủ · {open.current}/{open.target}</h4>
     {open.signalIds.length === 0 ? <p className="gb-empty">Chưa có mục tiêu nào được tính.</p> : <ul className="gb-signals">{signals.filter(s => open.signalIds.includes(s.id)).map(s => <li key={s.id} title={`${s.id} · bộ đánh giá ${s.instrumentVersion} · điều kiện ${s.conditionPolicyVersion}`}><Trophy size={14}/><div><strong>{s.outcomeTitle}</strong><small>Kỹ năng {SKILL_LABEL[s.skill]} · {s.evidenceIds.length} bài làm làm bằng chứng</small></div><time>{fmt(s.emittedAt)}</time></li>)}</ul>}
    </> : <>
     {history.length > 0 && <><h4>Lịch sử ghi nhận</h4><ul className="gb-signals gb-history">{history.flatMap(a => [...(a.revokedAt ? [<li key={`${a.id}-r`} className="revoked"><Undo2 size={14}/><div><strong>Thu hồi · −{open.badge.xp} XP</strong><small>{a.revokeReason}</small></div><time>{fmt(a.revokedAt)}</time></li>] : []), <li key={a.id}><Sparkles size={14}/><div><strong>{a.grantedBy ?? 'Giáo viên'} trao · +{open.badge.xp} XP</strong><small>“{a.reason}”</small></div><time>{fmt(a.createdAt)}</time></li>])}</ul></>}
     {!canManage ? (!open.award && <p className="gb-note">Thầy cô sẽ trao huy hiệu này khi em có khoảnh khắc đáng ghi nhận.</p>) : open.award ? <>
     <p className="gb-note">Thu hồi sẽ trừ {open.badge.xp} XP. Lịch sử trao và thu hồi vẫn được giữ.</p>
     <label className="gb-field">Lý do thu hồi<textarea disabled={pending} value={reason} onChange={e => { setReason(e.target.value); setConfirming(false); }} minLength={8} placeholder="Ví dụ: Trao nhầm học sinh…"/><small className={`gb-count ${reason.trim().length >= 8 ? 'ok' : ''}`}>{reason.trim().length}/8 ký tự tối thiểu</small></label>
     {error && <p role="alert" className="error-message">{error}</p>}
     {confirming ? <div className="gb-confirm"><span>Thu hồi “{open.badge.name}” của {student.name}?</span><Button variant="outline" disabled={pending} onClick={() => setConfirming(false)}>Hủy</Button><Button disabled={pending} className="primary-action" onClick={() => revoke(open.award!.id)}><Undo2 size={15}/> {pending?'Đang chờ Appwrite…':'Xác nhận thu hồi'}</Button></div> : <Button variant="outline" disabled={pending || reason.trim().length < 8} onClick={() => revoke(open.award!.id)}><Undo2 size={15}/> Thu hồi huy hiệu</Button>}
    </> : <>
     <label className="gb-field">Trao cho học sinh<select disabled={pending} aria-label="Học sinh nhận huy hiệu" value={recipient.id} onChange={e => { setAwardTo(e.target.value); setError(''); }}>{students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
     {recipientHas && <p className="gb-note">{recipient.name} đang giữ huy hiệu này. Chọn học sinh khác hoặc mở hồ sơ của em để thu hồi.</p>}
     <label className="gb-field">Câu chuyện ghi nhận<textarea disabled={pending} value={reason} onChange={e => setReason(e.target.value)} minLength={8} placeholder="Em đã làm điều gì thật đáng ghi nhận?"/><small className={`gb-count ${reason.trim().length >= 8 ? 'ok' : ''}`}>{reason.trim().length}/8 ký tự tối thiểu</small></label>
     {error && <p role="alert" className="error-message">{error}</p>}
     <Button className="primary-action" disabled={pending || reason.trim().length < 8 || recipientHas} onClick={grant}><Sparkles size={16}/> {pending?'Đang chờ Appwrite…':`Trao cho ${recipient.name} · +${open.badge.xp} XP`}</Button>
    </>}
    {open.badge.rule.kind === 'manual' && remoteActions && <p className="gb-note" role="status">{pending?'Đang lưu trên Appwrite; XP chỉ đổi sau khi máy chủ xác nhận.':'Ghi nhận và thu hồi được lưu trên Appwrite, giữ lại sau khi tải lại trang.'}</p>}
    </>}
   </div>}
  </Modal>

  <Primitive.Root open={celebrate.length > 0} onOpenChange={v => { if (!v) closeCelebration(); }}>
   <Primitive.Portal><Primitive.Overlay className="modal-overlay"/><Primitive.Content className="gb-unlock">
    <div className="gb-confetti" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 6) * 0.15}s`, background: ['#ffd45c', '#ff7a6b', '#7ee0b0', '#8cc0f2', '#c3b1f3'][i % 5] }}/>)}</div>
    <Primitive.Title>Mở khóa huy hiệu mới! 🎉</Primitive.Title>
    <Primitive.Description>{student.name} vừa đạt {celebrate.length > 1 ? `${celebrate.length} huy hiệu` : 'một huy hiệu'}</Primitive.Description>
    <div className="gb-unlock-list">{celebrate.slice(0, 3).map(s => <div key={unlockKey(s)} className="gb-unlock-card"><BadgeMedal badge={s.badge} tier={s.tier} size={celebrate.length > 1 ? 84 : 128}/><strong>{s.badge.name}{s.maxTier > 1 ? ` · cấp ${s.tier}` : ''}</strong><small>{s.badge.description}</small><em>+{s.badge.xp} XP</em></div>)}</div>
    {rankUp && <div className="gb-rankup"><RankMedal rank={rankUp.to.rank} level={rankUp.to.level} size={56}/><div><strong>{rankUp.from.rank.key === rankUp.to.rank.key ? `Lên cấp ${rankUp.to.level}!` : `Lên hạng ${rankUp.to.rank.name}!`}</strong><small>{rankUp.from.rank.name} cấp {rankUp.from.level} → {rankUp.to.rank.name} cấp {rankUp.to.level} · {xp} XP</small></div></div>}
    <Button className="gb-continue" onClick={closeCelebration}>Tiếp tục <ChevronRight size={16}/></Button>
   </Primitive.Content></Primitive.Portal>
  </Primitive.Root>
 </div>;
}
