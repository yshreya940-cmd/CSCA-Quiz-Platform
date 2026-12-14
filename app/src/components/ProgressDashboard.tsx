import React, { useMemo, useState } from 'react';
import { ArrowUpRight, BookOpen, CheckCircle2, Clock, Download, Flame, History, Play } from 'lucide-react';
import type { Language, Subject } from '../types/csca';
import type { PaperAttempt, PastPaper } from '../types/pastPapers';
import type { SourcePracticeRequest } from '../utils/sourcePractice';
import paperCatalog from '../data/pastPapers.json';

interface ProgressDashboardProps {
  attempts: PaperAttempt[];
  lang: Language;
  onReviewAttempt: (id: string) => void;
  onPracticeRequest: (request: SourcePracticeRequest) => void;
  onNavigateToPractice?: () => void;
}

const papers = paperCatalog.papers as PastPaper[];
const subjects: Subject[] = ['Mathematics', 'Physics', 'Chemistry', 'Professional Chinese'];
const paperFor = (attempt: PaperAttempt) => papers.find(paper => paper.id === attempt.paperId);
const localDate = (value: number) => { const date = new Date(value); return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`; };

function streakDays(attempts: PaperAttempt[]) {
  const dates = new Set(attempts.filter(attempt => Object.keys(attempt.answers).length > 0).map(attempt => localDate(attempt.completedAt!)));
  const cursor = new Date();
  if (!dates.has(localDate(cursor.getTime()))) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (dates.has(localDate(cursor.getTime()))) { count++; cursor.setDate(cursor.getDate() - 1); }
  return count;
}

export const ProgressDashboard: React.FC<ProgressDashboardProps> = ({ attempts, lang, onReviewAttempt, onPracticeRequest, onNavigateToPractice }) => {
  const isZh = lang === 'zh';
  const [subjectFilter, setSubjectFilter] = useState<Subject | 'All'>('All');
  const completed = useMemo(() => [...new Map(attempts.filter(attempt => attempt.completedAt !== null && Number.isFinite(attempt.completedAt)).map(attempt => [attempt.id, attempt])).values()].sort((a, b) => b.completedAt! - a.completedAt!), [attempts]);
  const answered = completed.reduce((sum, attempt) => sum + Object.values(attempt.answers).filter(Boolean).length, 0);
  const verified = completed.reduce((sum, attempt) => sum + (attempt.grading?.summary.verified ?? 0), 0);
  const correct = completed.reduce((sum, attempt) => sum + (attempt.grading?.summary.correct ?? 0), 0);
  const accuracy = verified > 0 ? Math.round(correct / verified * 100) : null;
  const filtered = completed.filter(attempt => subjectFilter === 'All' || paperFor(attempt)?.subject === subjectFilter);
  const startPractice = () => onNavigateToPractice ? onNavigateToPractice() : onPracticeRequest({ id: `daily-${Date.now()}`, mode: 'daily', subject: 'All', count: 10, timeLimitSeconds: 900 });

  const exportProgress = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, attempts: completed }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'csca-source-practice-progress.json'; link.click(); URL.revokeObjectURL(url);
  };

  return <div className="mx-auto max-w-6xl space-y-8 pb-16">
    <div className="flex flex-wrap items-end justify-between gap-5 border-b border-blue-100 pb-7">
      <div><p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-blue-600">{isZh ? '每一步，都算数' : 'EVERY STEP COUNTS'}</p><h1 className="text-3xl font-semibold tracking-tight text-blue-950 sm:text-4xl">{isZh ? '你的学习进度' : 'Your progress'}</h1><p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-500">{isZh ? '记录原卷练习。只有核实答案后的结果，才计入正确率。' : 'A record of your original-paper practice. Accuracy uses questions with verified answers.'}</p></div>
      <button type="button" onClick={exportProgress} disabled={!completed.length} className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-4 py-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:opacity-40"><Download className="h-4 w-4" />{isZh ? '导出记录' : 'Export progress'}</button>
    </div>

    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {[
        { label: isZh ? '已作答原题' : 'Source questions answered', value: answered, icon: BookOpen, detail: isZh ? '来自已完成练习' : 'Across completed practice' },
        { label: isZh ? '核实题目正确率' : 'Verified accuracy', value: accuracy === null ? '—' : `${accuracy}%`, icon: CheckCircle2, detail: `${correct} / ${verified} ${isZh ? '道核实题目' : 'verified questions'}` },
        { label: isZh ? '已完成练习' : 'Completed sessions', value: completed.length, icon: History, detail: isZh ? '原卷与原题专项练习' : 'Papers and source question drills' },
        { label: isZh ? '连续练习' : 'Practice streak', value: `${streakDays(completed)} ${isZh ? '天' : 'days'}`, icon: Flame, detail: isZh ? '按本地日历统计' : 'Based on your local calendar' },
      ].map(metric => <div key={metric.label} className="rounded-2xl border border-blue-100 bg-white p-5"><metric.icon className="mb-5 h-5 w-5 text-blue-600" strokeWidth={1.6} /><p className="text-xs text-slate-500">{metric.label}</p><p className="mt-2 text-3xl font-semibold tracking-tight text-blue-950">{metric.value}</p><p className="mt-2 text-[11px] leading-relaxed text-slate-400">{metric.detail}</p></div>)}
    </div>

    <section className="space-y-4" aria-labelledby="subject-progress-title">
      <div className="flex items-center justify-between"><h2 id="subject-progress-title" className="text-lg font-semibold text-blue-950">{isZh ? '各科学习记录' : 'By subject'}</h2><span className="text-xs text-slate-400">{isZh ? '原题练习数据' : 'Original-question practice'}</span></div>
      <div className="grid gap-4 sm:grid-cols-2">
        {subjects.map(subject => {
          const sessions = completed.filter(attempt => paperFor(attempt)?.subject === subject);
          const total = sessions.reduce((sum, attempt) => sum + (attempt.grading?.summary.verified ?? 0), 0);
          const right = sessions.reduce((sum, attempt) => sum + (attempt.grading?.summary.correct ?? 0), 0);
          const percent = total ? Math.round(right / total * 100) : null;
          return <div key={subject} className="rounded-2xl border border-blue-100 bg-white p-5 sm:p-6"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold text-blue-950">{subject}</h3><span className="text-sm font-semibold text-blue-700">{percent === null ? '—' : `${percent}%`}</span></div><div className="my-4 h-1.5 overflow-hidden rounded-full bg-blue-50"><div className="h-full rounded-full bg-blue-600" style={{ width: `${percent ?? 0}%` }} /></div><div className="flex items-center justify-between gap-3"><p className="text-[11px] text-slate-400">{sessions.length} {isZh ? '次练习' : 'sessions'} · {total} {isZh ? '道核实题目' : 'verified questions'}</p><button type="button" onClick={() => onPracticeRequest({ id: `subject-${Date.now()}-${subject}`, mode: 'topic', subject, count: 5 })} className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900">{isZh ? '练习' : 'Practice'}<ArrowUpRight className="h-3.5 w-3.5" /></button></div></div>;
        })}
      </div>
    </section>

    <section className="overflow-hidden rounded-2xl border border-blue-100 bg-white" aria-labelledby="practice-history-title">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-50 p-5 sm:px-6"><h2 id="practice-history-title" className="text-lg font-semibold text-blue-950">{isZh ? '练习记录' : 'Practice history'}</h2><select aria-label={isZh ? '按科目筛选' : 'Filter by subject'} value={subjectFilter} onChange={event => setSubjectFilter(event.target.value as Subject | 'All')} className="rounded-lg border border-blue-100 bg-slate-50 px-3 py-2 text-xs text-slate-600"><option value="All">{isZh ? '所有科目' : 'All subjects'}</option>{subjects.map(subject => <option key={subject} value={subject}>{subject}</option>)}</select></div>
      {!filtered.length ? <div className="px-6 py-14 text-center"><History className="mx-auto mb-4 h-8 w-8 text-blue-300" strokeWidth={1.4} /><h3 className="font-semibold text-blue-950">{isZh ? '从一次练习开始' : 'Your next chapter starts here'}</h3><p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-slate-500">{isZh ? '完成一份原卷或原题专项练习后，记录会显示在这里。' : 'Complete an original paper or a source question drill to see your progress here.'}</p><button type="button" onClick={startPractice} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800"><Play className="h-3.5 w-3.5" />{isZh ? '开始练习' : 'Start practicing'}</button></div> : <div className="divide-y divide-blue-50">{filtered.map(attempt => {
        const paper = paperFor(attempt);
        const variant = paper?.variants.find(item => item.id === attempt.variantId);
        const summary = attempt.grading?.summary;
        const elapsed = Math.max(0, Math.round((attempt.completedAt! - attempt.startedAt) / 60000));
        return <div key={attempt.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-5 sm:px-6"><div className="min-w-0"><p className="text-sm font-semibold text-blue-950">{paper?.title ?? (isZh ? '原题练习' : 'Source practice')}</p><p className="mt-1 text-xs text-slate-500">{variant?.label ?? attempt.variantId}{attempt.moduleTitle ? ` · ${attempt.moduleTitle}` : ''}</p><p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-slate-400"><Clock className="h-3 w-3" />{new Date(attempt.completedAt!).toLocaleDateString(isZh ? 'zh-CN' : 'en-GB')} · {elapsed} min · {Object.values(attempt.answers).filter(Boolean).length} {isZh ? '题已作答' : 'answered'}</p></div><div className="flex items-center gap-5"><div className="text-right"><p className="text-xl font-semibold text-blue-700">{summary?.score != null ? `${summary.score}%` : '—'}</p><p className="mt-1 text-[10px] text-slate-400">{summary ? `${summary.verified}/${summary.total} ${isZh ? '题可评分' : 'verified'}` : (isZh ? '尚无核实评分' : 'No verified grade')}</p></div><button type="button" onClick={() => onReviewAttempt(attempt.id)} className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">{isZh ? '回顾' : 'Review'}</button></div></div>;
      })}</div>}
    </section>
  </div>;
};
