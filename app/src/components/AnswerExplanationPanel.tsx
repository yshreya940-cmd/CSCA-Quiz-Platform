import React, { useEffect, useState } from 'react';
import { LoaderCircle, RefreshCw, Sparkles } from 'lucide-react';
import type { Language } from '../types/csca';
import type { AnswerExplanation } from '../types/answerExplanation';
import { apiRequest } from '../services/api';

// Share a request between StrictMode mounts and repeated visits to the same
// mistake. Explanations never go into the question bank or the stored score.
const requests = new Map<string, Promise<AnswerExplanation>>();
function getExplanation(questionId: string, variantId: string, selectedAnswer: string, language: Language) {
  const key = `${variantId}:${questionId}:${selectedAnswer}:${language}`;
  let request = requests.get(key);
  if (!request) {
    request = apiRequest<AnswerExplanation>('/api/practice/explanation', {
      method: 'POST', timeoutMs: 75_000,
      body: { questionId, variantId, selectedAnswer, language },
    }).then(result => {
      if (result.questionId !== questionId || result.selectedAnswer !== selectedAnswer || result.aiGenerated !== true ||
        typeof result.canExplain !== 'boolean' || typeof result.whyIncorrect !== 'string' || !Array.isArray(result.steps) ||
        result.steps.some(step => typeof step !== 'string') || typeof result.takeaway !== 'string') throw new Error('This explanation could not be matched to your answer. Please retry.');
      if (!result.canExplain) requests.delete(key);
      return result;
    }).catch(error => { requests.delete(key); throw error; });
    if (requests.size >= 200) requests.delete(requests.keys().next().value!);
    requests.set(key, request);
  }
  return request;
}

export function AnswerExplanationPanel({ questionId, variantId, selectedAnswer, correctAnswer, lang }: {
  questionId: string; variantId: string; selectedAnswer: string; correctAnswer: string; lang: Language;
}) {
  const isZh = lang === 'zh';
  const [result, setResult] = useState<AnswerExplanation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true); setError(null); setResult(null);
    void getExplanation(questionId, variantId, selectedAnswer, lang).then(value => {
      if (!current) return;
      if (value.correctAnswer !== correctAnswer) throw new Error(isZh ? '解析与本次练习保存的原始答案不一致，无法显示。' : 'The explanation does not match the supplied answer saved for this attempt.');
      setResult(value);
    }).catch(reason => { if (current) setError(reason instanceof Error ? reason.message : 'The explanation could not be loaded.'); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [questionId, variantId, selectedAnswer, correctAnswer, lang, retry]);

  return <section aria-label={isZh ? '错题解析' : 'Why your answer was wrong'} className="space-y-4 rounded-xl border border-blue-200 bg-blue-50/60 p-5">
    <h3 className="flex items-center gap-2 font-semibold text-blue-950"><Sparkles size={17} />{isZh ? '为什么选错了？' : 'Why your answer was wrong'}</h3>
    {loading && <p role="status" className="flex items-center gap-2 text-sm text-blue-800"><LoaderCircle size={16} className="animate-spin" />{isZh ? '正在根据这道原题加载逐步解析…' : 'Preparing a step-by-step explanation of this question…'}</p>}
    {result && <div className="space-y-4 text-sm leading-7 text-slate-800">
      <p className="whitespace-pre-wrap">{result.whyIncorrect}</p>
      {result.canExplain && <>
        <div><h4 className="mb-2 font-semibold text-blue-950">{isZh ? '正确解法' : 'How to reach the correct answer'}</h4><ol className="ml-5 list-decimal space-y-2">{result.steps.map((step, index) => <li key={index} className="whitespace-pre-wrap pl-1">{step}</li>)}</ol></div>
        <div className="rounded-lg border border-blue-100 bg-white p-3"><h4 className="font-semibold text-blue-950">{isZh ? '记住这一点' : 'Remember for next time'}</h4><p className="mt-1 whitespace-pre-wrap">{result.takeaway}</p></div>
      </>}
      <p className="text-xs leading-5 text-slate-500">{isZh ? '解析由 AI 生成，可能出错。上方评分使用的是已核实的原始答案。' : 'AI-generated explanation; it may contain mistakes. Your grade uses the verified supplied answer shown above.'}</p>
    </div>}
    {error && <div className="space-y-3 text-sm leading-6 text-blue-950">
      <p role="alert">{isZh ? '逐步解析暂时无法加载。已核实的正确答案和你的作答仍显示在上方。' : 'The worked explanation is temporarily unavailable. Your answer and the verified correct choice are shown above.'}</p>
      <p className="text-xs text-slate-600">{error}</p>
      <button onClick={() => setRetry(value => value + 1)} className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2 font-semibold text-blue-800"><RefreshCw size={14} />{isZh ? '重试解析' : 'Retry explanation'}</button>
    </div>}
  </section>;
}
