export type Skill = 'Nghe' | 'Nói' | 'Đọc' | 'Viết';
export type Student = { id: string; name: string; initials: string; color: string; attendance: number; lessons: number; baseXp: number; skills: number[] };
export type Outcome = { id: string; title: string; skill: Skill; topic: string; level: string; unit: string; prompt: string; source: string; instrumentId: string; requiredLesson: string; mode: 'objective'|'teacherRubric'; items: {id:string; choices:string[]; correct:string; prompt:string}[]; minCorrect: number };
export type Assessment = { id: string; studentId: string; outcomeId: string; session: string; ratings: number[]; score: number; evidence: string; createdAt: string; supersedes?: string; responses?:string[]; formId?:'A'|'B'; instrumentVersion?:number; conditionPolicyVersion?:number };
export type Award = { id: string; studentId: string; badgeId: string; reason: string; xp: number; createdAt: string; revokedAt?: string; revokeReason?: string };
export type Activity = { id: string; studentId: string; title: string; detail: string; createdAt: string };
export type State = { version: 1; assessments: Assessment[]; awards: Award[]; activity: Activity[] };
export const EMPTY_STATE: State = { version: 1, assessments: [], awards: [], activity: [] };
export const students: Student[] = [
 {id:'stu-01',name:'Nguyễn Minh Anh',initials:'MA',color:'#f4d9cb',attendance:8,lessons:6,baseXp:340,skills:[84,76,88,65]},
 {id:'stu-02',name:'Trần Bảo Ngọc',initials:'BN',color:'#e5ddf5',attendance:7,lessons:6,baseXp:290,skills:[78,82,72,70]},
 {id:'stu-03',name:'Lê Gia Huy',initials:'GH',color:'#d7e9df',attendance:8,lessons:6,baseXp:410,skills:[92,88,85,80]},
 {id:'stu-04',name:'Phạm Khánh Linh',initials:'KL',color:'#f1e7bf',attendance:5,lessons:5,baseXp:215,skills:[65,70,68,58]},
 {id:'stu-05',name:'Đỗ Hoàng Nam',initials:'HN',color:'#d8e6f3',attendance:2,lessons:2,baseXp:120,skills:[52,48,60,45]},
 {id:'stu-06',name:'Vũ An Nhiên',initials:'AN',color:'#f2dce6',attendance:7,lessons:6,baseXp:315,skills:[85,78,82,76]},
 {id:'stu-07',name:'Bùi Đức Minh',initials:'DM',color:'#e2e6ce',attendance:6,lessons:5,baseXp:260,skills:[72,62,75,68]},
 {id:'stu-08',name:'Hoàng Hà My',initials:'HM',color:'#e7def2',attendance:8,lessons:6,baseXp:380,skills:[88,90,84,82]},
];
export const outcomes: Outcome[] = [
 {id:'M0-U2-L',instrumentId:'M0-body-parts-listening-v1',title:'Nghe và nhận diện bộ phận cơ thể',skill:'Nghe',topic:'Body parts',level:'M0',unit:'2',requiredLesson:'M0-U2-L2',mode:'objective',minCorrect:3,items:['ears','eyes','mouth','nose'].map(id=>({id,choices:['ears','eyes','mouth','nose'],correct:id,prompt:`Giáo viên đọc “${id}”; học sinh chọn ảnh tương ứng.`})),prompt:'Phát từng từ, không hiện chữ; học sinh chọn ảnh. Giáo viên nhập lại lựa chọn quan sát được. Dùng ảnh hoặc bố cục mới ở lần sau.',source:'M0 · dòng 15–18, 23–26'},
 {id:'M0-U2-S',instrumentId:'M1-school-objects-speaking-v1',title:'Nói mẫu câu về đồ dùng học tập',skill:'Nói',topic:'School objects',level:'M1',unit:'1',requiredLesson:'M1-U1-L1',mode:'teacherRubric',minCorrect:0,items:[],prompt:'Cho xem pencil, book, chair và hỏi “What is it?”. Không đọc mẫu. Quan sát em nói “It is a …”. Đổi đồ vật hoặc hình ở lần sau.',source:'M1 · các dòng It is a pencil / book / chair'},
 {id:'M0-U3-R',instrumentId:'M1-letter-t-phonics-v1',title:'Nhận diện T/t và ghép âm /t/',skill:'Đọc',topic:'Phonics',level:'M1',unit:'2',requiredLesson:'M1-U2-L4',mode:'objective',minCorrect:3,items:[{id:'uppercase',choices:['T','t'],correct:'T',prompt:'Chọn chữ T in hoa.'},{id:'lowercase',choices:['T','t'],correct:'t',prompt:'Chọn chữ t thường.'},{id:'sound',choices:['t','b','c'],correct:'t',prompt:'Nghe “turtle” và chọn chữ đầu.'}],prompt:'Chọn chữ theo chỉ dẫn hoặc sau khi nghe âm. Không tính khả năng thuộc vị trí đáp án. Cần trả lời đúng cả 3 mục.',source:'M1 · Letter T, Big T, Small t, sound /t/'},
];
export const criteria = [
 {name:'Đúng nghĩa',weight:40,descriptors:['Chưa gọi đúng đồ vật','Đúng khi có gợi ý','Gọi đúng đồ vật độc lập','Đúng với đồ vật hoặc ảnh mới']},
 {name:'Dùng mẫu câu đích',weight:35,descriptors:['Chưa nói được câu','Nói theo mẫu có hỗ trợ','Dùng It is a… độc lập','Linh hoạt với đồ vật mới']},
 {name:'Nói dễ hiểu',weight:25,descriptors:['Chưa hiểu được từ khóa','Hiểu khi có hỗ trợ','Hiểu từ khóa và câu','Rõ ràng trong tình huống mới']},
];
export const badges = [
 {id:'first',name:'Bước đầu tỏa sáng',description:'Có đánh giá hợp lệ đầu tiên.',category:'Học tập',xp:25,color:'peach',icon:'sparkles',rule:'first' as const},
 {id:'voice',name:'Tự tin cất lời',description:'Đạt vững vàng một outcome Nói qua hai buổi.',category:'Học tập',xp:80,color:'purple',icon:'mic',rule:'speaking' as const},
 {id:'explorer',name:'Nhà khám phá',description:'Đạt vững vàng ở hai kỹ năng khác nhau.',category:'Học tập',xp:100,color:'blue',icon:'compass',rule:'explorer' as const},
 {id:'kind',name:'Người bạn tuyệt vời',description:'Giáo viên ghi nhận một hành động tích cực.',category:'Ghi nhận',xp:20,color:'pink',icon:'heart',rule:'manual' as const},
 {id:'steady',name:'Bền bỉ mỗi ngày',description:'Tham gia đủ 8 buổi trong dữ liệu lớp mẫu.',category:'Chuyên cần',xp:40,color:'green',icon:'flame',rule:'attendance' as const},
 {id:'bright',name:'Ý tưởng lấp lánh',description:'Ghi nhận sự sáng tạo và tinh thần thử nghiệm.',category:'Ghi nhận',xp:30,color:'yellow',icon:'bulb',rule:'manual' as const},
];
export function score(ratings: number[]): number {
 if (ratings.length !== criteria.length || ratings.some(x=>!Number.isInteger(x)||x<1||x>4)) throw new Error('Vui lòng chọn đủ ba tiêu chí từ mức 1 đến 4.');
 return Math.round(ratings.reduce((s,r,i)=>s+r/4*criteria[i].weight,0));
}
export function canAssess(student: Student) { return student.attendance >= 3 && student.lessons >= 3; }
export function completedLessons(student: Student) { return student.lessons>=3?['M0-U2-L2','M1-U1-L1','M1-U2-L4']:['M0-U2-L1']; }
export function attemptPassed(record: Assessment) {
 const o=outcomes.find(o=>o.id===record.outcomeId);
 if(!o)return false;
 return o.mode==='objective'?record.responses?.length===o.items.length&&record.responses.filter((a,i)=>a===o.items[i].correct).length>=o.minCorrect:record.ratings.length===3&&record.ratings.every(x=>x>=3);
}
export function effectiveRecords(state: State, studentId: string, outcomeId?: string) {
 const superseded = new Set(state.assessments.map(r=>r.supersedes).filter(Boolean));
 return state.assessments.filter(r=>r.studentId===studentId && (!outcomeId||r.outcomeId===outcomeId) && !superseded.has(r.id));
}
export function mastery(state: State, studentId: string, outcomeId: string) {
 const records=effectiveRecords(state,studentId,outcomeId);
 const passed=records.filter(attemptPassed);
 const sessions=new Set(passed.map(r=>r.session));
 const forms=new Set(passed.map(r=>r.formId));
 return {records,passed:sessions.size,secure:sessions.size>=2&&forms.has('A')&&forms.has('B'),latest:records.at(-1)?.score};
}
export function skillScores(state: State, student: Student) {
 return (['Nghe','Nói','Đọc','Viết'] as Skill[]).map((skill,i)=> {
  const records=effectiveRecords(state,student.id).filter(r=>outcomes.find(o=>o.id===r.outcomeId)?.skill===skill);
  return records.length?Math.round(records.reduce((s,r)=>s+r.score,0)/records.length):student.skills[i];
 });
}
export function eligible(state: State, student: Student, badgeId: string) {
 const rule=badges.find(b=>b.id===badgeId)?.rule;
 const secure=outcomes.filter(o=>mastery(state,student.id,o.id).secure);
 return rule==='manual'||(rule==='first'&&effectiveRecords(state,student.id).length>0)||(rule==='speaking'&&secure.some(o=>o.skill==='Nói'))||(rule==='explorer'&&new Set(secure.map(o=>o.skill)).size>=2)||(rule==='attendance'&&student.attendance>=8);
}
export function xp(state: State, student: Student) { return student.baseXp+state.awards.filter(a=>a.studentId===student.id&&!a.revokedAt).reduce((s,a)=>s+a.xp,0); }
export function saveAssessment(state: State, input: Omit<Assessment,'score'|'createdAt'>): State {
 const student=students.find(s=>s.id===input.studentId);
 if (!student||!canAssess(student)) throw new Error('Chưa đủ điều kiện: cần tối thiểu 3 buổi có mặt và 3 bài đã học.');
 if (!outcomes.some(o=>o.id===input.outcomeId)||!input.session||input.evidence.trim().length<8) throw new Error('Cần outcome, buổi đánh giá và mô tả bằng chứng ít nhất 8 ký tự.');
 const instrument=outcomes.find(o=>o.id===input.outcomeId)!;
 if(!completedLessons(student).includes(instrument.requiredLesson))throw new Error('Chưa hoàn thành bài học tiên quyết.');
 if(!/^2026-\d{2}-\d{2}$/.test(input.session)||!['A','B'].includes(input.formId||''))throw new Error('Cần ngày đánh giá hợp lệ trong năm demo 2026 và phiên bản đề A/B.');
 const parsedDate=new Date(input.session+'T00:00:00Z');
 if(Number.isNaN(parsedDate.getTime())||parsedDate.toISOString().slice(0,10)!==input.session)throw new Error('Ngày đánh giá không hợp lệ.');
 if(instrument.mode==='objective'&&(input.responses?.length!==instrument.items.length||input.responses.some((r,i)=>!instrument.items[i].choices.includes(r))))throw new Error('Vui lòng nhập đủ lựa chọn học sinh đã thực hiện.');
 if (state.assessments.some(r=>r.id===input.id)) return state;
 const previous=effectiveRecords(state,input.studentId,input.outcomeId).find(r=>r.session===input.session);
 if (previous && input.supersedes!==previous.id) throw new Error('Buổi này đã có đánh giá. Chọn buổi khác hoặc tạo bản điều chỉnh.');
 if (input.supersedes && input.supersedes!==previous?.id) throw new Error('Bản ghi thay thế không hợp lệ.');
 const value=instrument.mode==='objective'?Math.round(input.responses!.filter((r,i)=>r===instrument.items[i].correct).length/instrument.items.length*100):score(input.ratings);
 const record={...input,score:value,instrumentVersion:1,conditionPolicyVersion:1,createdAt:new Date().toISOString()};
 return {...state,assessments:[...state.assessments,record],activity:[{id:input.id,studentId:student.id,title:'Ghi nhận đánh giá',detail:`${outcomes.find(o=>o.id===input.outcomeId)?.title} · ${record.score}% · ${input.session}`,createdAt:record.createdAt},...state.activity]};
}
export function grantBadge(state: State, studentId: string, badgeId: string, reason: string, id: string): State {
 const student=students.find(s=>s.id===studentId),badge=badges.find(b=>b.id===badgeId);
 if (!student||!badge||!eligible(state,student,badgeId)) throw new Error('Chưa đủ điều kiện nhận huy hiệu này.');
 if(reason.trim().length<8) throw new Error('Vui lòng ghi lý do ít nhất 8 ký tự.');
 if(state.awards.some(a=>a.studentId===studentId&&a.badgeId===badgeId&&!a.revokedAt)) return state;
 const createdAt=new Date().toISOString();
 return {...state,awards:[...state.awards,{id,studentId,badgeId,reason:reason.trim(),xp:badge.xp,createdAt}],activity:[{id,studentId,title:`Trao huy hiệu ${badge.name}`,detail:`+${badge.xp} XP · ${reason.trim()}`,createdAt},...state.activity]};
}
export function revokeBadge(state: State,id: string,reason: string): State {
 const award=state.awards.find(a=>a.id===id);
 if(!award||award.revokedAt) return state;
 if(reason.trim().length<8) throw new Error('Lý do thu hồi cần ít nhất 8 ký tự.');
 const createdAt=new Date().toISOString();
 return {...state,awards:state.awards.map(a=>a.id===id?{...a,revokedAt:createdAt,revokeReason:reason.trim()}:a),activity:[{id:`revoke-${id}`,studentId:award.studentId,title:'Thu hồi huy hiệu',detail:`−${award.xp} XP · ${reason.trim()}`,createdAt},...state.activity]};
}
export function csvCell(value: string|number) { const s=String(value); return '"'+(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"'; }
