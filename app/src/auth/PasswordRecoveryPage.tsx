import React, {useEffect, useState} from 'react';
import {Eye, EyeOff, LoaderCircle} from 'lucide-react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {CscaLogo} from '../components/CscaLogo';
import {siteImages} from '../data/siteImages';
import type {Language} from '../types/csca';
import {isExpiredRecoveryError, type PasswordRecoveryStatus} from './passwordRecovery';

export function AccountPageLayout({lang, onToggleLang, children}: {lang: Language; onToggleLang: () => void; children: React.ReactNode}) {
  const zh = lang === 'zh';
  return <div className="csca-signin min-h-svh bg-blue-50/40 text-blue-950">
    <header className="flex items-center justify-between gap-4 border-b border-blue-100 bg-white px-5 py-5 sm:px-10">
      <div className="flex items-center gap-3"><CscaLogo/><div><p className="text-lg font-bold tracking-tight sm:text-xl">CSCA PRACTICE</p><p className="mt-0.5 text-[10px] font-semibold tracking-[.18em] text-blue-600">by APPLY FOR CHINA</p></div></div>
      <button onClick={onToggleLang} type="button" className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50">{zh?'English':'中文'}</button>
    </header>
    <main className="mx-auto grid w-full max-w-[1600px] lg:min-h-[calc(100svh-90px)] lg:grid-cols-[1.15fr_1fr]">
      <section className="csca-signin__visual relative isolate flex min-h-64 items-end overflow-hidden bg-blue-950 px-7 py-9 sm:min-h-80 sm:px-12 lg:min-h-[680px] lg:py-16">
        <img src={siteImages.banner} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover object-[72%_center]" fetchPriority="high"/>
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-blue-950/95 via-blue-950/20 to-transparent"/>
        <div className="max-w-lg"><p className="mb-4 text-[10px] font-semibold uppercase tracking-[.2em] text-blue-200">{zh?'每一步，都算数':'YOUR NEXT CHAPTER STARTS HERE'}</p><h1 className="text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">{zh?'准备好，':'A little practice.'}<br/><em className="font-serif font-normal text-blue-200">{zh?'迈向你的未来。':'A brighter future.'}</em></h1><p className="mt-5 max-w-sm text-sm leading-7 text-blue-100">{zh?'从历年真题开始，理解每一个知识点，记录每一次进步。':'Build your confidence with original papers, clear explanations, and a learning journey of your own.'}</p></div>
      </section>
      <section className="flex items-center justify-center px-6 py-12 sm:px-12 lg:py-16"><div className="w-full max-w-[390px]">{children}</div></section>
    </main>
  </div>;
}

const inputStyle = 'mt-2 w-full rounded-xl border border-blue-200 bg-white px-4 py-3.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';
const submitStyle = 'flex w-full items-center justify-center gap-3 rounded-xl bg-blue-700 px-5 py-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50';

export function PasswordResetRequest({client, lang, initialEmail = '', onBack}: {client: SupabaseClient | null; lang: Language; initialEmail?: string; onBack?: () => void}) {
  const zh = lang === 'zh';
  const [email, setEmail] = useState(initialEmail.includes('@') ? initialEmail : '');
  const [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [error, setError] = useState('');
  const [retryAt, setRetryAt] = useState(0), [now, setNow] = useState(Date.now());
  const remaining = Math.max(0, Math.ceil((retryAt - now) / 1000));
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setInterval(() => {const time=Date.now(); setNow(time); if(time>=retryAt)setRetryAt(0);}, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!client || busy || Date.now() < retryAt) return;
    setError(''); setSent(false);
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {setError(zh?'请输入注册账户时使用的电子邮箱。':'Enter the email address used to register your account.'); return;}
    setBusy(true);
    try {
      const {error: reason} = await client.auth.resetPasswordForEmail(address, {redirectTo: `${window.location.origin}/reset-password`});
      if (reason) throw reason;
      setSent(true); setRetryAt(Date.now() + 60_000); setNow(Date.now());
    } catch (reason) {
      const status = (reason as {status?: number})?.status;
      if (status === 429) {setRetryAt(Date.now() + 60_000); setNow(Date.now());}
      setError(status === 429
        ? (zh?'请求过于频繁，请稍后再试。':'Too many requests. Please wait a minute before trying again.')
        : (zh?'无法发送重置邮件，请稍后重试。':'The reset email could not be sent. Please try again.'));
    } finally {setBusy(false);}
  }
  return <form onSubmit={submit} className="space-y-5">
    <p className="text-sm leading-6 text-blue-900/65">{zh?'输入注册邮箱，我们将发送密码重置链接。':'Enter your registered email address to request a password reset link.'}</p>
    <label className="block text-sm font-semibold">{zh?'电子邮箱':'Email address'}<input required type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} value={email} onChange={event=>setEmail(event.target.value)} className={inputStyle}/></label>
    {sent&&<p role="status" className="rounded-xl bg-blue-100/60 p-3 text-sm leading-6">{zh?'如果此邮箱对应一个账户，你将收到密码重置邮件。请同时检查垃圾邮件文件夹。':'If an account exists for this email, you will receive a password reset link. Check your spam folder too.'}</p>}
    {error&&<p role="alert" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm leading-6">{error}</p>}
    <button disabled={!client || busy || remaining > 0} type="submit" className={submitStyle}>{busy&&<LoaderCircle size={18} className="animate-spin"/>}<span>{remaining > 0?(zh?`${remaining}秒后可重新发送`:`Resend in ${remaining}s`):(zh?'发送重置链接':'Send reset link')}</span></button>
    {onBack&&<button disabled={busy} type="button" onClick={onBack} className="w-full text-center text-sm font-medium text-blue-700 hover:underline">{zh?'返回登录':'Back to sign in'}</button>}
  </form>;
}

