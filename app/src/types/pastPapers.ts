import type { Subject } from './csca';
import type { ExtractedQuestion } from './extractedQuestions';

export interface PaperDocument {
  id: string;
  label: string;
  language: 'en' | 'zh' | 'bilingual';
  url: string;
  filename: string;
  pageCount: number;
  sha256: string;
  mimeType?: string;
  containsSolutions?: boolean;
  practiceUnavailable?: boolean;
  solutionsStartPage?: number;
  questionCount?: number | null;
  questionNumbers?: number[];
  optionLetters?: string[];
  notes?: string;
}

export interface PastPaper {
  id: string;
  title: string;
  session: string;
  date: string;
  subject: Subject;
  track?: 'STEM' | 'Humanities';
  durationMinutes: number;
  questionCount: number | null;
  questionNumbers?: number[];
  lastQuestionNumber?: number;
  practiceUnavailable?: boolean;
  optionLetters?: string[];
  variants: PaperDocument[];
  answers: PaperDocument[];
  notes?: string;
}

export interface PaperAttempt {
  id: string;
  paperId: string;
  variantId: string;
  startedAt: number;
  deadline: number | null;
  completedAt: number | null;
  answers: Record<string, string>;
  flagged: string[];
  selectedQuestion: string;
  page: number;
  mode?: 'mock' | 'daily' | 'topic' | 'mistake';
  questionIds?: string[];
  moduleTitle?: string;
  grading?: SourceGradeResponse;
  sourceQuestions?: ExtractedQuestion[];
}

export interface SourceGradeResult {
  status: 'correct' | 'incorrect' | 'unanswered' | 'ungraded';
  correctAnswer?: string;
  source?: string;
  notes?: string;
}

export interface SourceGradeResponse {
  results: Record<string, SourceGradeResult>;
  summary: {
    total: number;
    answered: number;
    verified: number;
    correct: number;
    incorrect: number;
    unanswered: number;
    ungraded: number;
    score: number | null;
  };
}
