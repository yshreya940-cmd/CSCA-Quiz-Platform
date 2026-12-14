import React, { useEffect, useId, useState } from 'react';
import { Bookmark, Check, CheckCircle2, ChevronLeft, ChevronRight, Eraser, Maximize2, X, XCircle } from 'lucide-react';
import type { Language } from '../types/csca';
import type { ExtractedQuestion, QuestionCrop, VerifiedAnswer } from '../types/extractedQuestions';
import { PracticeDialog } from './PracticeDialog';
import { AnswerExplanationPanel } from './AnswerExplanationPanel';
import {practiceQuestionForDisplay} from '../utils/practiceSupplements';

interface Props {
  questions: ExtractedQuestion[];
  selectedId: string;
  answers: Record<string, string>;
  flagged: string[];
  completed: boolean;
  answerKey: Record<string, VerifiedAnswer>;
  variantId?: string;
  lang: Language;
  onSelectQuestion: (id: string) => void;
  onSelectAnswer: (letter: string) => void;
  onToggleFlag: () => void;
  onClearAnswer: () => void;
  onFinish: () => void;
}

export function SourceImages({ images, label, originalSize = false }: { images?: QuestionCrop[]; label: string; originalSize?: boolean }) {
  return <>{images?.map((image, index) => (
    <SourceCrop key={image.url} image={image} originalSize={originalSize}
      label={`${label}${images.length > 1 ? `, part ${index + 1}` : ''}`} />
  ))}</>;
}

function SourceCrop({ image, label, originalSize }: { image: QuestionCrop; label: string; originalSize: boolean }) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState('');
  return <div className={`relative ${originalSize ? 'max-w-none' : 'max-w-full'}`}
    style={{ width: originalSize ? image.width : image.width / 1.875 }}>
    {state === 'error' ? <div role="alert" className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
      <p>This question image could not load. / 原题图片未能加载。</p>
      <button type="button" className="mt-2 rounded-lg border border-blue-300 bg-white px-3 py-2 font-semibold text-blue-700"
        onClick={() => { setRetry(String(Date.now())); setState('loading'); }}>Retry image / 重新加载</button>
    </div> : <>
      <img src={retry ? `${image.url}?retry=${retry}` : image.url} width={image.width} height={image.height} alt={label}
        onLoad={() => setState('ready')} onError={() => setState('error')}
        className={`block h-auto w-full object-contain ${state === 'loading' ? 'opacity-25' : ''}`} style={{ maxHeight: 'none' }} />
      {state === 'loading' && <span role="status" className="absolute left-2 top-2 rounded bg-blue-50 px-2 py-1 text-xs text-blue-700">Loading question… / 加载原题…</span>}
    </>}
  </div>;
}

