import { BookOpen, Compass, Crown, Ear, Flame, Gem, HandHeart, Heart, Lightbulb, LockKeyhole, Mic, Music, PenLine, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { BadgeDef, BadgeIconKey, Rank } from '../../lib/badges';
import { ranks } from '../../lib/badges';

const icons: Record<BadgeIconKey, LucideIcon> = { sparkles: Sparkles, ear: Ear, mic: Mic, book: BookOpen, pen: PenLine, music: Music, compass: Compass, crown: Crown, gem: Gem, heart: Heart, bulb: Lightbulb, flame: Flame, hand: HandHeart };
export const palette: Record<string, [string, string]> = { peach: ['#f6b08f', '#d9694a'], blue: ['#8cc0f2', '#3f7fd0'], green: ['#9dd3a6', '#3f9a62'], purple: ['#c3b1f3', '#7a5bd0'], yellow: ['#ffd77a', '#e09a1f'], pink: ['#f7b3cb', '#d45f8a'] };
const HEX = '50,4 92,28 92,74 50,98 8,74 8,28';

export function BadgeMedal({ badge, locked = false, tier = 0, size = 96 }: { badge: BadgeDef; locked?: boolean; tier?: number; size?: number }) {
 const Icon = locked && badge.hidden ? LockKeyhole : icons[badge.icon];
 const [light, dark] = palette[badge.color] ?? palette.peach;
 const gid = `bm-${badge.id}`;
 return <span className={`gb-medal ${locked ? 'is-locked' : ''} rarity-${badge.rarity}`} style={{ width: size, height: size * 1.08 }} aria-hidden="true">
  <svg viewBox="0 0 100 108" width="100%" height="100%">
   <defs><linearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={light}/><stop offset="1" stopColor={dark}/></linearGradient></defs>
   {(badge.rarity === 'epic' || badge.rarity === 'legendary') && <g fill={dark} opacity=".85"><path d="M10 40 L-2 30 L2 58 L12 66Z"/><path d="M90 40 L102 30 L98 58 L88 66Z"/></g>}
   {badge.rarity === 'legendary' && <path d="M34 8 L40 -2 L50 6 L60 -2 L66 8Z" fill="#ffd45c" stroke="#d89a1d" strokeWidth="1.5"/>}
   <polygon points={HEX} fill={`url(#${gid})`} stroke="#fff" strokeWidth="4" strokeLinejoin="round"/>
   <polygon points="50,15 82,33 82,69 50,87 18,69 18,33" fill="#ffffff26" stroke="#ffffff70" strokeWidth={badge.rarity === 'common' ? 0 : 1.5} strokeDasharray={badge.rarity === 'rare' ? '3 3' : undefined}/>
   <circle cx="77" cy="20" r="2.4" fill="#fff" opacity=".8"/><circle cx="22" cy="80" r="1.6" fill="#fff" opacity=".7"/>
   {tier > 1 && <g><circle cx="80" cy="84" r="11" fill="#2f9e5b" stroke="#fff" strokeWidth="3"/><text x="80" y="88.5" textAnchor="middle" fontSize="12" fontWeight="700" fill="#fff">{tier}</text></g>}
  </svg>
  <span className="gb-medal-icon"><Icon size={size * 0.34} strokeWidth={1.8}/></span>
 </span>;
}

const rankColors: Record<string, [string, string, string]> = { seed: ['#9fe0d3', '#3b9c8c', '#2a7468'], sprout: ['#bfe59a', '#6aa84f', '#4a7f35'], leaf: ['#b9b5ff', '#6c63d9', '#4c43b0'], tree: ['#efb8ff', '#a85bc9', '#7d3b9c'], grove: ['#ffe28a', '#e2a224', '#a86d0b'] };
export function RankMedal({ rank, level, size = 88, dim = false }: { rank: Rank; level?: number; size?: number; dim?: boolean }) {
 const i = ranks.findIndex(r => r.key === rank.key);
 const [light, mid, dark] = rankColors[rank.key];
 const gid = `rk-${rank.key}-${level ?? 'x'}-${size}`;
 return <span className={`gb-rank ${dim ? 'is-dim' : ''}`} style={{ width: size, height: size }} aria-hidden="true">
  <svg viewBox="-20 -16 140 136" width="100%" height="100%">
   <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={light}/><stop offset="1" stopColor={mid}/></linearGradient></defs>
   {i >= 3 && <g fill={dark}><path d="M38 86 L30 116 L44 108 L50 118 L50 88Z"/><path d="M62 86 L70 116 L56 108 L50 118 L50 88Z"/></g>}
   {i >= 1 && <g fill={mid} stroke={dark} strokeWidth="1.5" strokeLinejoin="round"><path d={i >= 2 ? 'M12 30 L-16 12 L-8 44 L-18 52 L4 70 L12 68Z' : 'M12 36 L-6 26 L0 54 L12 64Z'}/><path d={i >= 2 ? 'M88 30 L116 12 L108 44 L118 52 L96 70 L88 68Z' : 'M88 36 L106 26 L100 54 L88 64Z'}/></g>}
   {i >= 4 && <path d="M30 6 L34 -12 L42 -2 L50 -16 L58 -2 L66 -12 L70 6Z" fill="#ffd45c" stroke={dark} strokeWidth="2" strokeLinejoin="round"/>}
   <polygon points={HEX} fill={`url(#${gid})`} stroke={dark} strokeWidth="3" strokeLinejoin="round"/>
   <polygon points="50,16 81,34 81,68 50,86 19,68 19,34" fill={dark} opacity=".25"/>
   {i >= 4 ? <path d="M50 30 L56 44 L71 45 L59 55 L63 70 L50 62 L37 70 L41 55 L29 45 L44 44Z" fill="#fff6cf"/> : <polygon points={i >= 2 ? '50,28 70,40 70,62 50,74 30,62 30,40' : '50,30 68,51 50,72 32,51'} fill="#ffffffd0"/>}
   {level !== undefined && i < 4 && <text x="50" y="57" textAnchor="middle" fontSize="16" fontWeight="800" fill={dark}>{level}</text>}
  </svg>
 </span>;
}
