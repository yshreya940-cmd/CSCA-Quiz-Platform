import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, ChevronRight, Clock3, Download, FileText, Search, X } from 'lucide-react';
import catalog from '../data/pastPapers.json';
import type { Language, Subject } from '../types/csca';
import type { PaperAttempt, PaperDocument, PastPaper } from '../types/pastPapers';
import { formatTime, remainingSeconds } from '../utils/pastPaperPractice';
import { PaperQuestionPractice } from './PaperQuestionPractice';
import extractionData from '../data/extractedQuestions.json';
import type { ExtractedPaper, VerifiedAnswer } from '../types/extractedQuestions';
import { PracticeDialog } from './PracticeDialog';
import { extractionAvailability } from '../utils/extractionAvailability';
import { questionsForAttempt, selectSourcePractice } from '../utils/sourcePractice';
import type { CreateSourceAttemptInput, SourcePracticeRequest } from '../utils/sourcePractice';

const papers = (catalog.papers as PastPaper[]).filter(paper => paper.variants.length > 0);
const extractedByVariant = new Map((extractionData.papers as ExtractedPaper[]).map(entry => [entry.variantId, entry]));
const questionsFor = (variant: PaperDocument) => extractedByVariant.get(variant.id)?.questions ?? [];
const subjects: Subject[] = ['Mathematics', 'Physics', 'Chemistry', 'Professional Chinese'];
const subjectZh: Record<Subject, string> = { Mathematics: '数学', Physics: '物理', Chemistry: '化学', 'Professional Chinese': '专业中文' };
const languageName = (doc: PaperDocument) => doc.language === 'en' ? 'English' : doc.language === 'zh' ? '中文' : 'English + 中文';

function defaultVariant(paper: PastPaper, lang: Language) {
  const available = paper.variants.filter(doc => !doc.practiceUnavailable);
  const variants = available.length ? available : paper.variants;
  return variants.find(doc => doc.language === lang && !doc.containsSolutions) ??
    variants.find(doc => doc.language === lang) ??
    variants.find(doc => doc.language === 'bilingual') ??
    variants.find(doc => !doc.containsSolutions) ?? variants[0];
}

interface PastPapersProps {
  lang: Language;
  attempts: PaperAttempt[];
  loading?: boolean;
  error?: string | null;
  practiceRequest?: SourcePracticeRequest | null;
  reviewAttemptId?: string | null;
  onCreateAttempt: (input: CreateSourceAttemptInput) => Promise<PaperAttempt>;
  onUpdateAttempt: (id: string, patch: Partial<PaperAttempt>) => void;
  onFinishAttempt: (id: string) => Promise<unknown>;
}

