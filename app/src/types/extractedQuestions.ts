export interface QuestionCrop {
  url: string;
  width: number;
  height: number;
  page: number;
  bbox?: number[];
}

export interface ExtractedOption {
  letter: string;
  text?: string;
  images?: QuestionCrop[];
}

export interface ExtractedQuestion {
  id: string;
  number: number;
  printedNumber?: string;
  stemText?: string;
  stemImages: QuestionCrop[];
  contextText?: string;
  contextImages?: QuestionCrop[];
  options: ExtractedOption[];
  optionsIncludedInStem?: boolean;
  sourcePages: number[];
  extractionNotes?: string;
  practiceSupplement?: { originalQuestionId: string; addedOptionLetters: string[] };
}

export interface ExtractedPaper {
  paperId: string;
  variantId: string;
  questions: ExtractedQuestion[];
  unavailableQuestions?: { number: number; status?: 'source-missing' | 'extraction-uncertain'; reason: string }[];
  notes?: string;
}

export interface VerifiedAnswer {
  answer: string;
  source: string;
  notes?: string;
  appliesToQuestionId?: string;
}
