'use client';
import { useState } from 'react';
import type { AppwriteBackend, ConnectionStatus } from '../lib/appwrite';
import type { State } from '../lib/model';
import { Button } from './ui/button';

export function BackendConnection({backend,status,onConnect,onLocal}:{backend:AppwriteBackend|null;status:ConnectionStatus;onConnect:(state:State,status:ConnectionStatus)=>void;onLocal:()=>void}) {
 const [email,setEmail]=useState(''); const [password,setPassword]=useState('');
 const [busy,setBusy]=useState(false); const [message,setMessage]=useState('');
 async function connect(login:boolean) {
  if(!backend)return;
  setBusy(true);setMessage('');
  try {
   if(login)await backend.signIn(email,password);
   const live=await backend.status();
   if(live.kind!=='connected'){setMessage(live.kind==='unreachable'?'Không liên lạc được với Appwrite. Dữ liệu cục bộ không thay đổi.':'Máy chủ đã phản hồi. Cần đăng nhập giáo viên để tải dữ liệu.');return;}
   const state=await backend.loadState();onConnect(state,live);setPassword('');setMessage('Đã tải bản ghi từ Appwrite. Học sinh vẫn là dữ liệu lớp demo.');
  } catch(e) {setMessage(e instanceof Error?e.message:'Kết nối chưa thành công.');} finally {setBusy(false);}
 }
 if(!backend)return <p>Chưa cấu hình máy chủ. Demo hoạt động độc lập và lưu trên trình duyệt; cấu trúc TablesDB và gateway đã có trong mã nguồn.</p>;
 return <div className="backend-connection"><p>{status.kind==='connected'?`Đã xác minh tài khoản ${status.user.name||status.user.email}. Đánh giá được lưu trên Appwrite; huy hiệu trao tay vẫn là bản thử cục bộ.`:'Dữ liệu hiện lưu cục bộ. Chỉ chuyển nguồn sau khi máy chủ xác minh tài khoản và tải đủ dữ liệu.'}</p><form className="assessment-form" onSubmit={e=>{e.preventDefault();void connect(true);}}><label>Email giáo viên<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Mật khẩu<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><div className="modal-actions"><Button type="button" variant="outline" disabled={busy} onClick={()=>void connect(false)}>Kiểm tra phiên hiện tại</Button><Button disabled={busy}>{busy?'Đang kết nối…':'Đăng nhập & tải Appwrite'}</Button></div></form>{status.kind==='connected'&&<Button variant="outline" disabled={busy} onClick={async()=>{setBusy(true);try{await backend.signOut();onLocal();setMessage('Đã đăng xuất. Khôi phục bản demo cục bộ riêng biệt.');}catch{setMessage('Chưa đăng xuất được. Vẫn giữ nguồn dữ liệu hiện tại.');}finally{setBusy(false);}}}>Đăng xuất & về demo cục bộ</Button>}{message&&<p role="status" className="footnote">{message}</p>}</div>;
}