export function PastPapers({ lang, attempts, loading, error, practiceRequest, reviewAttemptId,
  onCreateAttempt, onUpdateAttempt, onFinishAttempt }: PastPapersProps) {
  const isZh = lang === 'zh';
  const [subject, setSubject] = useState('All');
  const [session, setSession] = useState('All');
  const [search, setSearch] = useState('');
  const [variantIds, setVariantIds] = useState<Record<string, string>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [setup, setSetup] = useState<{ paper: PastPaper; variant: PaperDocument } | null>(null);
  const [finishPrompt, setFinishPrompt] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const handledRequest = useRef<string | null>(null);
  const handledReview = useRef<string | null>(null);
  const startingRequest = useRef(false);
  const finishing = useRef<string | null>(null);
  const hydratedReview = useRef<string | null>(null);
  const focusedReview = useRef<string | null>(null);

  const active = attempts.find(item => item.id === activeId);
  const paper = active && papers.find(item => item.id === active.paperId);
  const variant = paper?.variants.find(item => item.id === active?.variantId);
  const extractedQuestions = active && variant ? questionsForAttempt(active, extractedByVariant.get(variant.id)) : [];
  const numbers = extractedQuestions.map(question => question.id);
  const selectedId = active && numbers.includes(active.selectedQuestion) ? active.selectedQuestion : numbers[0];
  const secondsLeft = active?.deadline ? remainingSeconds(active.deadline, now) : null;

  useEffect(() => {
    if (reviewAttemptId && handledReview.current !== reviewAttemptId && attempts.some(attempt => attempt.id === reviewAttemptId)) {
      handledReview.current = reviewAttemptId;
      setActiveId(reviewAttemptId);
    }
  }, [reviewAttemptId, attempts]);

  useEffect(() => {
    if (!practiceRequest || loading || startingRequest.current || handledRequest.current === practiceRequest.id) return;
    const selection = selectSourcePractice(practiceRequest, papers, extractionData.papers as ExtractedPaper[], lang);
    handledRequest.current = practiceRequest.id;
    if (!selection) {
      setRequestError(isZh ? '没有可核实且符合此选择的原题，请选择其他原始试卷。' : 'No verified source questions match this selection. Choose another original paper.');
      return;
    }
    startingRequest.current = true;
    setBusy(true);
    setRequestError(null);
    onCreateAttempt({ ...selection, mode: practiceRequest.mode,
      moduleTitle: practiceRequest.moduleTitle,
      timeLimitSeconds: practiceRequest.timeLimitSeconds ?? (practiceRequest.mode === 'daily' ? 900 : 0),
    }).then(attempt => { setActiveId(attempt.id); setNow(Date.now()); })
      .catch(reason => setRequestError(reason instanceof Error ? reason.message : 'Could not start this source practice.'))
      .finally(() => { startingRequest.current = false; setBusy(false); });
  }, [practiceRequest, loading, lang, onCreateAttempt]);

  useEffect(() => {
    if (!active || active.completedAt) return;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [active?.id, active?.completedAt]);

  async function finishAttempt(id: string) {
    if (finishing.current === id) return;
    finishing.current = id;
    setRequestError(null);
    setBusy(true);
    try { await onFinishAttempt(id); setFinishPrompt(false); }
    catch (reason) { setRequestError(reason instanceof Error ? reason.message : 'Could not finish this source practice.'); }
    finally { finishing.current = null; setBusy(false); }
  }

  useEffect(() => {
    // Guest answers are saved before the grading request completes. Open their
    // review immediately, even when grading needs a later network retry.
    if (active?.completedAt != null) setFinishPrompt(false);
  }, [active?.id, active?.completedAt]);

  useEffect(() => {
    if (!active || active.completedAt || !active.deadline || now < active.deadline) return;
    void finishAttempt(active.id);
  }, [active?.id, active?.completedAt, active?.deadline, now]);

  useEffect(() => {
    if (!active?.completedAt || active.grading || hydratedReview.current === active.id) return;
    hydratedReview.current = active.id;
    void finishAttempt(active.id);
  }, [active?.id, active?.completedAt, active?.grading]);

  useEffect(() => {
    if (!active?.completedAt || !active.grading || focusedReview.current === active.id) return;
    focusedReview.current = active.id;
    const firstMistake = extractedQuestions.find(question => active.grading?.results[question.id]?.status === 'incorrect');
    if (firstMistake) onUpdateAttempt(active.id, { selectedQuestion: firstMistake.id });
  }, [active?.id, active?.completedAt, active?.grading, onUpdateAttempt]);

  function updateAttempt(patch: Partial<PaperAttempt>) {
    if (activeId) onUpdateAttempt(activeId, patch);
  }

  function openAttempt(id: string) {
    const attempt = attempts.find(item => item.id === id);
    const source = papers.find(item => item.id === attempt?.paperId);
    const document = source?.variants.find(item => item.id === attempt?.variantId);
    if (!source || !document || !extractionAvailability(source, document, extractedByVariant.get(document.id)).ready) return;
    setNow(Date.now()); setActiveId(id); setFinishPrompt(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function startAttempt(timed: boolean) {
    if (!setup || busy || loading || !extractionAvailability(setup.paper, setup.variant, extractedByVariant.get(setup.variant.id)).ready) return;
    setBusy(true); setRequestError(null);
    try {
      const attempt = await onCreateAttempt({ ...setup, questions: questionsFor(setup.variant), mode: 'mock',
        timeLimitSeconds: timed ? setup.paper.durationMinutes * 60 : 0 });
      setSetup(null); setNow(Date.now()); setActiveId(attempt.id); setFinishPrompt(false);
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch (reason) { setRequestError(reason instanceof Error ? reason.message : 'Could not start this paper.'); }
    finally { setBusy(false); }
  }

  const storageError = error || requestError;
  const sessions = useMemo(() => [...new Set(papers.map(item => item.session))], []);
  const filtered = papers.filter(item => (subject === 'All' || item.subject === subject) &&
    (session === 'All' || item.session === session) &&
    `${item.title} ${item.session} ${item.subject} ${item.track ?? ''} ${subjectZh[item.subject]}`.toLowerCase().includes(search.toLowerCase()));
  const validAttempts = attempts.filter(item => papers.some(p => p.id === item.paperId && p.variants.some(v => v.id === item.variantId && extractionAvailability(p, v, extractedByVariant.get(v.id)).ready)));

  if (active && paper && variant && extractionAvailability(paper, variant, extractedByVariant.get(variant.id)).ready) {
    const answered = numbers.filter(number => active.answers[number]).length;
    const finished = Boolean(active.completedAt);
    const key: Record<string, VerifiedAnswer> = Object.fromEntries(Object.entries(active.grading?.results ?? {})
      .filter(([id, result]) => result.correctAnswer && extractedQuestions.some(question => question.id === id && question.options.some(option => option.letter === result.correctAnswer)))
      .map(([id, result]) => [id, { answer: result.correctAnswer!, source: result.source ?? '', notes: result.notes }]));
    const verifiedNumbers = numbers.filter(id => key[id]);
    const correct = verifiedNumbers.filter(id => active.answers[id] === key[id].answer).length;
    const exportAnswers = () => {
      const blob = new Blob([JSON.stringify({ paper: paper.title, document: variant.filename, ...active }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement('a');
      link.href = url; link.download = `${paper.id}-answers.json`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return (
      <div className="space-y-5 pb-8">
        <button onClick={() => setActiveId(null)} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-blue-700">
          <ArrowLeft size={16} /> {isZh ? '返回历年真题' : 'All past papers'}
        </button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-blue-700">{paper.session} · {languageName(variant)}</p>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{isZh ? subjectZh[paper.subject] : paper.subject}{paper.track ? ` · ${paper.track === 'STEM' ? (isZh ? '理科' : 'STEM') : (isZh ? '文科' : 'Humanities')}` : ''}</h1>
            <p className="mt-1 text-sm text-slate-500">{active.mode && active.mode !== 'mock' ? (isZh ? '原始试卷选题 · 保留原题号' : 'Source paper selection · Original printed labels') : (isZh ? '原始试卷 · 题目与顺序保持原样' : 'Original paper · Original questions and order')}</p><p className="mt-2 break-words text-xs text-slate-400">{variant.filename}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold ${secondsLeft !== null && secondsLeft < 300 && !finished ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-slate-200 bg-white text-slate-700'}`}>
              {finished ? <CheckCircle2 size={17} /> : <Clock3 size={17} />}
              {finished ? (isZh ? '已完成' : 'Completed') : secondsLeft !== null ? <span className="font-mono tabular-nums">{formatTime(secondsLeft)}</span> : (isZh ? '不限时练习' : 'Untimed practice')}
            </div>
            {!finished && <button onClick={() => setFinishPrompt(true)} className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">{isZh ? '完成练习' : 'Finish practice'}</button>}
          </div>
        </div>
        {storageError && <p role="alert" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{storageError}</p>}
        {active.moduleTitle && <p className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm leading-relaxed text-blue-950">{isZh ? `所提供的原卷尚无经核实的专题标签。你选择了“${active.moduleTitle}”，本次练习使用本科目的原卷题目。` : `The supplied papers have no verified topic tags for “${active.moduleTitle}”. This practice uses original questions from the selected subject.`}</p>}
        {(paper.notes || variant.notes) && (
          <details className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs leading-relaxed text-slate-500">
            <summary className="cursor-pointer font-semibold">{isZh ? '原始资料说明' : 'Source notes'}</summary>
            {paper.notes && <p className="mt-2">{paper.notes}</p>}
            {variant.notes && variant.notes !== paper.notes && <p className="mt-2">{variant.notes}</p>}
          </details>
        )}
        {finished && (
          <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="font-semibold text-blue-950">{isZh ? '练习已保存' : 'Practice saved'}</h2><p className="mt-1 text-sm text-blue-900">{answered}/{numbers.length} {isZh ? '题已作答。下方可查看评分和错题解析。' : 'answered. Review your answers and mistake explanations below.'}</p></div>
              <button onClick={() => { setSetup({ paper, variant }); setActiveId(null); }} className="rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-semibold text-blue-900">{isZh ? '再次练习' : 'Practice again'}</button>
            </div>
            {verifiedNumbers.length > 0 && <p className="mt-3 text-sm font-semibold text-blue-950">{correct}/{verifiedNumbers.length} {isZh ? '道有核实答案的题目正确' : 'correct against verified supplied keys'}{verifiedNumbers.length < numbers.length ? ` · ${numbers.length - verifiedNumbers.length} ${isZh ? '题未评分' : 'questions ungraded'}` : ''}</p>}
            {!active.grading && <button disabled={busy} onClick={() => void finishAttempt(active.id)} className="mt-3 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-900 disabled:opacity-50">{busy ? (isZh ? '正在加载评分…' : 'Loading your review…') : (isZh ? '重新加载核实评分' : 'Retry verified grading')}</button>}
            <details className="mt-4 text-xs text-blue-900"><summary className="cursor-pointer font-semibold">{isZh ? '原始资料（可选）' : 'Source documents (optional)'}</summary><div className="mt-3 flex flex-wrap gap-2">
              {paper.answers.map(document => <a key={document.id} href={document.url} target="_blank" rel="noreferrer" className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-900">{document.label} · {languageName(document)}</a>)}
              <a href={variant.url} target="_blank" rel="noreferrer" className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-900">{isZh ? '原始资料' : 'Original source'}</a>
            </div></details>
          </section>
        )}
        <PaperQuestionPractice
          questions={extractedQuestions} selectedId={selectedId} answers={active.answers}
          flagged={active.flagged} completed={finished} answerKey={key} variantId={variant.id} lang={lang}
          onSelectQuestion={selectedQuestion => updateAttempt({ selectedQuestion })}
          onSelectAnswer={letter => updateAttempt({ answers: { ...active.answers, [selectedId]: letter } })}
          onToggleFlag={() => updateAttempt({ flagged: active.flagged.includes(selectedId) ? active.flagged.filter(id => id !== selectedId) : [...active.flagged, selectedId] })}
          onClearAnswer={() => { const answers = { ...active.answers }; delete answers[selectedId]; updateAttempt({ answers }); }}
          onFinish={() => setFinishPrompt(true)}
        />
        <button onClick={exportAnswers} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-blue-700"><Download size={13} />{isZh ? '导出我的答案' : 'Export my answers'}</button>
        {finishPrompt && <PracticeDialog labelledBy="finish-title" onClose={() => setFinishPrompt(false)} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"><h2 id="finish-title" className="text-xl font-semibold">{isZh ? '完成本次练习？' : 'Finish this practice?'}</h2><p className="mt-3 text-sm leading-relaxed text-slate-600">{answered} {isZh ? '题已作答，' : 'answered · '}{numbers.length - answered} {isZh ? '题未作答。提交后可立即查看评分和错题解析。' : 'unanswered. Your answers will be saved. Review corrections and explanations directly below each question.'}</p>{storageError && <p role="alert" className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">{storageError}</p>}<div className="mt-6 flex justify-end gap-2"><button onClick={() => setFinishPrompt(false)} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600">{isZh ? '继续作答' : 'Keep working'}</button><button disabled={busy} aria-busy={busy} onClick={() => void finishAttempt(active.id)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? (isZh ? '正在保存…' : 'Saving…') : (isZh ? '完成并核对' : 'Finish & review')}</button></div></PracticeDialog>}
      </div>
    );
  }

  return (
    <div className="space-y-7 pb-8">
      {(loading || busy) && <p role="status" className="text-sm text-blue-700">{isZh ? '正在加载原题练习…' : 'Loading source practice…'}</p>}
      <section className="flex flex-wrap items-end justify-between gap-5 border-b border-slate-200 pb-7">
        <div className="max-w-2xl"><p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">{isZh ? '你的原始试卷资料库' : 'Your original paper collection'}</p><h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{isZh ? '历年真题' : 'Past papers'}</h1><p className="mt-3 text-sm leading-relaxed text-slate-500">{isZh ? '将原卷题目逐题提取为交互练习。保留原题文字、图表、公式与顺序，直接点击选项作答。' : 'The original paper questions, extracted into interactive practice. Work one question at a time, select your answers, and keep the original diagrams, formulas, and order.'}</p></div>
        <div className="flex gap-6 text-sm"><div><span className="block text-2xl font-bold text-slate-900">{papers.length}</span><span className="text-slate-500">{isZh ? '套试卷' : 'papers'}</span></div><div><span className="block text-2xl font-bold text-slate-900">{sessions.length}</span><span className="text-slate-500">{isZh ? '次考试' : 'exam sessions'}</span></div></div>
      </section>
      <div className="flex flex-wrap gap-3">
        <label className="relative min-w-48 flex-1"><Search className="pointer-events-none absolute left-3 top-3 text-slate-400" size={17} /><span className="sr-only">Search papers</span><input aria-label="Search papers" value={search} onChange={event => setSearch(event.target.value)} placeholder={isZh ? '搜索科目、月份或类别' : 'Search subject, month, or track'} className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3 text-sm outline-none focus:border-blue-500" /></label>
        <label><span className="sr-only">Subject filter</span><select aria-label="Subject filter" value={subject} onChange={event => setSubject(event.target.value)} className="max-w-full rounded-xl border border-slate-200 bg-white p-2.5 text-sm text-slate-700"><option value="All">{isZh ? '所有科目' : 'All subjects'}</option>{subjects.map(item => <option key={item} value={item}>{isZh ? subjectZh[item] : item}</option>)}</select></label>
        <label><span className="sr-only">Session filter</span><select aria-label="Session filter" value={session} onChange={event => setSession(event.target.value)} className="rounded-xl border border-slate-200 bg-white p-2.5 text-sm text-slate-700"><option value="All">{isZh ? '所有考试月份' : 'All sessions'}</option>{sessions.map(item => <option key={item}>{item}</option>)}</select></label>
      </div>
      {storageError && <p role="alert" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{storageError}</p>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map(item => {
          const selected = item.variants.find(doc => doc.id === variantIds[item.id]) ?? defaultVariant(item, lang);
          const count = questionsFor(selected).length;
          const availability = extractionAvailability(item, selected, extractedByVariant.get(selected.id));
          const unavailable = !availability.ready;
          const draft = [...validAttempts].reverse().find(attempt => attempt.paperId === item.id && attempt.variantId === selected.id && !attempt.completedAt && (!attempt.mode || attempt.mode === 'mock'));
          const hasGaps = item.lastQuestionNumber && count < item.lastQuestionNumber;
          return <article key={item.id} className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 transition-shadow hover:shadow-md">
            <div className="mb-5 flex items-center justify-between gap-2"><div className="rounded-xl bg-blue-50 p-2.5 text-blue-600"><FileText size={21} /></div><span className="text-xs font-semibold text-slate-500">{item.session}</span></div>
            <h2 className="text-lg font-semibold text-slate-900">{isZh ? subjectZh[item.subject] : item.subject}</h2>
            <p className="mt-1 text-sm text-slate-500">{item.track ? (item.track === 'STEM' ? (isZh ? '理科中文' : 'STEM Chinese') : (isZh ? '文科中文' : 'Humanities Chinese')) : (isZh ? '原始考试试卷' : 'Original examination paper')}</p>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500"><span className="inline-flex items-center gap-1"><Clock3 size={13} />{item.durationMinutes} {isZh ? '分钟' : 'min'}</span><span>{count || '—'} {hasGaps ? (isZh ? '道已提供题目' : 'supplied questions') : (isZh ? '题' : 'questions')}</span><span>{unavailable ? (isZh ? '仅供参考' : 'Reference only') : (isZh ? '交互练习' : 'Interactive practice')}</span></div>
            <label className="mt-4 block"><span className="sr-only">{item.title} document</span><select aria-label={`${item.title} ${item.session} document`} value={selected.id} onChange={event => setVariantIds(ids => ({ ...ids, [item.id]: event.target.value }))} className="w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">{item.variants.map(doc => <option key={doc.id} value={doc.id}>{doc.label}{doc.containsSolutions ? (isZh ? ' · 含答案' : ' · includes solutions') : ''}</option>)}</select></label>
            <div className="min-h-10 pt-2 text-[11px] leading-relaxed text-blue-700">{(item.practiceUnavailable || selected.practiceUnavailable) && <p>{isZh ? '此文件仅供查看，请阅读原卷说明。' : 'Reference copy. See the source notes below.'}</p>}{(item.practiceUnavailable || selected.practiceUnavailable) && <p>{selected.notes || item.notes}</p>}{availability.missing.length > 0 && !item.practiceUnavailable && !selected.practiceUnavailable && <p>{isZh ? `${availability.missing.length} 道原题的提取尚未核实。` : `Extraction is not yet verified for ${availability.missing.length} supplied questions.`}</p>}{availability.sourceMissing.length > 0 && <p>{isZh ? `${availability.sourceMissing.length} 道原题为空白或缺失，已标记。` : `${availability.sourceMissing.length} blank or missing source questions are flagged.`}</p>}{hasGaps && <p>{isZh ? '提供的文件未包含所有题号。' : 'Some question numbers are missing from the supplied copy.'}</p>}{selected.containsSolutions && <p>{isZh ? '原始文件内含答案或解析。' : 'Original source includes solutions; extracted questions are used for practice.'}</p>}</div>
            <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-100 pt-4"><a href={selected.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-blue-700">{isZh ? '原始 PDF' : 'Original PDF'}</a><button disabled={unavailable} onClick={() => draft ? openAttempt(draft.id) : setSetup({ paper: item, variant: selected })} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400">{unavailable ? (isZh ? '暂无可练习题目' : 'Not available') : draft ? (isZh ? '继续练习' : 'Continue') : (isZh ? '开始练习' : 'Practice')}<ArrowRight size={14} /></button>{draft && !unavailable && <button onClick={() => setSetup({ paper: item, variant: selected })} className="text-xs font-semibold text-blue-700 hover:text-blue-900">{isZh ? '开始新练习' : 'Start new attempt'}</button>}</div>
          </article>;
        })}
      </div>
      {filtered.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 p-12 text-center text-sm text-slate-500">{isZh ? '没有匹配的试卷。' : 'No papers match these filters.'}</div>}
      {validAttempts.length > 0 && <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="mb-4 font-semibold text-slate-900">{isZh ? '我的练习记录' : 'Your practice'}</h2><div className="divide-y divide-slate-100">{[...validAttempts].reverse().map(attempt => { const item = papers.find(p => p.id === attempt.paperId)!; const doc = item.variants.find(v => v.id === attempt.variantId)!; const count = questionsForAttempt(attempt, extractedByVariant.get(doc.id)).filter(q => attempt.answers[q.id]).length; return <button key={attempt.id} onClick={() => openAttempt(attempt.id)} className="flex w-full flex-wrap items-center justify-between gap-2 py-3 text-left text-sm"><span className="min-w-0"><span className="font-medium text-slate-800">{item.session} · {isZh ? subjectZh[item.subject] : item.subject}{item.track ? ` · ${item.track}` : ''}</span><span className="mt-1 block text-xs text-slate-500">{languageName(doc)} · {count} {isZh ? '题已答' : 'answered'} · {new Date(attempt.startedAt).toLocaleDateString()}</span></span><span className="flex items-center gap-2 text-xs font-semibold text-blue-700">{attempt.completedAt ? (isZh ? '核对' : 'Review') : (isZh ? '继续' : 'Continue')}<ChevronRight size={15} /></span></button>; })}</div></section>}
      <p className="text-xs leading-relaxed text-slate-400">{isZh ? '资料来源于你提供的文件。重复文件已合并；模拟卷未混入历年真题。原始文件中的缺页、缺题和解析均如实保留。' : 'From your supplied files. Duplicate copies are grouped; sample and mock papers are excluded. Any missing questions or included solutions remain as they appear in the originals.'}</p>
      {setup && <PracticeDialog labelledBy="paper-setup-title" onClose={() => setSetup(null)} className="relative my-auto w-full max-w-lg rounded-2xl bg-white p-6 sm:p-8 shadow-xl"><button onClick={() => setSetup(null)} className="absolute right-4 top-4 rounded-lg p-2 text-slate-400 hover:bg-slate-100" aria-label="Close paper setup"><X size={18} /></button><div className="mb-5 inline-flex rounded-xl bg-blue-50 p-3 text-blue-600"><BookOpen size={24} /></div><p className="text-xs font-semibold uppercase tracking-widest text-blue-700">{setup.paper.session}</p><h2 id="paper-setup-title" className="mt-2 pr-5 text-2xl font-bold">{isZh ? subjectZh[setup.paper.subject] : setup.paper.subject}{setup.paper.track ? ` · ${setup.paper.track}` : ''}</h2><p className="mt-2 text-sm text-slate-500">{setup.variant.label} · {questionsFor(setup.variant).length} {isZh ? '道已提供题目' : 'supplied questions'}</p><p className="mt-4 text-sm leading-relaxed text-slate-500">{isZh ? '逐题练习原卷试题，直接点击选项作答。完成后可核对已验证的原始答案。' : 'Work through the original questions one at a time and click your answer choices. Review verified supplied answers after you finish.'}</p><div className="mt-6 grid gap-3 sm:grid-cols-2"><button disabled={busy || loading} onClick={() => void startAttempt(false)} className="rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700">{isZh ? '不限时练习' : 'Start untimed'}</button><button disabled={busy || loading} onClick={() => void startAttempt(true)} className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Clock3 size={16} />{isZh ? `计时 ${setup.paper.durationMinutes} 分钟` : `${setup.paper.durationMinutes} min timed`}</button></div></PracticeDialog>}
    </div>
  );
}

