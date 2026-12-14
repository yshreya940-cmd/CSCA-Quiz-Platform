import React from 'react';
import { Home, BookOpen, BarChart3, Files, Sparkles, FileText, Bookmark, Globe } from 'lucide-react';
import { Language, UserProgress } from '../types/csca';
import { CscaLogo } from './CscaLogo';
import { AuthButton } from '../auth/AuthButton';

interface HeaderProps {
  currentTab: string;
  onTabChange: (tab: string) => void;
  lang: Language;
  onToggleLang: () => void;
  userProgress: UserProgress;
  mistakeCount?: number;
  accountControl?: React.ReactNode;
}

export const Header: React.FC<HeaderProps> = ({ currentTab, onTabChange, lang, onToggleLang, userProgress, mistakeCount, accountControl }) => {
  const isZh = lang === 'zh';
  const navItems = [
    { id: 'hub', labelEn: 'Home', labelZh: '首页', icon: Home },
    { id: 'mock', labelEn: 'Past Papers', labelZh: '历年真题', icon: Files },
    { id: 'subjects', labelEn: 'Subjects', labelZh: '分科练习', icon: BookOpen },
    { id: 'ai-tutor', labelEn: 'AI Tutor', labelZh: 'AI 辅导', icon: Sparkles },
    { id: 'progress', labelEn: 'Progress', labelZh: '学习进度', icon: BarChart3 },
    { id: 'syllabus', labelEn: 'Syllabus', labelZh: '考试大纲', icon: FileText },
    { id: 'mistakes', labelEn: 'Mistakes', labelZh: '错题本', icon: Bookmark,
      badge: mistakeCount ?? userProgress.mistakeBook.filter(item => !item.resolved).length },
  ];

  const navigation = (mobile: boolean) => (
    <nav aria-label={isZh ? '主导航' : 'Main navigation'}
      className={mobile ? 'csca-mobile-nav flex items-center gap-1 overflow-x-auto px-4 py-2 sm:px-6 2xl:hidden' : 'hidden items-center gap-0.5 2xl:flex'}>
      {navItems.map(item => {
        const Icon = item.icon;
        const active = currentTab === item.id;
        return <button key={item.id} type="button" onClick={() => onTabChange(item.id)}
          aria-current={active ? 'page' : undefined}
          className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2.5 text-[13px] font-semibold transition-colors ${active ? 'bg-blue-50 text-blue-700' : 'text-slate-500 hover:bg-blue-50/60 hover:text-blue-700'}`}>
          <Icon className={`h-4 w-4 shrink-0 ${mobile ? '' : 'hidden 2xl:block'}`} strokeWidth={1.8} />
          <span>{isZh ? item.labelZh : item.labelEn}</span>
          {typeof item.badge === 'number' && item.badge > 0 && <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-blue-100 px-1 py-0.5 text-[9px] font-bold text-blue-700">{item.badge}</span>}
        </button>;
      })}
    </nav>
  );

  return <header className="sticky top-0 z-40 border-b border-blue-100/80 bg-white">
    <div className="mx-auto flex min-h-[86px] max-w-[1440px] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-10">
      <button type="button" onClick={() => onTabChange('hub')} aria-label={isZh ? '返回练习首页' : 'Go to practice home'}
        className="group inline-flex shrink-0 items-center gap-2.5 rounded-lg text-left sm:gap-3">
        <span className="hidden min-[360px]:block"><CscaLogo size="md" /></span>
        <span className="block">
          <span className="block whitespace-nowrap text-[17px] font-extrabold leading-tight tracking-[-0.045em] text-blue-950 transition-colors group-hover:text-blue-700 sm:text-[21px]">CSCA PRACTICE</span>
          <span className="mt-1 block whitespace-nowrap text-[8px] font-semibold tracking-[0.16em] text-blue-600 sm:text-[9px]">by APPLY FOR CHINA</span>
        </span>
      </button>
      {navigation(false)}
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
      {accountControl ?? <AuthButton lang={lang} />}
      <button type="button" onClick={onToggleLang} title={isZh ? 'Switch to English' : '切换为中文'}
        className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-blue-100 px-2.5 py-2.5 text-xs font-semibold text-blue-900 transition-colors hover:border-blue-300 hover:bg-blue-50 sm:px-3">
        <Globe className="h-4 w-4 shrink-0" strokeWidth={1.8} />
        <span>{isZh ? 'English' : '中文'}</span>
      </button>
      </div>
    </div>
    <div className="border-t border-blue-50 2xl:hidden">{navigation(true)}</div>
  </header>;
};
