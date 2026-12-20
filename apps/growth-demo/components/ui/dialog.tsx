'use client';
import { Dialog as Primitive } from 'radix-ui';
import { X } from 'lucide-react';
export function Modal({open,onOpenChange,title,description,children}:{open:boolean;onOpenChange:(v:boolean)=>void;title:string;description?:string;children:React.ReactNode}) {
 return <Primitive.Root open={open} onOpenChange={onOpenChange}><Primitive.Portal><Primitive.Overlay className="modal-overlay"/><Primitive.Content className="modal"><div className="modal-heading"><div><Primitive.Title>{title}</Primitive.Title><Primitive.Description>{description||'Thao tác với dữ liệu demo trên trình duyệt này.'}</Primitive.Description></div><Primitive.Close aria-label="Đóng" className="icon-button"><X size={20}/></Primitive.Close></div>{children}</Primitive.Content></Primitive.Portal></Primitive.Root>;
}