export function PasswordRecoveryPage({client, status, lang, onToggleLang, onComplete, onInvalid, onExit, connectionError}: {
  client: SupabaseClient | null; status: PasswordRecoveryStatus; lang: Language; onToggleLang: () => void;
  onComplete?: () => void; onInvalid?: () => void; onExit?: () => void; connectionError?: string | null;
}) {
  const zh = lang === 'zh';
  const [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [expired, setExpired] = useState(false), [complete, setComplete] = useState(false);
  const invalid = status === 'invalid' || expired;
  const done = status === 'complete' || complete;
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (!client || busy || status !== 'ready' || invalid || done) return;
    setError('');
    if (password.length < 8) {setError(zh?'请使用至少8个字符。':'Use at least 8 characters.'); return;}
    if (password !== confirmation) {setError(zh?'两次输入的密码不一致。':'The new passwords do not match.'); return;}
    setBusy(true);
    try {
      const {error: reason} = await client.auth.updateUser({password});
      if (reason) throw reason;
      setPassword(''); setConfirmation(''); setComplete(true); onComplete?.();
    } catch (reason) {
      if (isExpiredRecoveryError(reason)) {setExpired(true); onInvalid?.();}
      else setError(reason instanceof Error ? reason.message : (zh?'无法更新密码，请重试。':'Could not update your password. Please try again.'));
    } finally {setBusy(false);}
  }
  const title = done?(zh?'密码已更新':'Password updated'):invalid?(zh?'重置链接已失效':'Reset link unavailable'):(zh?'设置新密码':'Set a new password');
  return <AccountPageLayout lang={lang} onToggleLang={onToggleLang}>
    <p className="mb-3 text-[10px] font-semibold uppercase tracking-[.2em] text-blue-600">{zh?'你的学习空间':'YOUR STUDY SPACE'}</p>
    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
    {connectionError&&<p role="alert" className="mt-5 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm leading-6">{connectionError}</p>}
    {done?<div className="mt-6 space-y-5"><p role="status" className="text-sm leading-6 text-blue-900/65">{zh?'新密码已保存。下次登录时请使用新密码。':'Your new password has been saved. Use it next time you sign in.'}</p><button type="button" onClick={onExit} className={submitStyle}>{zh?'继续':'Continue'}</button></div>:
      invalid?<div className="mt-6 space-y-5"><p role="alert" className="text-sm leading-6 text-blue-900/65">{zh?'此链接已过期、已使用或无效。请申请新的密码重置链接。':'This link has expired, has already been used, or is invalid. Request a new password reset link.'}</p><PasswordResetRequest client={client} lang={lang} onBack={onExit}/></div>:
      <form onSubmit={submit} className="mt-6 space-y-5">
        <p className="text-sm leading-6 text-blue-900/65">{zh?'请使用至少8个字符的新密码。':'Choose a new password with at least 8 characters.'}</p>
        {[{label:zh?'新密码':'New password',value:password,onChange:setPassword},{label:zh?'确认新密码':'Confirm new password',value:confirmation,onChange:setConfirmation}].map((field,index)=><label key={index} className="block text-sm font-semibold">{field.label}<span className="relative block"><input required minLength={8} type={visible?'text':'password'} autoComplete="new-password" value={field.value} onChange={event=>field.onChange(event.target.value)} className={`${inputStyle} pr-12`}/>{index===0&&<button type="button" aria-label={visible?(zh?'隐藏密码':'Hide passwords'):(zh?'显示密码':'Show passwords')} onClick={()=>setVisible(value=>!value)} className="absolute inset-y-0 right-0 mt-2 px-4 text-blue-600">{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button>}</span></label>)}
        {error&&<p role="alert" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm leading-6">{error}</p>}
        <button disabled={!client || busy || status !== 'ready'} type="submit" className={submitStyle}>{busy&&<LoaderCircle size={18} className="animate-spin"/>}{zh?'保存新密码':'Save new password'}</button>
      </form>}
  </AccountPageLayout>;
}
