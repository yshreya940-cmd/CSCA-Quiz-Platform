import React from 'react';
import { 
  Clock, 
  Award, 
  Flame, 
  Sparkles, 
  BookOpen, 
  ChevronRight,
  Zap,
  Target,
  ArrowUpRight,
  FileCheck,
  ArrowDownRight
} from 'lucide-react';
import { Subject, Language, UserProgress, QuizMode } from '../types/csca';
import {siteImages} from '../data/siteImages';
import {ExamGuide} from './ExamGuide';

interface PracticeHubProps {
  lang: Language;
  userProgress: UserProgress;
  onStartQuiz: (mode: QuizMode, subject: Subject | 'All', options?: { moduleTitle?: string; count?: number; timeLimit?: number }) => void;
  onNavigate: (tab: string) => void;
  onOpenPastPapers?: () => void;
  completedSessions?: number;
  mistakeCount?: number;
  verifiedQuestions?: number;
}

export const PracticeHub: React.FC<PracticeHubProps> = ({
  lang,
  userProgress,
  onStartQuiz,
  onNavigate,
  onOpenPastPapers,
  completedSessions,
  mistakeCount,
  verifiedQuestions,
}) => {
  const isZh = lang === 'zh';
  const openPastPapers = () => onOpenPastPapers ? onOpenPastPapers() : onNavigate('mock');

  const unresolvedCount = mistakeCount ?? userProgress.mistakeBook.filter(item => !item.resolved).length;

  const accuracyDenominator = verifiedQuestions ?? userProgress.totalQuestionsAttempted;
  const accuracy = accuracyDenominator > 0
    ? Math.round((userProgress.totalCorrect / accuracyDenominator) * 100)
    : null;

  return (
    <div className="space-y-14 pb-16 sm:space-y-20 sm:pb-24">
      <div>
        <section className="csca-hero" aria-labelledby="practice-hero-title">
          <img src={siteImages.banner} alt="" className="csca-hero__photo" fetchPriority="high" />
          <div className="csca-hero__overlay" />
          <div className="csca-hero__content">
            <span className="csca-hero__eyebrow">
              <span className="h-2.5 w-2.5 bg-blue-300" aria-hidden="true" />
              {isZh ? '从这里，迈向你的理想' : 'YOUR CSCA JOURNEY'}
            </span>
            <h1 id="practice-hero-title" className="csca-hero__title">
              <span>{isZh ? '每一次练习，' : 'A clearer path to'}</span>
              <em>{isZh ? '离梦想更近一步。' : 'your CSCA success.'}</em>
            </h1>
            <p className="csca-hero__body">
              {isZh
                ? '从历年原卷开始，巩固各科知识，记录每一步进步。以自己的节奏，为下一场考试做好准备。'
                : 'Practice original past papers, build your subject knowledge, and walk into your next exam with confidence.'}
            </p>
            <div className="flex flex-wrap items-center gap-x-7 gap-y-5"><button type="button" onClick={openPastPapers} className="csca-hero__cta">
              <span>{isZh ? '开始真题练习' : 'Explore past papers'}</span>
              <ArrowDownRight className="h-5 w-5" strokeWidth={1.7} />
            </button>
            <a href="#exam-guide" className="inline-flex items-center gap-2 text-sm font-medium text-blue-100 underline decoration-blue-200/50 underline-offset-4 hover:text-white">{isZh?'第一次了解 CSCA？从这里开始':'New to CSCA? Start here'}<ArrowDownRight size={15}/></a></div>
            <p className="csca-hero__note">{isZh ? '原卷真题 · 专项练习 · 稳步进步' : 'Original papers · Focused practice · Steady progress'}</p>
          </div>
        </section>

        <div className="grid grid-cols-2 gap-x-6 gap-y-6 border-b border-blue-100 py-8 sm:grid-cols-4 sm:py-9">
          <div className="space-y-1 sm:border-r sm:border-blue-100">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{isZh ? '累计做题' : 'Questions practiced'}</p>
            <p className="text-3xl font-semibold tracking-tight text-blue-950">{userProgress.totalQuestionsAttempted}</p>
          </div>
          <div className="space-y-1 sm:border-r sm:border-blue-100">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{isZh ? '正确率' : 'Accuracy'}</p>
            <p className="text-3xl font-semibold tracking-tight text-blue-700">{accuracy ?? '—'}{accuracy !== null && <span className="ml-0.5 text-lg">%</span>}</p>
          </div>
          <div className="space-y-1 sm:border-r sm:border-blue-100">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{isZh ? '完成练习' : 'Completed sessions'}</p>
            <p className="text-3xl font-semibold tracking-tight text-blue-950">{completedSessions ?? userProgress.sessionsHistory.filter(session => session.isCompleted).length}</p>
          </div>
          <div className="space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{isZh ? '连续备考' : 'Daily streak'}</p>
            <p className="flex items-center gap-2 text-3xl font-semibold tracking-tight text-blue-700"><Flame className="h-5 w-5" strokeWidth={1.7} />{userProgress.streakDays}<span className="text-sm font-medium text-slate-400">{isZh ? '天' : 'days'}</span></p>
          </div>
        </div>
      </div>

      <ExamGuide lang={lang} onStartPractice={openPastPapers}/>

      {/* SECTION 2: 4 Practice Modes (Clean, Airy & Scannable) */}
      <section id="practice-modes" className="space-y-6 scroll-mt-40">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            {isZh ? '快速练习模式' : 'Practice Modes'}
          </h2>
          <button type="button" onClick={()=>onNavigate('subjects')} className="inline-flex items-center gap-2 text-sm font-semibold text-blue-700 hover:text-blue-900">{isZh?'按科目练习':'Practice by subject'}<ArrowUpRight size={15}/></button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { title: isZh ? '每日速练' : 'Daily practice', description: isZh ? '每天留一点时间，稳步巩固各科知识。' : 'A little practice, a stronger foundation.', detail: isZh ? '10 道题 · 15 分钟' : '10 questions · 15 minutes', action: isZh ? '开始练习' : 'Start practicing', icon: Zap, run: () => onStartQuiz('daily', 'All', { count: 10, timeLimit: 900 }) },
            { title: isZh ? '历年真题' : 'Past papers', description: isZh ? '按原卷逐题练习，熟悉真实考试题型。' : 'Get familiar with the original exam questions.', detail: isZh ? '原卷试题' : 'Original exam questions', action: isZh ? '浏览真题' : 'Browse papers', icon: Award, run: openPastPapers },
            { title: isZh ? 'AI 学习辅导' : 'AI tutor', description: isZh ? '围绕原卷问题，梳理解题思路与知识点。' : 'Work through the ideas behind source questions.', detail: isZh ? '理解每一步' : 'Understand every step', action: isZh ? '打开辅导' : 'Meet your tutor', icon: Sparkles, run: () => onNavigate('ai-tutor') },
            { title: isZh ? '错题本' : 'Mistake notebook', description: isZh ? '回顾做错的题目，有针对性地巩固。' : 'Turn the questions you missed into progress.', detail: `${unresolvedCount} ${isZh ? '道待复习' : 'questions to revisit'}`, action: isZh ? '复习错题' : 'Review mistakes', icon: BookOpen, run: () => onNavigate('mistakes') },
          ].map(mode => <button key={mode.title} type="button" onClick={mode.run}
            className="group flex flex-col rounded-2xl border border-blue-100 bg-white p-6 text-left transition-all hover:-translate-y-1 hover:border-blue-300 hover:shadow-lg hover:shadow-blue-950/5">
            <mode.icon className="mb-6 h-7 w-7 text-blue-600" strokeWidth={1.5} />
            <span className="mb-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-blue-600">{mode.detail}</span>
            <h3 className="text-lg font-semibold tracking-tight text-blue-950">{mode.title}</h3>
            <p className="mb-6 mt-2 text-sm leading-relaxed text-slate-500">{mode.description}</p>
            <span className="mt-auto flex items-center gap-2 border-t border-blue-50 pt-4 text-xs font-semibold text-blue-700">{mode.action}<ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" /></span>
          </button>)}
        </div>
      </section>

      <section className="rounded-3xl border border-blue-100 bg-white p-6 sm:p-10">
        <div className="flex flex-wrap items-end justify-between gap-5 border-b border-blue-100 pb-7">
          <div><p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-blue-600">{isZh ? '让练习成为习惯' : 'MAKE ROOM FOR PROGRESS'}</p><h2 className="text-2xl font-semibold tracking-tight text-blue-950 sm:text-3xl">{isZh ? '每天一点，稳步向前。' : 'A little practice. A clearer next step.'}</h2></div>
          <button type="button" onClick={() => onNavigate('progress')} className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700 hover:text-blue-900">{isZh ? '查看学习进度' : 'See your progress'}<ArrowUpRight className="h-4 w-4" /></button>
        </div>
        <div className="grid gap-8 pt-8 md:grid-cols-3">
          {[
            { icon: FileCheck, title: isZh ? '从原题开始' : 'Start with the source', body: isZh ? '保留原卷题目、图表与顺序，逐题熟悉考试内容。' : 'Work with original questions, diagrams, and paper order.' },
            { icon: Clock, title: isZh ? '找到自己的节奏' : 'Find your rhythm', body: isZh ? '完整练习一份原卷，或选取少量原题，灵活安排学习时间。' : 'Settle into a full paper, or make time for a shorter source question drill.' },
            { icon: Target, title: isZh ? '带着理解继续前进' : 'Keep what you learn', body: isZh ? '回顾核实答案与错题，让每一次练习都成为下一次的积累。' : 'Revisit verified answers and missed questions before your next practice.' },
          ].map(item => <div key={item.title}><item.icon className="mb-4 h-6 w-6 text-blue-600" strokeWidth={1.5} /><h3 className="text-sm font-semibold text-blue-950">{item.title}</h3><p className="mt-2 text-sm leading-relaxed text-slate-500">{item.body}</p></div>)}
        </div>
      </section>
    </div>
  );
};
