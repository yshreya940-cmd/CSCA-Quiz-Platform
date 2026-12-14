import React, {useEffect, useRef, useState} from 'react';
import {LogIn, LogOut, UserRound, X, LoaderCircle} from 'lucide-react';
import {useAuth} from './AuthProvider';
import type {Language} from '../types/csca';
import {isStudentAdmin} from './accountAccess';
import {signInWithIdentifier} from './studentLogin';

export function AuthButton({lang}: {lang: Language}) {
  const {client,user,cloudEnabled,loading,error:connectionError} = useAuth();
  const zh = lang==='zh';
  const [open,setOpen]=useState(false);
  const [signup,setSignup]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [newPassword,setNewPassword]=useState('');
  const [confirmPassword,setConfirmPassword]=useState('');
  const dialogRef=useRef<HTMLDivElement>(null);
  const triggerRef=useRef<HTMLButtonElement>(null);
  useEffect(()=> {
    if (!open) return;
    const old=document.body.style.overflow; document.body.style.overflow='hidden';
    const focusable=()=>Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input, a[href]')||[]);
    focusable()[0]?.focus();
    const keydown=(event:KeyboardEvent)=> {
      if(event.key==='Escape'&&!busy) setOpen(false);
      if(event.key==='Tab') {
        const fields=focusable(), first=fields[0], last=fields.at(-1);
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    };
    document.addEventListener('keydown',keydown);
    return()=>{document.body.style.overflow=old;document.removeEventListener('keydown',keydown);triggerRef.current?.focus();};
  },[open,busy]);

  async function submit(event:React.FormEvent) {
    event.preventDefault(); if (!client) return;
    setBusy(true);setError('');setMessage('');
    try {
      if(signup) {
        const {data,error}=await client.auth.signUp({email:email.trim(),password,options:{emailRedirectTo:window.location.origin}});
        if(error) throw error;
        if(data.session){setOpen(false);setPassword('');}
        else setMessage(zh?'请检查邮箱并确认账户，然后登录。':'Check your email to confirm your account, then sign in.');
      } else {
        const {error}=await signInWithIdentifier(client,email,password);
        if(error) throw error;
        setOpen(false);setPassword('');
      }
    } catch(err) {setError(err instanceof Error?err.message:'Sign in failed. Please try again.');}
    finally {setBusy(false);}
  }
  async function signOut() {
    if(!client) return; setBusy(true);setError('');
    const {error}=await client.auth.signOut(); setBusy(false);
    if(error) setError(error.message);else setOpen(false);
  }
  async function changePassword(event:React.FormEvent) {
    event.preventDefault(); if(!client) return;
    setError('');setMessage('');
    if(newPassword!==confirmPassword){setError(zh?'两次输入的密码不一致。':'The new passwords do not match.');return;}
    setBusy(true);
    try {
      const {error}=await client.auth.updateUser({password:newPassword});
      if(error) throw error;
      setNewPassword('');setConfirmPassword('');setMessage(zh?'密码已更新。下次登录请使用新密码。':'Password updated. Use your new password next time you sign in.');
    } catch(err){setError(err instanceof Error?err.message:'Could not update your password. Please try again.');}
    finally{setBusy(false);}
  }
  return <>
    <button ref={triggerRef} type="button" disabled={loading} onClick={()=>{setOpen(true);setMessage('');setError('');}}
      aria-label={user?(zh?'账户':'Account'):(zh?'登录':'Sign in')}
      className="inline-flex items-center gap-2 rounded-lg border border-blue-200 px-2.5 py-2.5 text-xs font-semibold text-blue-900 transition hover:bg-blue-50 disabled:opacity-50 sm:px-3">
      {loading?<LoaderCircle size={16} className="animate-spin"/>:user?<UserRound size={16}/>:<LogIn size={16}/>}
      <span className="hidden sm:inline">{user?(zh?'账户':'Account'):(zh?'登录':'Sign in')}</span>
    </button>
    {open&&<div className="fixed inset-0 z-[100] flex items-center justify-center bg-blue-950/65 p-4" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setOpen(false);}}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="account-title" className="w-full max-w-md rounded-2xl border border-blue-100 bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-blue-600">CSCA PRACTICE</p><h2 id="account-title" className="mt-2 text-2xl font-bold text-blue-950">{user?(zh?'你的账户':'Your account'):signup?(zh?'创建账户':'Create an account'):(zh?'欢迎回来':'Welcome back')}</h2></div><button type="button" onClick={()=>setOpen(false)} disabled={busy} aria-label={zh?'关闭':'Close'} className="rounded-lg p-1.5 text-blue-700 hover:bg-blue-50"><X size={21}/></button></div>
        {user?<div className="mt-6 space-y-5"><div><p className="break-all text-sm font-semibold text-blue-950">{user.user_metadata?.full_name || user.email}</p>{user.user_metadata?.student_id&&<p className="mt-1 text-sm text-slate-600">{user.user_metadata.student_id}</p>}</div><p className="text-sm leading-6 text-slate-600">{zh?'练习记录已连接到你的账户。':'Your practice history is connected to your account.'}</p>
          {isStudentAdmin(user) && <a href="/admin/students" className="inline-flex rounded-lg border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50">
            {zh?'返回学生账户':'Back to student accounts'}
          </a>}
          <form onSubmit={changePassword} className="space-y-3 border-t border-blue-100 pt-4">
            <h3 className="text-sm font-semibold text-blue-950">{zh?'修改密码':'Change password'}</h3>
            <label className="block text-xs font-semibold text-blue-950">{zh?'新密码':'New password'}<input type="password" autoComplete="new-password" minLength={12} required value={newPassword} onChange={e=>setNewPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-blue-200 p-2.5 font-normal"/></label>
            <label className="block text-xs font-semibold text-blue-950">{zh?'确认新密码':'Confirm new password'}<input type="password" autoComplete="new-password" minLength={12} required value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-blue-200 p-2.5 font-normal"/></label>
            <p className="text-xs text-slate-500">{zh?'请使用至少12个字符。':'Use at least 12 characters.'}</p>
            <button type="submit" disabled={busy} className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-700 disabled:opacity-50">{zh?'保存新密码':'Save new password'}</button>
            {message&&<p role="status" className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">{message}</p>}
          </form>
          <button type="button" onClick={signOut} disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"><LogOut size={16}/>{zh?'退出登录':'Sign out'}</button></div>:
          !cloudEnabled?<p className="mt-5 text-sm leading-6 text-slate-600">{connectionError||(zh?'账户服务正在配置中。你仍然可以练习原始试卷。':'Account services are being configured. You can still practice the original papers.')}</p>:
          <form onSubmit={submit} className="mt-6 space-y-4">
            <p className="text-sm leading-6 text-slate-500">{zh?'登录后可在不同设备上保存练习进度。':'Sign in to save your practice across devices.'}</p>
            <label className="block text-sm font-semibold text-blue-950">{signup?(zh?'电子邮箱':'Email'):(zh?'电子邮箱或学生编号':'Email or student ID')}<input type={signup?'email':'text'} autoComplete={signup?'email':'username'} autoCapitalize="none" spellCheck={false} required value={email} onChange={e=>setEmail(e.target.value)} className="mt-1.5 w-full rounded-xl border border-blue-200 bg-white px-3 py-3 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"/></label>
            <label className="block text-sm font-semibold text-blue-950">{zh?'密码':'Password'}<input type="password" autoComplete={signup?'new-password':'current-password'} minLength={signup?8:undefined} required value={password} onChange={e=>setPassword(e.target.value)} className="mt-1.5 w-full rounded-xl border border-blue-200 bg-white px-3 py-3 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"/></label>
            {signup&&<p className="text-xs text-slate-500">{zh?'请使用至少8个字符。':'Use at least 8 characters.'}</p>}
            {message&&<p role="status" className="rounded-lg bg-blue-50 p-3 text-sm leading-6 text-blue-900">{message}</p>}
            <button type="submit" disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">{busy&&<LoaderCircle size={16} className="animate-spin"/>}{signup?(zh?'创建账户':'Create account'):(zh?'登录':'Sign in')}</button>
            <button type="button" disabled={busy} onClick={()=>{setSignup(!signup);setError('');setMessage('');}} className="w-full py-1 text-center text-sm font-semibold text-blue-700 hover:underline">{signup?(zh?'已有账户？登录':'Already have an account? Sign in'):(zh?'第一次使用？创建账户':'New here? Create an account')}</button>
          </form>}
        {error&&<p role="alert" className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">{error}</p>}
      </div>
    </div>}
  </>;
}
