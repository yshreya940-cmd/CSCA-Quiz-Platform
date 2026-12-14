import React from 'react';
import {ArrowUpRight,Play} from 'lucide-react';
import type {Language,QuizMode,Subject,UserProgress} from '../types/csca';
import {OFFICIAL_SYLLABI} from '../data/syllabusData';
import {siteImages} from '../data/siteImages';

interface SubjectPracticeProps {
  lang:Language;
  userProgress:UserProgress;
  onStartQuiz:(mode:QuizMode,subject:Subject|'All',options?:{moduleTitle?:string;count?:number;timeLimit?:number})=>void;
  onNavigate:(tab:string)=>void;
  onOpenPastPapers?:()=>void;
}

export function SubjectPractice({lang,userProgress,onStartQuiz,onNavigate,onOpenPastPapers}:SubjectPracticeProps){
  const isZh=lang==='zh';
  const subjects:Subject[]=['Mathematics','Physics','Chemistry','Professional Chinese'];
  const openPastPapers=()=>onOpenPastPapers?onOpenPastPapers():onNavigate('mock');
  const subjectImages: Record<Subject, string> = {
    Mathematics: siteImages.mathematics,
    Physics: siteImages.physics,
    Chemistry: siteImages.chemistry,
    'Professional Chinese': siteImages.chinese,
  };
  return (
    <div className="pb-16">
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold text-blue-950 tracking-tight">
              {isZh ? '分科练习' : 'Practice by subject'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              {isZh ? '选择一门科目，巩固大纲考点，或练习原卷真题。' : 'Choose a subject, focus on a syllabus topic, or work through original past papers.'}
            </p>
          </div>

          <button
            onClick={() => onNavigate('syllabus')}
            className="text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 px-4 py-2.5 rounded-xl border border-blue-200 flex items-center gap-1.5 transition-colors self-start sm:self-auto"
          >
            <span>{isZh ? '查看 2025 官方考试大纲' : '2025 Syllabus Explorer'}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 4 Spacious Image Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
          {subjects.map((subj) => {
            const syllabus = OFFICIAL_SYLLABI[subj];
            const stats = userProgress.subjectStats[subj] || { attempted: 0, correct: 0, highestScore: 0, testsTaken: 0 };
            const cardImg = subjectImages[subj];

            return (
              <div
                key={subj}
                className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm flex flex-col justify-between transition-all hover:shadow-xl hover:border-slate-300 group"
              >
                {/* Visual Image Header (Generous height) */}
                <div className="relative h-52 sm:h-56 overflow-hidden">
                  <img
                    src={cardImg}
                    alt={subj}
                    loading="lazy"
                    decoding="async"
                    className="csca-subject-photo w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-blue-950/90 via-blue-950/5 to-transparent"></div>
                  
                  {/* Badges on Image */}
                  <div className="absolute top-4 left-4 right-4 flex items-center justify-between">
                    <span className="px-3 py-1 rounded-xl bg-black/60 backdrop-blur-md text-white text-xs font-mono font-semibold border border-white/20">
                      {syllabus.code}
                    </span>
                    <span className="px-3 py-1 rounded-xl bg-white/95 text-slate-900 text-xs font-bold shadow-md">
                      {syllabus.durationMinutes} min · {syllabus.totalQuestions} Qs
                    </span>
                  </div>

                  <div className="absolute bottom-4 left-4 right-4">
                    <h3 className="text-2xl font-black text-white tracking-tight">
                      {subj}
                    </h3>
                  </div>
                </div>

                {/* Card Content (Clean & Spacious) */}
                <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between space-y-6">
                  {/* Clean Module Pills */}
                  <div>
                    <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
                      {isZh ? '大纲考点模块' : 'Key Modules'}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {syllabus.modules.map((m, mIdx) => (
                        <button
                          key={mIdx}
                          onClick={() => onStartQuiz('topic', subj, { moduleTitle: m.titleEn, count: 5 })}
                          className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200/80 text-xs font-medium transition-colors"
                        >
                          {isZh ? m.titleZh : m.titleEn}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Minimal Stats */}
                  <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>
                      {isZh ? '练习次数: ' : 'Sessions: '}
                      <strong className="text-slate-900">{stats.testsTaken || 0}</strong>
                    </span>
                    <span>
                      {isZh ? '已完成: ' : 'Completed: '}
                      <strong className="text-slate-900">{stats.attempted} Qs</strong>
                    </span>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-3 pt-2">
                    <button
                      onClick={openPastPapers}
                      className="flex-1 py-3.5 px-4 bg-slate-900 hover:bg-blue-600 text-white rounded-2xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-md active:scale-98"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      <span>{isZh ? '查看历年真题' : 'View past papers'}</span>
                    </button>

                    <button
                      onClick={() => onStartQuiz('topic', subj, { count: 5 })}
                      className="py-3.5 px-5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs sm:text-sm font-semibold transition-colors"
                    >
                      {isZh ? '专项 5 题' : '5-Q Drill'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

    </div>
  );
}
