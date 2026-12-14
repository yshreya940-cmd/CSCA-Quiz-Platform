import React, { useMemo, useState } from 'react';
import { Header } from './components/Header';
import { PracticeHub } from './components/PracticeHub';
import { ProgressDashboard } from './components/ProgressDashboard';
import { SyllabusExplorer } from './components/SyllabusExplorer';
import { AiGeneratorTutor } from './components/AiGeneratorTutor';
import { MistakeNotebook, collectMistakes } from './components/MistakeNotebook';
import type { Language, QuizMode, Subject, UserProgress } from './types/csca';
import type { SourcePracticeRequest } from './utils/sourcePractice';
import { sourcePapers } from './utils/sourceCatalog';
import { useSourceAttempts } from './hooks/useSourceAttempts';
import { useAuth } from './auth/AuthProvider';
import { PastPapers } from './components/PastPapers';
import {AuthGate} from './auth/AuthGate';
import {SubjectPractice} from './components/SubjectPractice';

const subjects: Subject[] = ['Mathematics', 'Physics', 'Chemistry', 'Professional Chinese'];

function Dashboard({lang,setLang}: {lang:Language;setLang:React.Dispatch<React.SetStateAction<Language>>}) {
  const [currentTab, setCurrentTab] = useState('hub');
  const [practiceRequest, setPracticeRequest] = useState<SourcePracticeRequest | null>(null);
  const [reviewAttemptId, setReviewAttemptId] = useState<string | null>(null);
  const source = useSourceAttempts();
  const { user } = useAuth();
  const completed = source.attempts.filter(attempt => attempt.completedAt !== null);
  const mistakeCount = useMemo(() => collectMistakes(source.attempts).filter(item => item.consecutiveCorrect < 2).length, [source.attempts]);
  const verified = completed.reduce((sum, attempt) => sum + (attempt.grading?.summary.verified ?? 0), 0);
  const progress = useMemo<UserProgress>(() => {
    const subjectStats = Object.fromEntries(subjects.map(subject => {
      const sessions = completed.filter(attempt => sourcePapers.find(paper => paper.id === attempt.paperId)?.subject === subject);
      const scores = sessions.flatMap(attempt => attempt.grading?.summary.score == null ? [] : [attempt.grading.summary.score]);
      return [subject, {
        attempted: sessions.reduce((sum, attempt) => sum + Object.keys(attempt.answers).length, 0),
        correct: sessions.reduce((sum, attempt) => sum + (attempt.grading?.summary.correct ?? 0), 0),
        testsTaken: sessions.length, highestScore: scores.length ? Math.max(...scores) : 0, latestScore: scores.at(-1) ?? 0,
      }];
    })) as UserProgress['subjectStats'];
    const days = new Set(completed.filter(attempt => Object.keys(attempt.answers).length).map(attempt => new Date(attempt.completedAt!).toDateString()));
    const date = new Date();
    if (!days.has(date.toDateString())) date.setDate(date.getDate() - 1);
    let streak = 0;
    while (days.has(date.toDateString())) { streak++; date.setDate(date.getDate() - 1); }
    return {
      candidateId: user?.id ?? '', candidateName: user?.user_metadata?.full_name ?? '', candidateEmail: user?.email,
      applicationType: 'Self-Funded', registeredSubjects: subjects, sessionsHistory: [], mistakeBook: [], moduleMastery: {},
      totalQuestionsAttempted: completed.reduce((sum, attempt) => sum + Object.keys(attempt.answers).length, 0),
      totalCorrect: completed.reduce((sum, attempt) => sum + (attempt.grading?.summary.correct ?? 0), 0),
      subjectStats, streakDays: streak, lastActiveDate: completed.length ? new Date(Math.max(...completed.map(attempt => attempt.completedAt!))).toISOString().slice(0, 10) : '',
    };
  }, [source.attempts, user]);

  function navigate(tab: string) {
    setPracticeRequest(null); setReviewAttemptId(null); setCurrentTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function launch(request: SourcePracticeRequest) {
    setReviewAttemptId(null); setPracticeRequest(request); setCurrentTab('mock');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function review(id: string) {
    setPracticeRequest(null); setReviewAttemptId(id); setCurrentTab('mock');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function startQuiz(mode: QuizMode, subject: Subject | 'All', options?: { moduleTitle?: string; count?: number; timeLimit?: number }) {
    if (mode === 'mock') return navigate('mock');
    if (mode === 'ai') return navigate('ai-tutor');
    if (mode === 'mistake') return navigate('mistakes');
    launch({ id: crypto.randomUUID(), mode, subject, moduleTitle: options?.moduleTitle, count: options?.count ?? 5,
      timeLimitSeconds: options?.timeLimit ?? (mode === 'daily' ? 900 : 0) });
  }

  return <div className="flex min-h-screen flex-col bg-slate-50 font-sans text-slate-900">
    <Header currentTab={currentTab} onTabChange={navigate} lang={lang} onToggleLang={() => setLang(previous => previous === 'en' ? 'zh' : 'en')} userProgress={progress} mistakeCount={mistakeCount} />
    <main className={`mx-auto w-full flex-1 px-4 pb-16 sm:px-6 lg:px-8 ${currentTab === 'hub' ? 'pt-0' : 'pt-6 sm:pt-8'} ${currentTab === 'mock' ? 'max-w-[1440px]' : 'max-w-7xl'}`}>
      {currentTab !== 'mock' && source.error && <p role="alert" className="my-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">{source.error}</p>}
      {currentTab === 'hub' && <PracticeHub lang={lang} userProgress={progress} completedSessions={completed.length} verifiedQuestions={verified} mistakeCount={mistakeCount} onStartQuiz={startQuiz} onOpenPastPapers={() => navigate('mock')} onNavigate={navigate} />}
      {currentTab === 'subjects' && <SubjectPractice lang={lang} userProgress={progress} onStartQuiz={startQuiz} onOpenPastPapers={()=>navigate('mock')} onNavigate={navigate}/>}
      {currentTab === 'mock' && <PastPapers lang={lang} attempts={source.attempts} loading={source.loading} error={source.error} practiceRequest={practiceRequest} reviewAttemptId={reviewAttemptId} onCreateAttempt={source.createAttempt} onUpdateAttempt={source.updateAttempt} onFinishAttempt={source.finishAttempt} />}
      {currentTab === 'progress' && <ProgressDashboard attempts={source.attempts} lang={lang} onReviewAttempt={review} onPracticeRequest={launch} onNavigateToPractice={() => navigate('hub')} />}
      {currentTab === 'syllabus' && <SyllabusExplorer lang={lang} onLaunchTopicPractice={(subject, moduleTitle) => startQuiz('topic', subject, { moduleTitle, count: 5 })} />}
      {currentTab === 'ai-tutor' && <AiGeneratorTutor lang={lang} onPracticeRequest={launch} />}
      {currentTab === 'mistakes' && <MistakeNotebook attempts={source.attempts} lang={lang} onReviewAttempt={review} onPracticeRequest={launch} onNavigateToPractice={() => navigate('mock')} />}
    </main>
    <footer className="border-t border-blue-100 bg-white px-4 py-6 text-xs text-slate-400"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3"><span>CSCA Practice</span><span>{lang === 'zh' ? '原始试卷 · 原题练习 · 真实进度' : 'Original papers · Source questions · Your practice progress'}</span></div></footer>
  </div>;
}

export default function App(){
  const [lang,setLang]=useState<Language>('en');
  return <AuthGate lang={lang} onToggleLang={()=>setLang(value=>value==='en'?'zh':'en')}><Dashboard lang={lang} setLang={setLang}/></AuthGate>;
}