export function PaperQuestionPractice({ questions, selectedId, answers, flagged, completed,
  answerKey, variantId, lang, onSelectQuestion, onSelectAnswer, onToggleFlag, onClearAnswer, onFinish }: Props) {
  const isZh = lang === 'zh';
  const index = Math.max(0, questions.findIndex(question => question.id === selectedId));
  const originalQuestion = questions[index];
  const {question, legacySupplement} = originalQuestion ? practiceQuestionForDisplay(originalQuestion) : {question: undefined, legacySupplement: false};
  const [enlargedQuestion, setEnlargedQuestion] = useState<ExtractedQuestion | null>(null);
  const answered = questions.filter(item => answers[item.id]).length;
  const selected = question && answers[question.id];
  const key = question && answerKey[question.id];
  const canEnlarge = question && (question.stemImages.length > 0 || Boolean(question.contextImages?.length) || question.options.some(option => option.images?.length));

  useEffect(() => { setEnlargedQuestion(null); }, [question?.id]);

  useEffect(() => {
    if (!question) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]') ||
          document.querySelector('[aria-modal="true"]') || event.ctrlKey || event.metaKey || event.altKey) return;
      const letter = event.key.toUpperCase();
      if (!completed && question.options.some(option => option.letter === letter)) {
        event.preventDefault(); onSelectAnswer(letter);
      } else if (event.key === 'ArrowRight' && index < questions.length - 1) {
        event.preventDefault(); onSelectQuestion(questions[index + 1].id);
      } else if (event.key === 'ArrowLeft' && index > 0) {
        event.preventDefault(); onSelectQuestion(questions[index - 1].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [question, index, questions, completed, onSelectAnswer, onSelectQuestion]);

  if (!question) return <p className="rounded-2xl border border-blue-200 bg-blue-50 p-6 text-sm text-blue-900">{isZh ? '此文件暂无可核实的提取题目。' : 'No verified extracted questions are available for this copy.'}</p>;

  function move(id: string) {
    onSelectQuestion(id);
    document.getElementById('interactive-question')?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
      <section id="interactive-question" className="min-w-0 scroll-mt-40 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" aria-label={`Question ${question.printedNumber ?? question.number}`}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-7">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-lg bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-700">{isZh ? `第 ${question.printedNumber ?? question.number} 题` : `Question ${question.printedNumber ?? question.number}`}</span>
            <span className="text-xs text-slate-400">{index + 1} / {questions.length}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
          {canEnlarge && <button type="button" aria-haspopup="dialog" aria-expanded={Boolean(enlargedQuestion)}
            aria-label={isZh ? `放大原卷第 ${question.printedNumber ?? question.number} 题` : `Enlarge original question ${question.printedNumber ?? question.number}`}
            onClick={event => { event.currentTarget.focus({ preventScroll: true }); setEnlargedQuestion(question); }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">
            <Maximize2 size={15} />{isZh ? '放大' : 'Enlarge'}
          </button>}
          <button disabled={completed} onClick={onToggleFlag} aria-pressed={flagged.includes(question.id)} className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold ${flagged.includes(question.id) ? 'bg-blue-50 text-blue-700' : 'text-slate-400 hover:bg-slate-50'} disabled:cursor-default`}>
            <Bookmark size={16} fill={flagged.includes(question.id) ? 'currentColor' : 'none'} />{isZh ? '标记' : 'Flag'}
          </button>
          </div>
        </div>
        <div className="space-y-6 p-5 sm:p-7">
          {(question.contextText || question.contextImages?.length) && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{isZh ? '阅读材料 / 共用题干' : 'Passage / shared instructions'}</p>
              {question.contextText ? <p className="whitespace-pre-wrap text-base leading-8 text-slate-800">{question.contextText}</p> : <SourceImages images={question.contextImages} label={`Context for question ${question.printedNumber ?? question.number}`} />}
            </div>
          )}
          <div className="space-y-2" data-question-id={question.id} data-question-number={question.printedNumber ?? question.number}>
            {question.stemText ? <p className="whitespace-pre-wrap text-lg leading-8 text-slate-900">{question.stemText}</p> : <SourceImages images={question.stemImages} label={`Original question ${question.printedNumber ?? question.number}`} />}
          </div>
          {question.practiceSupplement && <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-relaxed text-blue-950" role="note">
            <p className="font-semibold">{isZh ? '补充练习选项' : 'Supplemented practice choices'}</p>
            <p className="mt-1">{isZh ? `原始文件仅提供选项 A。APPLY FOR CHINA 补充了练习选项 ${question.practiceSupplement.addedOptionLetters.join('、')}，并非原卷选项。` : `The supplied paper contains only option A. Apply for China added choices ${question.practiceSupplement.addedOptionLetters.join(', ')} for practice; these are not original paper choices.`}</p>
            {legacySupplement && <p className="mt-2">{isZh ? '此旧练习保留原来的不评分结果；补充选项仅用于练习。' : 'This saved attempt keeps its original ungraded result for this question. The added choices are for practice.'}</p>}
          </div>}
          <div className={`grid gap-3 ${question.optionsIncludedInStem ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-1'}`} role="radiogroup" aria-label={`Options for question ${question.printedNumber ?? question.number}`}>
            {question.options.map(option => {
              const isSelected = selected === option.letter;
              const isCorrect = completed && key?.answer === option.letter;
              const isWrong = completed && !!key && isSelected && !isCorrect;
              return (
                <button key={option.letter} role="radio" aria-checked={isSelected} data-option={option.letter}
                  tabIndex={isSelected || (!selected && option.letter === question.options[0].letter) ? 0 : -1}
                  disabled={completed} onClick={() => onSelectAnswer(option.letter)}
                  onKeyDown={event => {
                    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault();
                    const index = question.options.findIndex(item => item.letter === option.letter);
                    const next = event.key === 'Home' ? 0 : event.key === 'End' ? question.options.length - 1 :
                      (index + (['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1) + question.options.length) % question.options.length;
                    const letter = question.options[next].letter;
                    onSelectAnswer(letter);
                    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`button[data-option="${letter}"]`)?.focus();
                  }}
                  aria-label={`Option ${option.letter}${option.text ? `: ${option.text}` : ''}`}
                  className={`flex min-w-0 items-center gap-3 rounded-xl border-2 p-3 text-left transition-colors sm:p-4 ${isCorrect ? 'border-blue-500 bg-blue-50' : isWrong ? 'border-slate-400 bg-slate-50' : isSelected ? 'border-blue-600 bg-blue-50' : 'border-slate-100 bg-white enabled:hover:border-blue-200 enabled:hover:bg-slate-50'} disabled:cursor-default`}>
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${isCorrect ? 'bg-blue-600 text-white' : isWrong ? 'bg-slate-500 text-white' : isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{option.letter}</span>
                  <span className="min-w-0 flex-1">{option.text ? <span className="whitespace-pre-wrap text-base leading-relaxed text-slate-800">{option.text}</span> : option.images?.length ? <SourceImages images={option.images} label={`Option ${option.letter}`} /> : <span className="text-sm text-slate-600">{isZh ? `选择 ${option.letter}` : `Select ${option.letter}`}</span>}</span>
                  {isSelected && <Check size={17} className="shrink-0 text-blue-600" />}
                </button>
              );
            })}
          </div>
          {completed && (
            <div className={`rounded-xl p-4 text-sm ${!key ? 'bg-slate-50 text-slate-600' : selected === key.answer ? 'bg-blue-50 text-blue-900' : 'bg-slate-50 text-slate-900'}`}>
              <p className="flex items-center gap-2 font-semibold">{key ? (selected === key.answer ? <CheckCircle2 size={17} /> : <XCircle size={17} />) : null}
              {key ? `${selected ? selected === key.answer ? (isZh ? '回答正确' : 'Correct') : (isZh ? '回答错误' : 'Incorrect') : (isZh ? '未作答' : 'Unanswered')} · ${isZh ? '正确答案：' : 'Correct answer: '}${key.answer}${selected ? ` · ${isZh ? '你的选择：' : 'Your answer: '}${selected}` : ''}` : legacySupplement ? (isZh ? '此旧练习保留原来的不评分结果。' : 'This saved attempt keeps its original ungraded result.') : (isZh ? '此题没有可核实的原始答案，暂不评分。' : 'This question has no verified supplied answer and is ungraded.')}
              </p>
            </div>
          )}
          {completed && key && selected && selected !== key.answer && variantId && <AnswerExplanationPanel
            key={`${question.id}:${selected}:${lang}`} questionId={question.id} variantId={variantId}
            selectedAnswer={selected} correctAnswer={key.answer} lang={lang} />}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-5">
            <button disabled={index === 0} onClick={() => move(questions[index - 1].id)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-600 disabled:opacity-30"><ChevronLeft size={16} />{isZh ? '上一题' : 'Previous'}</button>
            {!completed && <button disabled={!selected} onClick={onClearAnswer} className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 disabled:opacity-30"><Eraser size={14} />{isZh ? '清除答案' : 'Clear answer'}</button>}
            {index < questions.length - 1 ? <button onClick={() => move(questions[index + 1].id)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">{isZh ? '下一题' : 'Next'}<ChevronRight size={16} /></button> : !completed ? <button onClick={onFinish} className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white">{isZh ? '提交试卷' : 'Submit paper'}</button> : <span className="text-xs text-slate-400">{isZh ? '最后一题' : 'Last question'}</span>}
          </div>
          <p className="text-[11px] leading-relaxed text-slate-400">{isZh ? '原卷题号' : 'Original question'} {question.printedNumber ?? question.number} · {isZh ? '来源页码' : 'Source page'} {question.sourcePages.join(', ')}{question.extractionNotes ? ` · ${question.extractionNotes}` : ''}</p>
        </div>
      </section>
      <aside className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:sticky lg:top-36">
        <div className="flex items-center justify-between"><h2 className="text-sm font-bold text-slate-900">{isZh ? '题目导航' : 'Question navigator'}</h2><span className="text-xs text-slate-500">{answered}/{questions.length}</span></div>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${answered / questions.length * 100}%` }} /></div>
        <div className="grid max-h-80 grid-cols-6 gap-1.5 overflow-y-auto p-0.5">{questions.map((item, itemIndex) => {
          const itemKey = answerKey[item.id];
          const correct = completed && !!itemKey && itemKey.answer === answers[item.id];
          const wrong = completed && !!itemKey && !correct;
          return <button key={item.id} onClick={() => move(item.id)} aria-label={`Question ${item.printedNumber ?? item.number}, item ${itemIndex + 1}${answers[item.id] ? `, answer ${answers[item.id]}` : ', unanswered'}`} aria-current={item.id === question.id ? 'step' : undefined}
            className={`relative h-9 rounded-lg border text-xs font-semibold ${item.id === question.id ? 'border-blue-600 bg-blue-600 text-white' : correct ? 'border-blue-200 bg-blue-50 text-blue-700' : wrong ? 'border-slate-200 bg-slate-50 text-slate-700' : answers[item.id] ? 'border-blue-200 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-500'}`}>{item.printedNumber ?? item.number}{flagged.includes(item.id) && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-blue-400" />}</button>;
        })}</div>
        <div className="flex flex-wrap gap-3 text-[10px] text-slate-400"><span>● {isZh ? '已作答' : 'Answered'}</span><span className="text-blue-600">● {isZh ? '已标记' : 'Flagged'}</span></div>
        <p className="border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-400">{isZh ? '答案自动保存在此浏览器。使用选项字母和左右方向键作答。' : 'Answers save automatically. Use option letters and arrow keys to work through the paper.'}</p>
        {!completed && <button onClick={onFinish} className="w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-blue-700">{isZh ? '提交试卷' : 'Submit paper'}</button>}
      </aside>
      {enlargedQuestion && <SourceQuestionEnlargement question={enlargedQuestion} lang={lang} onClose={() => setEnlargedQuestion(null)} />}
    </div>
  );
}

/** A read-only view of the same source crops, without changing quiz state. */
export function SourceQuestionEnlargement({ question, lang, onClose }: { question: ExtractedQuestion; lang: Language; onClose: () => void }) {
  const titleId = useId();
  const isZh = lang === 'zh';
  const printedNumber = question.printedNumber ?? question.number;
  const sections = [
    { id: 'context', label: isZh ? '阅读材料 / 共用题干' : 'Passage / shared instructions', images: question.contextImages, text: question.contextText },
    { id: 'stem', label: isZh ? '原卷题目' : 'Original question', images: question.stemImages, text: question.stemText },
    ...question.options.map(option => ({ id: `option-${option.letter}`, label: `${isZh ? '选项' : 'Option'} ${option.letter}`, images: option.images, text: option.text })),
  ].filter(section => section.images?.length || section.text?.trim());

  return <PracticeDialog labelledBy={titleId} onClose={onClose}
    className="relative flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-2xl">
    <div className="flex shrink-0 items-start justify-between gap-4 border-b border-blue-100 px-4 py-3 sm:px-6 sm:py-4">
      <div className="min-w-0"><h2 id={titleId} className="text-base font-semibold text-blue-950">{isZh ? `原卷第 ${printedNumber} 题` : `Original question ${printedNumber}`}</h2>
        <p id={`${titleId}-instructions`} className="mt-1 text-xs leading-relaxed text-slate-500">{isZh ? '按原始图片尺寸显示。可向左右、上下滑动或滚动查看。' : 'Original image size. Swipe or scroll across and down to read the full source.'}</p></div>
      <button type="button" onClick={onClose} aria-label={isZh ? '关闭放大的原题' : 'Close enlarged source question'}
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-blue-700 hover:bg-blue-50"><X size={21} /></button>
    </div>
    <div tabIndex={0} role="region" aria-label={isZh ? '放大的原题内容' : 'Enlarged original source content'} aria-describedby={`${titleId}-instructions`}
      className="min-h-0 flex-1 overflow-auto overscroll-contain p-4 focus-visible:outline-offset-[-2px] sm:p-6">
      {question.practiceSupplement && <p role="note" className="mb-5 max-w-prose rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">{isZh ? '选项 B、C、D 为 APPLY FOR CHINA 补充的练习选项，并非原卷选项。' : 'Choices B, C and D were added by Apply for China for practice; they are not original paper choices.'}</p>}
      <div className="w-max min-w-full space-y-8">
        {sections.map(section => <section key={section.id} className="space-y-3" aria-label={section.label}>
          <h3 className="text-xs font-semibold text-blue-700">{section.label}</h3>
          {section.images?.length ? <div className="space-y-3"><SourceImages images={section.images} originalSize label={`${isZh ? '原卷第' : 'Original question'} ${printedNumber}, ${section.label}`} /></div>
            : <p className="max-w-prose whitespace-pre-wrap text-lg leading-8 text-slate-900">{section.text}</p>}
        </section>)}
      </div>
    </div>
  </PracticeDialog>;
}
