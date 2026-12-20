import { useId } from 'react';
import { BookOpen, Compass, Crown, Ear, Flame, Gem, HandHeart, Heart, Lightbulb, Mic, Music, PenLine, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { BadgeDef, BadgeIconKey, Rank } from '../../lib/badges';
import { ranks } from '../../lib/badges';
import { BADGE_COLORS, RANK_COLORS, RARITY_FRAMES } from '../../lib/design-tokens';

const icons: Record<BadgeIconKey, LucideIcon> = { sparkles: Sparkles, ear: Ear, mic: Mic, book: BookOpen, pen: PenLine, music: Music, compass: Compass, crown: Crown, gem: Gem, heart: Heart, bulb: Lightbulb, flame: Flame, hand: HandHeart };
const HEX = '50,4 92,28 92,74 50,98 8,74 8,28';
const INNER = '50,15 82,33 82,69 50,87 18,69 18,33';

export function BadgeMedal({ badge, locked = false, tier = 0, size = 96 }: { badge: BadgeDef; locked?: boolean; tier?: number; size?: number }) {
 const gid = useId();
 const compact = size < 32;
 const secret = locked && badge.hidden;
 const Icon = icons[badge.icon];
 const [light, main] = BADGE_COLORS[badge.color];
 const frame = RARITY_FRAMES[badge.rarity];
 const tiered = badge.rule.kind === 'mastered_count' && badge.rule.tiers.length > 1;
 const shine = !compact && !locked && size >= 110 && frame.wings;
 return <span className={`gb-medal ${locked ? 'is-locked' : ''} rarity-${badge.rarity} ${compact ? 'is-compact' : ''}`} style={{ width: size, height: compact ? size : size * 1.08 }} aria-hidden="true">
  <svg viewBox={compact ? '0 0 100 100' : '-12 -14 124 126'} width="100%" height="100%">
   <defs>
    <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={light}/><stop offset="1" stopColor={main}/></linearGradient>
    {shine && <clipPath id={`${gid}-clip`}><polygon points={HEX}/></clipPath>}
   </defs>
   {!compact && frame.wings && <g fill={main} opacity=".9"><path d="M10 40 L-6 28 L-1 60 L12 68Z"/><path d="M90 40 L106 28 L101 60 L88 68Z"/></g>}
   {!compact && frame.crown && <path d="M32 9 L37 -6 L44 3 L50 -9 L56 3 L63 -6 L68 9Z" fill="#ffd45c" stroke="#c48612" strokeWidth="2" strokeLinejoin="round"/>}
   <polygon points={HEX} fill={badge.rarity === 'common' ? main : `url(#${gid})`} stroke={compact ? '#fff' : frame.rim} strokeWidth={badge.rarity === 'common' ? 4 : 5} strokeLinejoin="round"/>
   {!compact && <polygon points={INNER} fill="#ffffff1f" stroke="#ffffffa0" strokeWidth={badge.rarity === 'common' ? 0 : 1.6} strokeDasharray={badge.rarity === 'rare' ? '3 3' : undefined}/>}
   {shine && <g clipPath={`url(#${gid}-clip)`}><path className="gb-medal-shine" d="M-30 -20 H-12 L34 112 H16Z" fill="#ffffff70"/></g>}
   {!compact && tiered && tier > 0 && <g><circle cx="82" cy="84" r="12" fill="#2f9e5b" stroke="#fff" strokeWidth="3"/><text x="82" y="88.5" textAnchor="middle" fontSize="13" fontWeight="800" fill="#fff">{tier}</text></g>}
  </svg>
  <span className="gb-medal-icon">{secret ? <span className="gb-secret-glyph" style={{ fontSize: size * .38 }}>?</span> : <Icon size={size * (compact ? .48 : .3)} strokeWidth={1.8}/>}</span>
 </span>;
}

function RankGlyph({ tone }: { tone: Rank['tone'] }) {
 switch (tone) {
  case 'seed': return <g><ellipse cx="50" cy="54" rx="11" ry="15" fill="#fff" transform="rotate(20 50 54)"/><path d="M47 44 Q52 52 49 62" stroke="#0002" strokeWidth="2" fill="none"/></g>;
  case 'sprout': return <g><path d="M50 72 V50" stroke="#fff" strokeWidth="5" strokeLinecap="round"/><path d="M50 52 Q32 52 32 36 Q50 36 50 52 M50 48 Q64 46 68 34 Q52 32 50 48" fill="#fff"/></g>;
  case 'leaf': return <g><path d="M32 70 Q30 34 70 32 Q72 68 32 70Z" fill="#fff"/><path d="M34 68 L64 38" stroke="#0002" strokeWidth="2.5"/></g>;
  case 'tree': return <g fill="#fff"><rect x="46" y="56" width="8" height="18" rx="2"/><circle cx="50" cy="44" r="16"/></g>;
  case 'grove': return <path d="M50 28 L56 42 L71 43 L59 53 L63 68 L50 60 L37 68 L41 53 L29 43 L44 42Z" fill="#fff6cf"/>;
 }
}

export function RankMedal({ rank, level, size = 88, dim = false }: { rank: Rank; level?: number; size?: number; dim?: boolean }) {
 const gid = useId();
 const i = ranks.findIndex(r => r.key === rank.key);
 const [light, mid, dark] = RANK_COLORS[rank.tone];
 const compact = size < 32;
 const pips = level === undefined ? 0 : Math.max(0, Math.min(2, level - rank.from + 1));
 return <span className={`gb-rank ${dim ? 'is-dim' : ''}`} style={{ width: size, height: size }} aria-hidden="true">
  <svg viewBox={compact ? '0 0 100 100' : '-20 -18 140 140'} width="100%" height="100%">
   <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={light}/><stop offset="1" stopColor={mid}/></linearGradient></defs>
   {!compact && i >= 3 && <g className="gb-rank-ribbon" fill={dark}><path d="M38 86 L30 116 L44 108 L50 118 L50 88Z"/><path d="M62 86 L70 116 L56 108 L50 118 L50 88Z"/></g>}
   {!compact && i >= 1 && <g className="gb-rank-wings" fill={mid} stroke={dark} strokeWidth="1.5" strokeLinejoin="round"><path d={i >= 2 ? 'M12 30 L-16 12 L-8 44 L-18 52 L4 70 L12 68Z' : 'M12 36 L-6 26 L0 54 L12 64Z'}/><path d={i >= 2 ? 'M88 30 L116 12 L108 44 L118 52 L96 70 L88 68Z' : 'M88 36 L106 26 L100 54 L88 64Z'}/></g>}
   {!compact && i >= 4 && <path className="gb-rank-crown" d="M30 6 L34 -12 L42 -2 L50 -16 L58 -2 L66 -12 L70 6Z" fill="#ffd45c" stroke={dark} strokeWidth="2" strokeLinejoin="round"/>}
   <polygon points={HEX} fill={i === 0 ? mid : `url(#${gid})`} stroke={i >= 4 ? '#ffd45c' : dark} strokeWidth="3" strokeLinejoin="round"/>
   {!compact && <polygon points="50,16 81,34 81,68 50,86 19,68 19,34" fill={dark} opacity=".25"/>}
   <RankGlyph tone={rank.tone}/>
   {!compact && <g className="gb-rank-pips">{[0, 1].map(n => <circle key={n} cx={43 + n * 14} cy="104" r="4" fill={n < pips ? '#fff' : '#ffffff40'} stroke={dark} strokeWidth="1"/>)}</g>}
  </svg>
 </span>;
}
