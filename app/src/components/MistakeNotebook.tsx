import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, BookOpen, Check, CheckCircle2, ChevronDown, Play, X } from 'lucide-react';
import type { Language, Subject } from '../types/csca';
import type { ExtractedPaper, ExtractedQuestion } from '../types/extractedQuestions';
import type { PaperAttempt, PastPaper, SourceGradeResult } from '../types/pastPapers';
import type { SourcePracticeRequest } from '../utils/sourcePractice';
import paperCatalog from '../data/pastPapers.json';

interface MistakeNotebookProps {
  attempts: PaperAttempt[];
  lang: Language;
  onReviewAttempt: (id: string) => void;
  onPracticeRequest: (request: SourcePracticeRequest) => void;
  onNavigateToPractice?: () => void;
}

interface SourceMistake {
  id: string;
  questionId: string;
  variantId: string;
  paper: PastPaper;
  lastAttemptId: string;
  selectedAnswer?: string;
  grade: SourceGradeResult;
  lastFailedAt: number;
  failures: number;
  consecutiveCorrect: number;
}

const papers = paperCatalog.papers as PastPaper[];
const subjects: Subject[] = ['Mathematics', 'Physics', 'Chemistry', 'Professional Chinese'];
const sourceKey = (variantId: string, questionId: string) => `${variantId}::${questionId}`;

export function collectMistakes(attempts: PaperAttempt[]): SourceMistake[] {
  const records = new Map<string, SourceMistake>();
  const completed = [...new Map(attempts.filter(attempt => attempt.completedAt !== null && Number.isFinite(attempt.completedAt)).map(attempt => [attempt.id, attempt])).values()].sort((a, b) => a.completedAt! - b.completedAt!);
  for (const attempt of completed) {
    const paper = papers.find(item => item.id === attempt.paperId);
    if (!paper || !paper.variants.some(variant => variant.id === attempt.variantId)) continue;
    for (const [questionId, grade] of Object.entries(attempt.grading?.results ?? {})) {
      const id = sourceKey(attempt.variantId, questionId);
      const existing = records.get(id);
      if (grade.status === 'incorrect') {
        records.set(id, { id, questionId, variantId: attempt.variantId, paper, lastAttemptId: attempt.id,
          selectedAnswer: attempt.answers[questionId], grade, lastFailedAt: attempt.completedAt!,
          failures: (existing?.failures ?? 0) + 1, consecutiveCorrect: 0 });
      } else if (grade.status === 'correct' && existing) {
        existing.consecutiveCorrect++;
      }
    }
  }
  return [...records.values()].sort((a, b) => b.lastFailedAt - a.lastFailedAt);
}

