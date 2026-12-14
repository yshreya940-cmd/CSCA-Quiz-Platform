import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Header} from '../components/Header';
import {PracticeHub} from '../components/PracticeHub';
import {SubjectPractice} from '../components/SubjectPractice';
import type {Language,UserProgress} from '../types/csca';
import '../index.css';

const stats={attempted:0,correct:0,highestScore:0,latestScore:0,testsTaken:0};
const emptyProgress:UserProgress={candidateId:'',candidateName:'',applicationType:'Self-Funded',registeredSubjects:[],sessionsHistory:[],mistakeBook:[],totalQuestionsAttempted:0,totalCorrect:0,streakDays:0,lastActiveDate:'',moduleMastery:{},subjectStats:{Mathematics:{...stats},Physics:{...stats},Chemistry:{...stats},'Professional Chinese':{...stats}}};

function Preview(){
  const [lang,setLang]=useState<Language>(new URLSearchParams(location.search).get('lang')==='zh'?'zh':'en');
  const [view,setView]=useState<'home'|'subjects'>(new URLSearchParams(location.search).get('view')==='subjects'?'subjects':'home');
  const zh=lang==='zh';
  const changeView=(next:'home'|'subjects')=>{setView(next);window.history.replaceState(null,'',`?view=${next}&lang=${lang}`);window.scrollTo({top:0,behavior:'instant'});};
  const openPractice=()=>window.open('https://csca.applyforchina.com/','_blank','noopener,noreferrer');
  const navigate=(tab:string)=>tab==='subjects'?changeView('subjects'):tab==='hub'?changeView('home'):openPractice();
  const toggleLanguage=()=>{const next=lang==='en'?'zh':'en';setLang(next);window.history.replaceState(null,'',`?view=${view}&lang=${next}`);};
  return <div className="guide-preview-shell">
    <Header currentTab={view==='home'?'hub':'subjects'} onTabChange={navigate} lang={lang} onToggleLang={toggleLanguage} userProgress={emptyProgress} mistakeCount={0} accountControl={<span className="hidden text-[8px] font-semibold tracking-widest text-blue-500 sm:inline" title={zh?'本地预览 · 尚未发布':'Local preview · Not published'}>{zh?'本地预览':'LOCAL PREVIEW'}</span>}/>
    <main className="guide-preview-main" data-view={view}>{view==='subjects'?<SubjectPractice lang={lang} userProgress={emptyProgress} onStartQuiz={openPractice} onNavigate={navigate} onOpenPastPapers={openPractice}/>:<PracticeHub lang={lang} userProgress={emptyProgress} completedSessions={0} mistakeCount={0} verifiedQuestions={0} onStartQuiz={openPractice} onNavigate={navigate} onOpenPastPapers={openPractice}/>}</main>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Preview/>);
