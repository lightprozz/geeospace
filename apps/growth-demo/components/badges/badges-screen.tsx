'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog as Primitive } from 'radix-ui';
import { Check, ChevronRight, History, LockKeyhole, Sparkles, Trophy, Undo2 } from 'lucide-react';
import { Button } from '../ui/button';
import { Modal } from '../ui/dialog';
import { activeSignals, badgeCatalog, badgeStatuses, EMPTY_STORE, grantManual, levelFor, markSeen, newlyUnlocked, parseStore, ranks, RARITY_LABEL, revokeManual, SKILL_LABEL, STORE_KEY, totalXp, unlockKey, XP_PER_MASTERY } from '../../lib/badges';
import type { BadgeSignal, BadgeStatus, BadgeStore } from '../../lib/badges';
import { BadgeMedal, RankMedal } from './medals';
import './badges.css';

export type BadgeStudent = { id: string; name: string; initials: string; color: string };
const categories = ['Năng lực', 'Khám phá', 'Ghi nhận'] as const;
const NEW_MS = 3 * 24 * 3600 * 1000;
const fmt = (iso?: string) => iso ? new Date(iso).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';

export function BadgesScreen({ students, signals, selectedStudentId, onSelectStudent, onStoreChange, modeLabel = 'Dữ liệu demo cục bộ' }: { students: BadgeStudent[]; signals: BadgeSignal[]; selectedStudentId: string; onSelectStudent: (id: string) => void; onStoreChange?: (store: BadgeStore) => void; modeLabel?: string }) {
 const onChange = useRef(onStoreChange);
 useEffect(() => { onChange.current = onStoreChange; }, [onStoreChange]);
 const [store, setStore] = useState<BadgeStore>(EMPTY_STORE);
 const [ready, setReady] = useState(false);
 const [detail, setDetail] = useState<string | null>(null);
 const [reason, setReason] = useState('');
 const [error, setError] = useState('');
 const [celebrate, setCelebrate] = useState<BadgeStatus[]>([]);
 const [now] = useState(() => Date.now());
 const student = students.find(s => s.id === selectedStudentId) ?? students[0];

 useEffect(() => {
  const frame=requestAnimationFrame(()=>{
  let next = EMPTY_STORE;
  try { next = parseStore(localStorage.getItem(STORE_KEY)); } catch {}
  for (const s of students) if (!next.seen[s.id]) next = markSeen({ ...next, seen: { ...next.seen, [s.id]: [] } }, s.id, badgeStatuses(signals, next, s.id));
  setStore(next); setReady(true);
  });return()=>cancelAnimationFrame(frame);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 }, []);
 useEffect(() => { if (!ready) return; try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch {} onChange.current?.(store); }, [store, ready]);

 const statuses = useMemo(() => student ? badgeStatuses(signals, store, student.id) : [], [signals, store, student]);
 useEffect(() => { if (ready && student && !celebrate.length) { const fresh = newlyUnlocked(statuses, store, student.id); if (fresh.length) { const frame=requestAnimationFrame(()=>setCelebrate(fresh));return()=>cancelAnimationFrame(frame); } } }, [ready, statuses, store, student, celebrate.length]);
 if (!student) return null;

 const xp = totalXp(signals, store, student.id);
 const lv = levelFor(xp);
 const mastered = activeSignals(signals, student.id);
 const unlocked = statuses.filter(s => s.unlocked);
 const open = statuses.find(s => s.badge.id === detail);
 const revokedSignals = signals.filter(s => s.studentId === student.id && s.revokedAt);
 const timeline = [
  ...unlocked.map(s => ({ at: s.unlockedAt ?? '', title: `Mở khóa ${s.badge.name}${s.maxTier > 1 ? ` · cấp ${s.tier}` : ''}`, detail: s.award ? s.award.reason : `${s.signalIds.length} tín hiệu outcome đã xác thực`, tone: 'up' })),
  ...mastered.map(s => ({ at: s.emittedAt, title: `Làm chủ: ${s.outcomeTitle}`, detail: `${SKILL_LABEL[s.skill]} · +${XP_PER_MASTERY} XP · ${s.evidenceIds.length} bằng chứng`, tone: 'xp' })),
  ...revokedSignals.map(s => ({ at: s.revokedAt!, title: `Tín hiệu bị thu hồi: ${s.outcomeTitle}`, detail: 'Đánh giá được điều chỉnh; huy hiệu phụ thuộc được tính lại.', tone: 'down' })),
  ...store.manual.filter(a => a.studentId === student.id && a.revokedAt).map(a => ({ at: a.revokedAt!, title: `Thu hồi ${badgeCatalog.find(b => b.id === a.badgeId)?.name}`, detail: a.revokeReason ?? '', tone: 'down' })),
 ].filter(t => t.at).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);

 function openDetail(id: string) { setDetail(id); setReason(''); setError(''); }
 function grant() { try { setStore(markSeen(grantManual(store, { id: crypto.randomUUID(), studentId: student.id, badgeId: detail!, reason }), student.id, [])); const s = badgeStatuses(signals, grantManual(store, { id: 'preview', studentId: student.id, badgeId: detail!, reason }), student.id).find(x => x.badge.id === detail); setDetail(null); if (s) setCelebrate([s]); } catch (e) { setError((e as Error).message); } }
 function revoke(awardId: string) { try { setStore(revokeManual(store, awardId, reason)); setDetail(null); } catch (e) { setError((e as Error).message); } }
 function closeCelebration() { setStore(markSeen(store, student.id, statuses)); setCelebrate([]); }

 return <div className="gb-screen">
  <aside className="panel gb-profile">
   <div className="gb-profile-cover"><RankMedal rank={lv.rank} level={lv.level} size={104}/></div>
   <div className="gb-profile-body">
    <span className="avatar gb-avatar" style={{ background: student.color }}>{student.initials}</span>
    <label className="gb-select"><span>Hành trình của</span><select aria-label="Học sinh xem huy hiệu" value={student.id} onChange={e => onSelectStudent(e.target.value)}>{students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <div className="gb-rank-line"><strong>{lv.rank.name}</strong><span>Cấp {lv.level}</span></div>
    <div className="gb-xp"><div className="gb-xp-top"><b>{xp} XP</b><small>{lv.next === undefined ? 'Đã đạt cấp tối đa' : `còn ${lv.toNext} XP lên cấp ${lv.level + 1}`}</small></div><div className="gb-bar"><span style={{ width: `${lv.progress}%` }}/></div></div>
    <div className="gb-stats"><div><b>{mastered.length}</b><small>Outcome làm chủ</small></div><div><b>{unlocked.length}<i>/{badgeCatalog.length}</i></b><small>Huy hiệu</small></div><div><b>{Math.round(unlocked.length / badgeCatalog.length * 100)}%</b><small>Bộ sưu tập</small></div></div>
   </div>
   <div className="gb-journey"><h3>Hành trình hạng</h3><ol>{ranks.map(r => { const reached = lv.level >= r.from; const current = lv.rank.key === r.key; return <li key={r.key} className={`${reached ? 'reached' : ''} ${current ? 'current' : ''}`}><RankMedal rank={r} size={current ? 46 : 36} dim={!reached}/><span>{r.name}<small>Cấp {r.from}–{r.to}</small></span>{current && <em>Bạn ở đây</em>}</li>; })}</ol></div>
   <div className="gb-how"><Sparkles size={15}/><p><span className="gb-mode">{modeLabel}</span>XP chỉ đến từ <b>outcome làm chủ</b> (+{XP_PER_MASTERY}) và <b>huy hiệu</b>. Không ảnh hưởng điểm năng lực.</p></div>
  </aside>
  <div className="gb-main">
   {categories.map(cat => <section key={cat} className="gb-section">
    <div className="gb-section-head"><h2>{cat === 'Năng lực' ? 'Thành tựu năng lực' : cat === 'Khám phá' ? 'Thử thách khám phá' : 'Giáo viên ghi nhận'}</h2><span>{cat === 'Ghi nhận' ? 'Trao tay, có lý do và lịch sử' : 'Tự mở khóa từ kết quả outcome đã xác thực'}</span></div>
    <div className="gb-grid">{statuses.filter(s => s.badge.category === cat).map(s => {
     const fresh = s.unlocked && s.unlockedAt && now - new Date(s.unlockedAt).getTime() < NEW_MS;
     const secret = s.badge.hidden && !s.unlocked;
     return <button key={s.badge.id} className={`gb-card ${s.unlocked ? 'unlocked' : 'locked'}`} onClick={() => openDetail(s.badge.id)}>
      {fresh && <span className="gb-new">Mới</span>}
      <span className={`gb-rarity ${s.badge.rarity}`}>{RARITY_LABEL[s.badge.rarity]}</span>
      <BadgeMedal badge={s.badge} locked={!s.unlocked} tier={s.tier} size={78}/>
      <strong>{secret ? 'Huy hiệu bí ẩn' : s.badge.name}</strong>
      <small>{secret ? 'Tiếp tục khám phá để hé lộ.' : s.badge.description}</small>
      {s.badge.rule.kind === 'manual' ? <span className="gb-foot">{s.unlocked ? <><Check size={12}/> Đã ghi nhận {fmt(s.unlockedAt)}</> : 'Giáo viên trao'}</span>
       : <span className="gb-progress"><span className="gb-bar small"><span style={{ width: `${Math.min(100, s.current / s.target * 100)}%` }}/></span><em>{s.unlocked && s.tier === s.maxTier ? <><Check size={11}/> Hoàn thành</> : `${s.current}/${s.target}`}</em></span>}
      {s.maxTier > 1 && <span className="gb-tiers">{Array.from({ length: s.maxTier }, (_, i) => <i key={i} className={i < s.tier ? 'on' : ''}/>)}</span>}
     </button>;
    })}</div>
   </section>)}
   <section className="panel gb-timeline"><div className="gb-section-head"><h2><History size={16}/> Dòng thời gian thành tựu</h2><span>Mỗi huy hiệu truy vết được về tín hiệu và bằng chứng</span></div>
    {timeline.length === 0 ? <p className="gb-empty">Chưa có thành tựu. Làm chủ outcome đầu tiên để mở khóa huy hiệu.</p> : <ul>{timeline.map((t, i) => <li key={i} className={t.tone}><span/><div><strong>{t.title}</strong><small>{t.detail}</small></div><time>{fmt(t.at)}</time></li>)}</ul>}
   </section>
  </div>

  <Modal open={!!open} onOpenChange={v => { if (!v) setDetail(null); }} title={open ? (open.badge.hidden && !open.unlocked ? 'Huy hiệu bí ẩn' : open.badge.name) : ''} description={open ? `${RARITY_LABEL[open.badge.rarity]} · ${open.badge.category} · +${open.badge.xp} XP${open.maxTier > 1 ? ' mỗi cấp' : ''}` : undefined}>
   {open && <div className="gb-detail">
    <BadgeMedal badge={open.badge} locked={!open.unlocked} tier={open.tier} size={110}/>
    <p>{open.badge.hidden && !open.unlocked ? 'Điều kiện sẽ hé lộ khi em tiến gần hơn.' : open.badge.description}</p>
    {open.badge.rule.kind !== 'manual' ? <>
     <div className="gb-rule"><LockKeyhole size={15}/><span>Mở khóa tự động khi có tín hiệu <b>outcome_mastered</b> hợp lệ (đủ bằng chứng, chưa bị thu hồi). Không trao tay, không tính từ điểm tạm.</span></div>
     <h4>Tín hiệu đã đóng góp · {open.current}/{open.target}</h4>
     {open.signalIds.length === 0 ? <p className="gb-empty">Chưa có tín hiệu phù hợp.</p> : <ul className="gb-signals">{signals.filter(s => open.signalIds.includes(s.id)).map(s => <li key={s.id}><Trophy size={14}/><div><strong>{s.outcomeTitle}</strong><small>{SKILL_LABEL[s.skill]} · {s.evidenceIds.length} bằng chứng · bộ đánh giá {s.instrumentVersion} · điều kiện {s.conditionPolicyVersion}</small></div><time>{fmt(s.emittedAt)}</time></li>)}</ul>}
    </> : open.award ? <>
     <blockquote>{open.award.reason}</blockquote><p className="gb-note">Trao ngày {fmt(open.award.createdAt)}. Thu hồi sẽ trừ {open.badge.xp} XP và giữ lại lịch sử.</p>
     <label className="gb-field">Lý do thu hồi<textarea value={reason} onChange={e => setReason(e.target.value)} minLength={8} placeholder="Ví dụ: Trao nhầm học sinh…"/></label>
     {error && <p role="alert" className="error-message">{error}</p>}
     <Button variant="outline" onClick={() => revoke(open.award!.id)}><Undo2 size={15}/> Thu hồi huy hiệu</Button>
    </> : <>
     <label className="gb-field">Câu chuyện ghi nhận<textarea value={reason} onChange={e => setReason(e.target.value)} minLength={8} placeholder="Em đã làm điều gì thật đáng ghi nhận?"/></label>
     {error && <p role="alert" className="error-message">{error}</p>}
     <Button className="primary-action" onClick={grant}><Sparkles size={16}/> Trao cho {student.name} · +{open.badge.xp} XP</Button>
    </>}
   </div>}
  </Modal>

  <Primitive.Root open={celebrate.length > 0} onOpenChange={v => { if (!v) closeCelebration(); }}>
   <Primitive.Portal><Primitive.Overlay className="modal-overlay"/><Primitive.Content className="gb-unlock">
    <div className="gb-confetti" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 6) * 0.15}s`, background: ['#ffd45c', '#ff7a6b', '#7ee0b0', '#8cc0f2', '#c3b1f3'][i % 5] }}/>)}</div>
    <Primitive.Title>Mở khóa huy hiệu mới! 🎉</Primitive.Title>
    <Primitive.Description>{student.name} vừa đạt {celebrate.length > 1 ? `${celebrate.length} huy hiệu` : 'một huy hiệu'}</Primitive.Description>
    <div className="gb-unlock-list">{celebrate.slice(0, 3).map(s => <div key={unlockKey(s)} className="gb-unlock-card"><BadgeMedal badge={s.badge} tier={s.tier} size={celebrate.length > 1 ? 84 : 128}/><strong>{s.badge.name}{s.maxTier > 1 ? ` · cấp ${s.tier}` : ''}</strong><small>{s.badge.description}</small><em>+{s.badge.xp} XP</em></div>)}</div>
    <Button className="gb-continue" onClick={closeCelebration}>Tiếp tục <ChevronRight size={16}/></Button>
   </Primitive.Content></Primitive.Portal>
  </Primitive.Root>
 </div>;
}
