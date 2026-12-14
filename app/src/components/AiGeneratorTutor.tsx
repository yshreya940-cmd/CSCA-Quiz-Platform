import React, { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Send, Sparkles } from 'lucide-react';
import type { Language, Subject } from '../types/csca';
import type { SourcePracticeRequest } from '../utils/sourcePractice';
import { sourcePapers, sourceByVariant, preferredSourceVariant } from '../utils/sourceCatalog';
import { extractionAvailability } from '../utils/extractionAvailability';
import { SourceImages } from './PaperQuestionPractice';
import { apiRequest } from '../services/api';
import { useAuth } from '../auth/AuthProvider';
import { GeneratedPractice } from './GeneratedPractice';
import type { GeneratedPracticeSet } from '../types/aiPractice';

interface Props { lang: Language; onPracticeRequest: (request: SourcePracticeRequest) => void }

export function AiGeneratorTutor({ lang, onPracticeRequest }: Props) {
  const isZh = lang === 'zh';
  const { user, config } = useAuth();
  const [subject, setSubject] = useState<Subject>('Mathematics');
  const [variantId, setVariantId] = useState('');
  const [questionId, setQuestionId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [reply, setReply] = useState<{ questionId: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<'explain' | 'generate'>('explain');
  const [count, setCount] = useState(3);
  const [difficulty, setDifficulty] = useState('same');
  const [generated, setGenerated] = useState<GeneratedPracticeSet | null>(null);
  const choices = useMemo(() => sourcePapers.filter(paper => paper.subject === subject).flatMap(paper => {
    const variants = paper.variants.filter(variant => extractionAvailability(paper, variant, sourceByVariant.get(variant.id)).ready);
    const preferred = preferredSourceVariant(paper, lang);
    return variants.sort((a, b) => Number(b.id === preferred?.id) - Number(a.id === preferred?.id)).map(variant => ({ paper, variant }));
  }), [subject, lang]);
  const chosen = choices.find(item => item.variant.id === variantId) ?? choices[0];
  const questions = chosen ? sourceByVariant.get(chosen.variant.id)?.questions ?? [] : [];
  const question = questions.find(item => item.id === questionId) ?? questions[0];

  async function ask() {
    if (!chosen || !question || !user || !config?.aiEnabled || loading) return;
    const selectedId = question.id;
    setLoading(true); setError(null); setReply(null);
    try {
      if (mode === 'generate') {
        const response = await apiRequest<GeneratedPracticeSet>('/api/ai/generate-questions', { method: 'POST', timeoutMs: 75_000, body: {
          questionId: selectedId, variantId: chosen.variant.id, userQuery: prompt.trim(), language: lang, count, difficulty,
        } });
        setGenerated(response);
      } else {
      const response = await apiRequest<{ explanation: string }>('/api/ai/explain', { method: 'POST', timeoutMs: 75_000, body: {
        questionId: selectedId, variantId: chosen.variant.id, userQuery: prompt.trim(), language: lang,
      } });
      setReply({ questionId: selectedId, text: response.explanation });
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The tutor could not be reached.'); }
    finally { setLoading(false); }
  }

  return <div className="mx-auto max-w-5xl space-y-6 pb-12">
    <section className="border-b border-blue-100 pb-7">
      <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-blue-700"><Sparkles size={15} />{isZh ? '原题辅导' : 'Source question tutor'}</p>
      <h1 className="text-3xl font-bold tracking-tight text-blue-950">{isZh ? '理解每一道原题' : 'Understand the original question'}</h1>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-500">{isZh ? '选择所提供试卷中的一道原题，获取讲解或生成同一知识点的新练习。历年真题始终保留原卷内容。' : 'Choose a question from your supplied papers. Get an explanation or generate new exercises based on its concepts. Past papers keep their original questions and options.'}</p>
    </section>
    <section className="grid gap-4 rounded-2xl border border-blue-100 bg-white p-5 sm:grid-cols-3">
      <label className="text-xs font-semibold text-slate-600">{isZh ? '科目' : 'Subject'}<select value={subject} onChange={event => { setSubject(event.target.value as Subject); setVariantId(''); setQuestionId(''); }} className="mt-2 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm"><option>Mathematics</option><option>Physics</option><option>Chemistry</option><option>Professional Chinese</option></select></label>
      <label className="text-xs font-semibold text-slate-600">{isZh ? '原始试卷版本' : 'Exact paper version'}<select value={chosen?.variant.id ?? ''} onChange={event => { setVariantId(event.target.value); setQuestionId(''); }} className="mt-2 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm">{choices.map(item => <option key={item.variant.id} value={item.variant.id}>{item.paper.session}{item.paper.track ? ' · ' + item.paper.track : ''} · {item.variant.label}</option>)}</select></label>
      <label className="text-xs font-semibold text-slate-600">{isZh ? '原卷题号' : 'Printed question'}<select value={question?.id ?? ''} onChange={event => setQuestionId(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm">{questions.map((item, index) => <option key={item.id} value={item.id}>{isZh ? '题号' : 'Question'} {item.printedNumber ?? item.number} · {isZh ? '位置' : 'item'} {index + 1}</option>)}</select></label>
    </section>
    {chosen && question ? <>
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="flex items-center gap-2 font-semibold text-blue-950"><BookOpen size={18} />{chosen.paper.session} · {chosen.paper.subject} · {isZh ? '题号' : 'Question'} {question.printedNumber ?? question.number}</h2><p className="mt-2 break-words text-xs text-slate-400">{chosen.variant.filename} · {isZh ? '来源页码' : 'Source pages'} {question.sourcePages.join(', ')}</p></div><button onClick={() => onPracticeRequest({ id: crypto.randomUUID(), mode: 'topic', subject, variantId: chosen.variant.id, questionIds: [question.id] })} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">{isZh ? '练习这道原题' : 'Practise this question'}<ArrowRight size={15} /></button></div>
        {(question.contextText || question.contextImages?.length) && <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="text-xs font-semibold text-slate-500">{isZh ? '共用材料' : 'Shared context'}</p>{question.contextText ? <p className="whitespace-pre-wrap leading-8">{question.contextText}</p> : <SourceImages images={question.contextImages} label="Original shared context" />}</div>}
        <div className="space-y-2">{question.stemText ? <p className="whitespace-pre-wrap text-lg leading-8">{question.stemText}</p> : <SourceImages images={question.stemImages} label="Original source question" />}</div>
        {!question.optionsIncludedInStem && <div className="space-y-3">{question.options.map(option => <div key={option.letter} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3"><span className="rounded-lg bg-blue-50 px-3 py-2 font-semibold text-blue-700">{option.letter}</span>{option.text ? <p>{option.text}</p> : <SourceImages images={option.images} label={'Original option ' + option.letter} />}</div>)}</div>}
      </section>
      <section className="space-y-4 rounded-2xl border border-blue-100 bg-blue-50/50 p-5 sm:p-7">
        <div className="flex flex-wrap gap-2" aria-label={isZh ? '辅导模式' : 'Tutor mode'}>
          <button disabled={loading} aria-pressed={mode === 'explain'} onClick={() => { setMode('explain'); setError(null); }} className={`rounded-lg border px-4 py-2 text-sm font-semibold ${mode === 'explain' ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-200 bg-white text-blue-800'}`}>{isZh ? '原题讲解' : 'Explain original'}</button>
          <button disabled={loading} aria-pressed={mode === 'generate'} onClick={() => { setMode('generate'); setError(null); }} className={`rounded-lg border px-4 py-2 text-sm font-semibold ${mode === 'generate' ? 'border-blue-600 bg-blue-600 text-white' : 'border-blue-200 bg-white text-blue-800'}`}>{isZh ? '生成新练习' : 'Generate practice'}</button>
        </div>
        {mode === 'generate' && <div className="flex flex-wrap gap-4">
          <label className="text-xs font-semibold text-blue-950">{isZh ? '题数' : 'Questions'}<select value={count} onChange={event => setCount(Number(event.target.value))} className="ml-3 rounded-lg border border-blue-200 bg-white p-2 text-sm">{[1, 3, 5].map(value => <option key={value}>{value}</option>)}</select></label>
          <label className="text-xs font-semibold text-blue-950">{isZh ? '难度' : 'Difficulty'}<select value={difficulty} onChange={event => setDifficulty(event.target.value)} className="ml-3 rounded-lg border border-blue-200 bg-white p-2 text-sm"><option value="easier">{isZh ? '较简单' : 'Easier'}</option><option value="same">{isZh ? '与原题相同' : 'Like the source'}</option><option value="harder">{isZh ? '较难' : 'Harder'}</option></select></label>
        </div>}
        <label className="block text-sm font-semibold text-blue-950">{mode === 'generate' ? (isZh ? '练习偏好（可选）' : 'Practice preferences (optional)') : (isZh ? '你想了解什么？' : 'What would you like explained?')}<textarea value={prompt} maxLength={2000} onChange={event => setPrompt(event.target.value)} placeholder={mode === 'generate' ? (isZh ? '例如：帮助我练习公式应用。' : 'For example: help me practise applying the formula.') : (isZh ? '例如：如何使用图中的公式？' : 'For example: how do I use the formula in this question?')} rows={3} className="mt-3 w-full rounded-xl border border-blue-100 bg-white p-4 text-sm font-normal outline-none focus:border-blue-500" /></label>
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="max-w-xl text-xs leading-relaxed text-slate-500">{!user ? (isZh ? '登录后可使用 AI 辅导和新练习。' : 'Sign in to use AI explanations and new practice.') : !config?.aiEnabled ? (isZh ? 'AI 辅导服务尚未配置。原题练习仍可使用。' : 'The AI tutor is not configured yet. Original question practice remains available.') : (isZh ? 'AI 可能出错。新练习会明确标注，不计入真题成绩。' : 'AI can make mistakes. Generated exercises are labelled and kept separate from past-paper scores.')}</p><button disabled={!user || !config?.aiEnabled || loading} onClick={() => void ask()} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"><Send size={16} />{loading ? (isZh ? '正在处理…' : 'Working…') : mode === 'generate' ? (isZh ? '生成练习' : 'Generate questions') : (isZh ? '讲解这道原题' : 'Explain this question')}</button></div>
        {error && <p role="alert" className="rounded-lg border border-blue-200 bg-white p-4 text-sm text-blue-950">{error}</p>}
        {mode === 'explain' && reply?.questionId === question.id && <div className="whitespace-pre-wrap rounded-xl border border-blue-100 bg-white p-5 text-sm leading-7 text-slate-700"><p className="mb-3 font-semibold text-blue-900">{isZh ? 'AI 讲解' : 'AI explanation'}</p>{reply.text}</div>}
      </section>
      {mode === 'generate' && generated && <GeneratedPractice key={generated.questions[0].id} practice={generated} lang={lang} />}
    </> : <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">{isZh ? '此科目没有可核实的原题。' : 'No verified source questions are available for this subject.'}</p>}
  </div>;
}
