import React, {useEffect, useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {Search, UserRound, ChevronRight} from 'lucide-react';
import {CscaLogo} from '../components/CscaLogo';
import {apiRequest} from '../services/api';
import type {Language} from '../types/csca';

type Student = {id:string; name:string; email:string; joined:string; last_login:string|null; status:string};
type RecordData = {
  student:Student & {university:string|null; application:string|null; subjects:string[]|null};
  attempts:{id:string; title:string; started_at:string; status:string; score:number|null}[];
  total:number;
};
type DirectoryData = {students:Student[]; total:number};
const button = 'rounded-lg border border-blue-200 bg-white px-4 py-2 font-medium text-blue-800 hover:bg-blue-50 disabled:opacity-45';
const panel = 'rounded-2xl border border-blue-100 bg-white p-5 sm:p-7';

function usePage<T>(url:string, revision:number) {
  const [state,setState] = useState<{url:string;revision:number;data?:T;error?:string}>();
  useEffect(()=>{
    const controller = new AbortController();
    apiRequest<T>(url,{signal:controller.signal}).then(
      data=>{if (!controller.signal.aborted) setState({url,revision,data});},
      error=>{if (!controller.signal.aborted) setState({url,revision,error:error.message});}
    );
    return ()=>controller.abort();
  },[url,revision]);
  return state?.url===url && state.revision===revision ? state : undefined;
}

function date(value:string|null,zh:boolean) {
  return value ? new Date(value).toLocaleDateString(zh?'zh-CN':'en-GB',{year:'numeric',month:'short',day:'numeric'}) : (zh?'尚未登录':'Never signed in');
}
function statusLabel(status:string,zh:boolean) {
  const labels:Record<string,[string,string]> = {
    active:['Active','正常'],pending:['Awaiting confirmation','待验证'],revoked:['Access revoked','已停用'],
    in_progress:['In progress','进行中'],submitted:['Submitted','已提交'],expired:['Expired','已到期'],
  };
  return labels[status]?.[zh?1:0] ?? status;
}
function Pager({page,total,change,zh}:{page:number;total:number;change:(p:number)=>void;zh:boolean}) {
  const pages=Math.ceil(total/25);
  if(pages<=1) return null;
  return <nav aria-label={zh?'分页':'Pagination'} className="mt-5 flex flex-wrap items-center justify-end gap-3">
    <button className={button} disabled={page===0} onClick={()=>change(page-1)}>{zh?'上一页':'Previous'}</button>
    <span>{page+1} / {pages}</span>
    <button className={button} disabled={page+1>=pages} onClick={()=>change(page+1)}>{zh?'下一页':'Next'}</button>
  </nav>;
}
function LoadState({error,retry,zh}:{error?:string;retry:()=>void;zh:boolean}) {
  return error ? <div role="alert" className={panel}><p>{error}</p><button onClick={retry} className={button+' mt-3'}>{zh?'重试':'Try again'}</button></div>
    : <p role="status" className={panel}>{zh?'正在加载…':'Loading…'}</p>;
}

function ConfirmStudentButton({student,zh,onConfirmed}:{student:Student;zh:boolean;onConfirmed:()=>void}) {
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  if(student.status!=='pending') return null;
  async function confirmStudent(){
    if(saving) return;
    setSaving(true);setError('');
    try {
      await apiRequest('/api/admin/students/'+student.id+'/confirm',{method:'POST',body:{email:student.email}});
      onConfirmed();
    } catch(reason) {
      setError(reason instanceof Error?reason.message:(zh?'验证失败，请重试。':'Confirmation failed. Please retry.'));
    } finally {setSaving(false);}
  }
  return <div>
    <button type="button" disabled={saving} aria-label={(zh?'验证账户 ':'Confirm account for ')+student.email}
      onClick={confirmStudent} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-45">
      {saving?(zh?'正在验证…':'Confirming…'):(zh?'验证学生账户':'Confirm account')}
    </button>
    {error&&<p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
  </div>;
}

function StudentRecord({id,zh,back,removed}:{id:string;zh:boolean;back:()=>void;removed:(email:string)=>void}) {
  const [page,setPage]=useState(0),[version,refresh]=useState(0);
  const state=usePage<RecordData>('/api/admin/students/'+id+'?page='+page,version);
  const [confirm,setConfirm]=useState(false),[email,setEmail]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const data=state?.data, student=data?.student;
  async function remove(event:React.FormEvent) {
    event.preventDefault();
    if(!student || busy || email.trim().toLowerCase()!==student.email.toLowerCase())return;
    setBusy(true);setError('');
    try {await apiRequest('/api/admin/students/'+student.id,{method:'DELETE',body:{email:email.trim()}});removed(student.email);}
    catch(reason){setError(reason instanceof Error?reason.message:(zh?'删除失败':'Removal failed'));setBusy(false);}
  }
  return <>
    <button disabled={busy} className={button+' mb-5'} onClick={back}>{zh?'返回学生列表':'Back to students'}</button>
    {!student||!data ? <LoadState zh={zh} error={state?.error} retry={()=>refresh(x=>x+1)}/> : <>
      <section className={panel}>
        <h1 className="break-words text-3xl font-bold">{student.name||student.email}</h1>
        {student.name&&<p className="mt-1 break-all text-slate-600">{student.email}</p>}
        <dl className="mt-6 grid gap-5 sm:grid-cols-3">
          {[[zh?'状态':'Account status',statusLabel(student.status,zh)],[zh?'注册日期':'Registered',date(student.joined,zh)],
            [zh?'最近登录':'Last sign-in',date(student.last_login,zh)],[zh?'目标大学':'Target university',student.university],
            [zh?'申请类型':'Application type',student.application],[zh?'报考科目':'Registered subjects',student.subjects?.join(', ')]].map(([label,value])=>
            <div key={label}><dt className="text-sm text-slate-600">{label}</dt><dd className="mt-1 break-words font-medium">{value||'—'}</dd></div>)}
        </dl>
        {student.status==='pending'&&<div className="mt-5"><ConfirmStudentButton student={student} zh={zh} onConfirmed={()=>refresh(v=>v+1)}/></div>}
      </section>
      <section className={panel+' mt-5'}>
        <h2 className="text-xl font-bold">{zh?'练习记录':'Practice history'} <span className="font-normal text-slate-600">({data.total})</span></h2>
        {data.attempts.length===0&&<p className="mt-4 text-slate-600">{zh?'尚无练习记录。':'No saved practice attempts yet.'}</p>}
        {data.attempts.map(a=><div key={a.id} className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-blue-100 pt-4">
          <div><p className="font-semibold">{a.title}</p><p className="text-sm text-slate-600">{date(a.started_at,zh)}</p></div>
          <p>{statusLabel(a.status,zh)}{a.score!=null?' · '+a.score+'%':''}</p>
        </div>)}
        <Pager page={page} total={data.total} change={setPage} zh={zh}/>
      </section>
      <section className={panel+' mt-5'}>
        {!confirm ? <button className="font-semibold text-red-700 underline" onClick={()=>setConfirm(true)}>{zh?'删除学生账户':'Remove student account'}</button> :
          <form onSubmit={remove} className="max-w-xl space-y-4">
            <h2 className="text-xl font-bold">{zh?'永久删除此账户？':'Permanently remove this account?'}</h2>
            <p>{zh?'学生将无法再登录，此账户的所有练习记录也将被删除。':'The student will lose access and all practice history for this account will be deleted.'}</p>
            <label className="block">{zh?'输入邮箱以确认':'Type the email to confirm'} <strong className="break-all">{student.email}</strong>
              <input autoFocus required type="email" autoComplete="off" disabled={busy} value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 block w-full rounded-lg border border-slate-300 p-3"/>
            </label>
            {error&&<p role="alert">{error}</p>}
            <div className="flex flex-wrap gap-3"><button disabled={busy} className={button} type="button" onClick={()=>{setConfirm(false);setEmail('');setError('');}}>{zh?'取消':'Cancel'}</button>
              <button disabled={busy||email.trim().toLowerCase()!==student.email.toLowerCase()} className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-45">{zh?'永久删除':'Permanently remove'}</button></div>
          </form>}
      </section>
    </>}
  </>;
}

function Roster({zh,open}:{zh:boolean;open:(id:string)=>void}) {
  const [input,setInput]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(0),[version,refresh]=useState(0);
  const state=usePage<DirectoryData>('/api/admin/students?'+new URLSearchParams({search,page:String(page)}),version);
  const data=state?.data;
  return <>
    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{zh?'学生账户':'Student accounts'}</h1>
    <form className="my-6 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();setSearch(input.trim());setPage(0);refresh(v=>v+1);}}>
      <label className="flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-blue-200 bg-white px-4">
        <Search size={19} aria-hidden="true"/><input aria-label={zh?'搜索姓名、邮箱或学生编号':'Search by name, email or student ID'} placeholder={zh?'搜索姓名、邮箱或学生编号':'Search by name, email or student ID'} type="search" maxLength={200} value={input} onChange={e=>setInput(e.target.value)} className="min-w-0 flex-1 py-3"/>
      </label><button className={button}>{zh?'搜索':'Search'}</button>
    </form>
    {!data ? <LoadState error={state?.error} retry={()=>refresh(x=>x+1)} zh={zh}/> : <section className={panel}>
      <h2 className="mb-3 font-semibold">{data.total} {zh?'个学生账户':data.total===1?'student account':'student accounts'}</h2>
      {data.total===0&&<p className="py-4 text-slate-600">{zh?'未找到学生账户。':'No student accounts found.'}</p>}
      {data.students.map(s=><div key={s.id} className="flex flex-wrap items-center gap-3 border-t border-blue-100 py-2">
        <button onClick={()=>open(s.id)} className="grid min-w-0 flex-1 basis-96 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2 text-left hover:bg-blue-50 sm:grid-cols-[minmax(0,1fr)_10rem_10rem_auto]">
        <span className="min-w-0"><strong className="block break-words">{s.name||s.email}</strong>{s.name&&<span className="block break-all text-sm text-slate-600">{s.email}</span>}</span>
        <span className="text-sm font-medium">{statusLabel(s.status,zh)}</span>
        <span className="text-sm text-slate-600">{zh?'最近登录':'Last sign-in'}<br/>{date(s.last_login,zh)}</span>
        <ChevronRight size={18} aria-hidden="true" className="justify-self-end text-blue-700"/>
        </button>
        <ConfirmStudentButton student={s} zh={zh} onConfirmed={()=>refresh(v=>v+1)}/>
      </div>)}
      <Pager page={page} total={data.total} change={setPage} zh={zh}/>
    </section>}
  </>;
}

export function StudentDirectory({lang,onToggleLang,client}:{lang:Language;onToggleLang:()=>void;client:SupabaseClient|null}) {
  const zh=lang==='zh';
  const [id,setId]=useState<string|null>(null),[notice,setNotice]=useState('');
  return <div className="min-h-svh bg-slate-50 text-blue-950">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 bg-white px-4 py-4 sm:px-10">
      <div className="flex items-center gap-3"><CscaLogo/><div className="font-bold">CSCA PRACTICE<p className="flex items-center gap-1 text-sm font-medium text-blue-700"><UserRound size={14}/>{zh?'管理员':'Administrator'}</p></div></div>
      <div className="flex flex-wrap items-center gap-2">
        <a href="/practice" className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800">{zh?'进入练习网站':'Open practice site'}</a>
        <button className={button} onClick={onToggleLang}>{zh?'English':'中文'}</button>
        <button className={button} onClick={async()=>{const result=await client?.auth.signOut();if(result?.error)setNotice(result.error.message);}}>{zh?'退出':'Sign out'}</button></div>
    </header>
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-12">
      {notice&&<p role="status" className="mb-5 rounded-lg border border-blue-200 bg-white p-3">{notice}</p>}
      {id ? <StudentRecord key={id} id={id} zh={zh} back={()=>setId(null)} removed={email=>{setNotice((zh?'已删除账户 ':'Removed account ')+email);setId(null);}}/> :
        <Roster zh={zh} open={value=>{setNotice('');setId(value);}}/>}
    </main>
  </div>;
}
