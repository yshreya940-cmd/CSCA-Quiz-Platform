import React, { useState } from 'react';
import type { GeneratedPracticeSet } from '../types/aiPractice';
import type { Language } from '../types/csca';

export function GeneratedPractice({ practice, lang }: { practice: GeneratedPracticeSet; lang: Language }) {
  const isZh = lang === 'zh';
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [finished, setFinished] = useState(false);
  const correct = practice.questions.filter(question => answers[question.id] === question.correctAnswer).length;
  return <section className="space-y-5 rounded-2xl border border-blue-200 bg-white p-5 sm:p-7" aria-label={isZh ? 'AI 生成练习' : 'AI-generated practice'}>
    <div className="border-b border-blue-100 pb-4">
      <p className="text-xs font-bold uppercase tracking-widest text-blue-700">{isZh ? 'AI 生成练习' : 'AI-generated practice'}</p>
      <h2 className="mt-2 text-xl font-semibold text-blue-950">{isZh ? '巩固同一知识点' : 'Practise the same concepts'}</h2>
      <p className="mt-2 text-xs leading-6 text-slate-500">{isZh ? '参考原题：' : 'Based on: '}{practice.sourceTitle}</p>
      <p className="mt-1 text-xs leading-6 text-slate-500">{isZh ? '这些是 AI 创作的新题，答案未经原卷核实。本次练习不计入真题成绩，离开页面后不会保存。' : 'These are new AI-created questions with unverified AI answers. This practice stays separate from past-paper scores and is not saved when you leave this page.'}</p>
      {finished && <p role="status" className="mt-3 rounded-lg bg-blue-50 p-3 text-sm font-semibold text-blue-900">{correct}/{practice.questions.length} {isZh ? '题符合 AI 建议答案' : 'match the AI-suggested answers'}</p>}
    </div>
    {practice.questions.map((question, index) => <article key={question.id} className="space-y-3 border-b border-blue-100 pb-5 last:border-0">
      <p className="text-xs font-semibold text-blue-700">{index + 1}. {question.concept}</p>
      <h3 className="whitespace-pre-wrap text-base leading-7 text-slate-900">{question.prompt}</h3>
      <div role="radiogroup" aria-label={`${isZh ? '问题' : 'Question'} ${index + 1}`} className="grid gap-2">
        {question.options.map(option => <label key={option.letter} className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm leading-6 ${answers[question.id] === option.letter ? 'border-blue-500 bg-blue-50 text-blue-950' : 'border-slate-200 text-slate-700'}`}>
          <input type="radio" name={`generated-${question.id}`} value={option.letter} checked={answers[question.id] === option.letter} disabled={finished} onChange={() => setAnswers(current => ({ ...current, [question.id]: option.letter }))} className="mt-1 accent-blue-600" />
          <span className="font-semibold">{option.letter}.</span><span className="whitespace-pre-wrap">{option.text}</span>
        </label>)}
      </div>
      {finished && <div className="rounded-lg bg-blue-50 p-4 text-sm leading-7 text-blue-950"><p className="font-semibold">{isZh ? 'AI 建议答案：' : 'AI-suggested answer: '}{question.correctAnswer}{!answers[question.id] && (isZh ? ' · 未作答' : ' · Unanswered')}</p><p className="mt-2 whitespace-pre-wrap">{question.explanation}</p></div>}
    </article>)}
    <button onClick={() => { if (finished) setAnswers({}); setFinished(!finished); }} className="rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700">{finished ? (isZh ? '再次练习' : 'Practise again') : (isZh ? '完成并查看 AI 解析' : 'Finish & review AI practice')}</button>
  </section>;
}
