import React, {useState} from 'react';
import {ArrowRight, Eye, EyeOff, LoaderCircle} from 'lucide-react';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Language} from '../types/csca';
import {CscaLogo} from '../components/CscaLogo';
import {siteImages} from '../data/siteImages';
import {signInWithIdentifier} from './studentLogin';
import {AccountPageLayout, PasswordResetRequest} from './PasswordRecoveryPage';

export function SignInPage({client,connectionError,lang,onToggleLang}: {
  client: SupabaseClient | null; connectionError: string | null; lang: Language; onToggleLang: () => void;
}) {
  const zh=lang==='zh';
  const [identifier,setIdentifier]=useState('');
  const [name,setName]=useState('');
  const [password,setPassword]=useState('');
  const [visible,setVisible]=useState(false);
  const [signup,setSignup]=useState(false);
  const [forgot,setForgot]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  async function submit(event:React.FormEvent){
    event.preventDefault();if(!client||busy)return;
    setBusy(true);setError('');setMessage('');
    try{
      if(signup){
        const result=await client.auth.signUp({email:identifier.trim(),password,options:{emailRedirectTo:window.location.origin,data:{display_name:name.trim()}}});
        if(result.error)throw result.error;
        if(!result.data.session)setMessage(zh?'请先通过邮箱中的链接确认账户，然后登录。':'Check your email to confirm your account, then sign in.');
      }else{
        const result=await signInWithIdentifier(client,identifier,password);
        if(result.error)throw result.error;
      }
    }catch(reason){setError(reason instanceof Error?reason.message:(zh?'登录失败，请重试。':'Sign-in failed. Please try again.'));}
    finally{setBusy(false);}
  }
  if(forgot)return <AccountPageLayout lang={lang} onToggleLang={onToggleLang}>
    <p className="mb-3 text-[10px] font-semibold uppercase tracking-[.2em] text-blue-600">{zh?'你的学习空间':'YOUR STUDY SPACE'}</p>
    <h1 className="mb-6 text-3xl font-bold tracking-tight sm:text-4xl">{zh?'重置密码':'Reset your password'}</h1>
    {connectionError&&<p role="alert" className="mb-5 text-sm leading-6">{connectionError}</p>}
    <PasswordResetRequest client={client} lang={lang} initialEmail={identifier} onBack={()=>setForgot(false)}/>
  </AccountPageLayout>;
  return <div className="csca-signin min-h-svh bg-blue-50/40 text-blue-950">
    <header className="flex items-center justify-between gap-4 border-b border-blue-100 bg-white px-5 py-5 sm:px-10">
      <div className="flex items-center gap-3"><CscaLogo /><div><p className="text-lg font-bold tracking-tight sm:text-xl">CSCA PRACTICE</p><p className="mt-0.5 text-[10px] font-semibold tracking-[.18em] text-blue-600">by APPLY FOR CHINA</p></div></div>
      <button onClick={onToggleLang} type="button" className="rounded-lg border border-blue-200 px-3 py-2 text-sm font-semibold text-blue-700 hover:bg-blue-50">{zh?'English':'中文'}</button>
    </header>
    <main className="mx-auto grid w-full max-w-[1600px] lg:min-h-[calc(100svh-90px)] lg:grid-cols-[1.15fr_1fr]">
      <section className="csca-signin__visual relative isolate flex min-h-64 items-end overflow-hidden bg-blue-950 px-7 py-9 sm:min-h-80 sm:px-12 lg:min-h-[680px] lg:py-16">
        <img src={siteImages.banner} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover object-[72%_center]" fetchPriority="high" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-blue-950/95 via-blue-950/20 to-transparent" />
        <div className="max-w-lg"><p className="mb-4 text-[10px] font-semibold uppercase tracking-[.2em] text-blue-200">{zh?'每一步，都算数':'YOUR NEXT CHAPTER STARTS HERE'}</p><h1 className="text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">{zh?'准备好，':'A little practice.'}<br/><em className="font-serif font-normal text-blue-200">{zh?'迈向你的未来。':'A brighter future.'}</em></h1><p className="mt-5 max-w-sm text-sm leading-7 text-blue-100">{zh?'从历年真题开始，理解每一个知识点，记录每一次进步。':'Build your confidence with original papers, clear explanations, and a learning journey of your own.'}</p></div>
      </section>
      <section className="flex items-center justify-center px-6 py-12 sm:px-12 lg:py-16" aria-labelledby="signin-title">
        <div className="w-full max-w-[390px]">
          <p className="mb-3 text-[10px] font-semibold uppercase tracking-[.2em] text-blue-600">{zh?'你的学习空间':'YOUR STUDY SPACE'}</p>
          <h2 id="signin-title" className="text-3xl font-bold tracking-tight sm:text-4xl">{signup?(zh?'创建账户':'Create an account'):(zh?'欢迎回来':'Welcome back')}</h2>
          <p className="mt-3 text-sm leading-6 text-blue-900/65">{signup?(zh?'使用电子邮箱创建你的学习账户。':'Create your study account with your email address.'):(zh?'登录后即可进入练习首页。':'Sign in to open your practice dashboard.')}</p>
          {connectionError&&<div role="alert" className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6"><p>{connectionError}</p><button type="button" onClick={()=>window.location.reload()} className="mt-2 font-semibold text-blue-700 underline">{zh?'重新连接':'Try connecting again'}</button></div>}
          <form onSubmit={submit} className="mt-8 space-y-5">
            {signup&&<label className="block text-sm font-semibold">{zh?'姓名':'Name'}<input required maxLength={120} autoComplete="name" value={name} onChange={event=>setName(event.target.value)} className="mt-2 w-full rounded-xl border border-blue-200 bg-white px-4 py-3.5 font-normal"/></label>}
            <label className="block text-sm font-semibold">{signup?(zh?'电子邮箱':'Email address'):(zh?'学生编号或电子邮箱':'Student ID or email')}<input required type={signup?'email':'text'} autoComplete="username" autoCapitalize="none" spellCheck={false} value={identifier} onChange={event=>setIdentifier(event.target.value)} className="mt-2 w-full rounded-xl border border-blue-200 bg-white px-4 py-3.5 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" /></label>
            <label className="block text-sm font-semibold">{zh?'密码':'Password'}<span className="relative mt-2 block"><input required minLength={signup?8:undefined} type={visible?'text':'password'} autoComplete={signup?'new-password':'current-password'} value={password} onChange={event=>setPassword(event.target.value)} className="w-full rounded-xl border border-blue-200 bg-white py-3.5 pl-4 pr-12 font-normal outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"/><button type="button" aria-label={visible?(zh?'隐藏密码':'Hide password'):(zh?'显示密码':'Show password')} onClick={()=>setVisible(value=>!value)} className="absolute inset-y-0 right-0 px-4 text-blue-600">{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label>
            {error&&<p role="alert" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm leading-6">{error}</p>}
            {message&&<p role="status" className="rounded-xl bg-blue-100/60 p-3 text-sm leading-6">{message}</p>}
            <button disabled={!client||busy} type="submit" className="flex w-full items-center justify-center gap-3 rounded-xl bg-blue-700 px-5 py-4 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:opacity-50">{busy?<LoaderCircle size={18} className="animate-spin"/>:<ArrowRight size={18}/>}<span>{signup?(zh?'创建账户':'Create account'):(zh?'登录并进入首页':'Sign in to dashboard')}</span></button>
            {!signup&&<button disabled={busy} type="button" onClick={()=>{setForgot(true);setError('');setMessage('');setPassword('');}} className="w-full text-center text-sm font-medium text-blue-700 underline-offset-4 hover:underline">{zh?'忘记密码？':'Forgot password?'}</button>}
            <button disabled={busy} type="button" onClick={()=>{setSignup(value=>!value);setError('');setMessage('');}} className="w-full text-center text-sm font-medium text-blue-700 underline-offset-4 hover:underline">{signup?(zh?'已有账户？登录':'Already have an account? Sign in'):(zh?'第一次使用？创建账户':'New here? Create an account')}</button>
          </form>
          <p className="mt-10 border-t border-blue-100 pt-6 text-xs leading-6 text-blue-900/50">{zh?'你的练习记录将保存在账户中。Apply for China 管理员可以查看你的资料和练习进度。':'Your practice history is saved to your account. Apply for China administrators can view your profile and practice progress.'}</p>
        </div>
      </section>
    </main>
  </div>;
}
