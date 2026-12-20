import type { State } from './model';
export function initialState(): State {
 const assessments = [
  {studentId:'stu-01',outcomeId:'M0-U2-S',ratings:[3,3,3],session:'2026-12-15',formId:'A' as const},
  {studentId:'stu-03',outcomeId:'M0-U2-L',ratings:[],responses:['ears','eyes','mouth','nose'],session:'2026-12-15',formId:'A' as const},
  {studentId:'stu-03',outcomeId:'M0-U2-L',ratings:[],responses:['ears','eyes','mouth','nose'],session:'2026-12-17',formId:'B' as const},
  {studentId:'stu-08',outcomeId:'M0-U2-S',ratings:[4,4,4],session:'2026-12-16',formId:'A' as const},
  {studentId:'stu-08',outcomeId:'M0-U2-S',ratings:[4,4,3],session:'2026-12-18',formId:'B' as const},
 ].map((r,i)=>({...r,id:`seed-${i}`,instrumentVersion:1,conditionPolicyVersion:1,score:r.ratings.length?Math.round(r.ratings.reduce((s,n,j)=>s+n/4*[40,35,25][j],0)):100,evidence:'Dữ liệu minh họa: giáo viên quan sát độc lập, sử dụng bộ tranh thay đổi thứ tự.',createdAt:`2026-12-${15+i}T09:00:00.000Z`}));
 return {version:1,assessments,awards:[{id:'seed-award',studentId:'stu-03',badgeId:'first',xp:25,reason:'Hoàn thành đánh giá đầu tiên với bằng chứng rõ ràng.',createdAt:'2026-12-17T09:30:00.000Z'}],activity:[{id:'seed-event',studentId:'stu-03',title:'Hoàn thành outcome Nghe',detail:'Nhận biết các bộ phận cơ thể · 2 buổi đạt độc lập',createdAt:'2026-12-17T09:00:00.000Z'}]};
}