function QuestionPreview({ question, selected, correct, isZh }: { question: ExtractedQuestion; selected?: string; correct?: string; isZh: boolean }) {
  return <div className="space-y-4">
    {(question.contextText || question.contextImages?.length) && <details className="rounded-lg border border-blue-100 bg-blue-50/40 px-4 py-3"><summary className="cursor-pointer text-xs font-semibold text-blue-700">{isZh ? '阅读材料 / 共用题干' : 'Passage / shared instructions'}</summary><div className="mt-4 max-h-80 space-y-3 overflow-y-auto">{question.contextText ? <p className="whitespace-pre-wrap text-sm leading-7 text-slate-700">{question.contextText}</p> : question.contextImages?.map(image => <img key={image.url} src={image.url} width={image.width} height={image.height} alt={isZh ? '原卷共用题干' : 'Original shared context'} loading="lazy" className="h-auto max-w-full" />)}</div></details>}
    {question.stemText ? <p className="whitespace-pre-wrap text-base leading-8 text-slate-800">{question.stemText}</p> : <div className="space-y-2">{question.stemImages.map(image => <img key={image.url} src={image.url} width={image.width} height={image.height} alt={isZh ? `原卷第 ${question.printedNumber ?? question.number} 题` : `Original question ${question.printedNumber ?? question.number}`} loading="lazy" className="block h-auto max-w-full" style={{ width: image.width / 1.875 }} />)}</div>}
    {!question.optionsIncludedInStem && <div className="grid gap-2 sm:grid-cols-2">{question.options.map(option => <div key={option.letter} className={`flex items-start gap-3 rounded-lg border p-3 ${option.letter === correct ? 'border-blue-500 bg-blue-50' : option.letter === selected ? 'border-blue-200 bg-slate-50' : 'border-slate-100'}`}><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs font-semibold ${option.letter === correct ? 'bg-blue-700 text-white' : 'bg-blue-50 text-blue-700'}`}>{option.letter}</span><span className="min-w-0 flex-1">{option.text ? <span className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{option.text}</span> : option.images?.map(image => <img key={image.url} src={image.url} width={image.width} height={image.height} alt={`${isZh ? '选项' : 'Option'} ${option.letter}`} loading="lazy" className="h-auto max-w-full" />)}</span>{option.letter === correct ? <Check className="h-4 w-4 shrink-0 text-blue-700" /> : option.letter === selected ? <X className="h-4 w-4 shrink-0 text-blue-500" /> : null}</div>)}</div>}
  </div>;
}

export const MistakeNotebook: React.FC<MistakeNotebookProps> = ({ attempts, lang, onReviewAttempt, onPracticeRequest, onNavigateToPractice }) => {
  const isZh = lang === 'zh';
  const [subjectFilter, setSubjectFilter] = useState<Subject | 'All'>('All');
  const [showResolved, setShowResolved] = useState(false);
  const [sources, setSources] = useState<Record<string, ExtractedQuestion>>({});
  const [previewState, setPreviewState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const mistakes = useMemo(() => collectMistakes(attempts), [attempts]);
  const unresolved = mistakes.filter(item => item.consecutiveCorrect < 2);
  const visible = mistakes.filter(item => (showResolved ? item.consecutiveCorrect >= 2 : item.consecutiveCorrect < 2) && (subjectFilter === 'All' || item.paper.subject === subjectFilter));
  const groups = useMemo(() => {
    const grouped = new Map<string, SourceMistake[]>();
    for (const record of visible) grouped.set(record.variantId, [...(grouped.get(record.variantId) ?? []), record]);
    return [...grouped.entries()];
  }, [visible]);

  useEffect(() => {
    let active = true;
    import('../data/extractedQuestions.json').then(module => {
      if (!active) return;
      const entries = module.default.papers as ExtractedPaper[];
      setSources(Object.fromEntries(entries.flatMap(entry => entry.questions.map(question => [sourceKey(entry.variantId, question.id), question]))));
      setPreviewState('ready');
    }).catch(() => { if (active) setPreviewState('unavailable'); });
    return () => { active = false; };
  }, []);

  const retry = (records: SourceMistake[]) => {
    const first = records[0];
    if (!first) return;
    onPracticeRequest({ id: `mistake-${Date.now()}-${first.variantId}`, mode: 'mistake', subject: first.paper.subject,
      variantId: first.variantId, questionIds: records.map(record => record.questionId) });
  };

  return <div className="mx-auto max-w-5xl space-y-7 pb-16">
    <div className="border-b border-blue-100 pb-7"><p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-blue-600">{isZh ? '再练一次，多懂一点' : 'A LITTLE CLEARER, EVERY TIME'}</p><div className="flex flex-wrap items-center justify-between gap-4"><h1 className="text-3xl font-semibold tracking-tight text-blue-950 sm:text-4xl">{isZh ? '你的错题本' : 'Your mistake notebook'}</h1><span className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">{unresolved.length} {isZh ? '道待复习' : 'to revisit'}</span></div><p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-500">{isZh ? '只收录原卷练习中已核实答案的错题。连续两次答对后，题目会移至「已巩固」。' : 'Missed source questions with verified answers. Answer correctly twice in a row to move a question to Reviewed.'}</p></div>

    <div className="flex flex-wrap items-center justify-between gap-3"><div className="inline-flex rounded-lg border border-blue-100 bg-white p-1">{[{ value: false, label: isZh ? '待复习' : 'To revisit' }, { value: true, label: isZh ? '已巩固' : 'Reviewed' }].map(tab => <button key={String(tab.value)} type="button" onClick={() => setShowResolved(tab.value)} aria-pressed={showResolved === tab.value} className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors ${showResolved === tab.value ? 'bg-blue-700 text-white' : 'text-slate-500 hover:bg-blue-50'}`}>{tab.label}</button>)}</div><label className="relative"><span className="sr-only">{isZh ? '按科目筛选' : 'Filter by subject'}</span><select value={subjectFilter} onChange={event => setSubjectFilter(event.target.value as Subject | 'All')} className="appearance-none rounded-lg border border-blue-100 bg-white py-2.5 pl-3 pr-8 text-xs text-slate-600"><option value="All">{isZh ? '所有科目' : 'All subjects'}</option>{subjects.map(subject => <option key={subject} value={subject}>{subject}</option>)}</select><ChevronDown className="pointer-events-none absolute right-2.5 top-3 h-3.5 w-3.5 text-blue-500" /></label></div>

    {!visible.length ? <div className="rounded-2xl border border-blue-100 bg-white px-6 py-16 text-center"><CheckCircle2 className="mx-auto mb-4 h-9 w-9 text-blue-500" strokeWidth={1.4} /><h2 className="text-lg font-semibold text-blue-950">{showResolved ? (isZh ? '还没有已巩固的题目' : 'Room for your next breakthrough') : (isZh ? '暂时没有需要复习的错题' : 'A fresh page for your progress')}</h2><p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-500">{showResolved ? (isZh ? '将错题连续答对两次，便会出现在这里。' : 'Questions appear here after two consecutive verified correct answers.') : (isZh ? '完成原卷练习后，有核实答案的错题会自动收录。未核实的题目不会被误判为错题。' : 'Verified mistakes from completed source practice appear here. Questions without a verified key stay ungraded.')}</p>{onNavigateToPractice && <button type="button" onClick={onNavigateToPractice} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800"><BookOpen className="h-3.5 w-3.5" />{isZh ? '浏览真题' : 'Explore past papers'}</button>}</div> : groups.map(([variantId, records]) => {
      const paper = records[0].paper;
      const variant = paper.variants.find(item => item.id === variantId);
      return <section key={variantId} className="space-y-4" aria-label={`${paper.title}, ${variant?.label ?? variantId}`}><div className="flex flex-wrap items-center justify-between gap-3 pt-3"><div><h2 className="text-base font-semibold text-blue-950">{paper.title}</h2><p className="mt-1 text-xs text-slate-500">{variant?.label ?? variantId} · {records.length} {isZh ? '道题' : 'questions'}</p></div><button type="button" onClick={() => retry(records)} className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"><Play className="h-3.5 w-3.5" />{isZh ? '练习这份原卷的错题' : 'Practice this source'}</button></div>{records.map(record => {
        const question = attempts.find(attempt => attempt.id === record.lastAttemptId)?.sourceQuestions?.find(question => question.id === record.questionId) ?? sources[record.id];
        return <article key={record.id} className="overflow-hidden rounded-2xl border border-blue-100 bg-white"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-50 px-5 py-4 sm:px-6"><div className="flex flex-wrap items-center gap-2"><span className="rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">{question ? `${isZh ? '原题' : 'Question'} ${question.printedNumber ?? question.number}` : (isZh ? '原卷题目' : 'Source question')}</span><span className="text-[11px] text-slate-400">{record.failures} {isZh ? '次答错' : 'missed'} · {new Date(record.lastFailedAt).toLocaleDateString(isZh ? 'zh-CN' : 'en-GB')}</span></div><span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-blue-600">{record.consecutiveCorrect >= 2 ? <CheckCircle2 className="h-3.5 w-3.5" /> : <BookOpen className="h-3.5 w-3.5" />}{record.consecutiveCorrect >= 2 ? (isZh ? '已巩固' : 'Reviewed') : `${record.consecutiveCorrect}/2 ${isZh ? '次连续答对' : 'correct in a row'}`}</span></div><div className="space-y-5 p-5 sm:p-6">{question ? <QuestionPreview question={question} selected={record.selectedAnswer} correct={record.grade.correctAnswer} isZh={isZh} /> : <p className="text-sm text-slate-400">{previewState === 'loading' ? (isZh ? '正在加载原题…' : 'Loading original question…') : (isZh ? '在原卷练习中查看这道题。' : 'Open the source practice to view this question.')}</p>}<div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg bg-blue-50 px-4 py-3 text-xs"><span className="inline-flex items-center gap-1.5 text-slate-600"><X className="h-3.5 w-3.5 text-blue-400" />{isZh ? '你的选择：' : 'Your answer: '}{record.selectedAnswer ?? '—'}</span><span className="inline-flex items-center gap-1.5 font-semibold text-blue-800"><Check className="h-3.5 w-3.5" />{isZh ? '核实答案：' : 'Verified answer: '}{record.grade.correctAnswer ?? '—'}</span></div>{record.grade.notes && <p className="text-xs leading-relaxed text-slate-500">{record.grade.notes}</p>}<div className="flex flex-wrap items-center justify-between gap-3 border-t border-blue-50 pt-4"><button type="button" onClick={() => onReviewAttempt(record.lastAttemptId)} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-900">{isZh ? '查看原练习记录' : 'Review original attempt'}<ArrowUpRight className="h-3.5 w-3.5" /></button><button type="button" onClick={() => retry([record])} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800"><Play className="h-3.5 w-3.5" />{isZh ? '再练一次' : 'Try again'}</button></div></div></article>;
      })}</section>;
    })}
  </div>;
};
