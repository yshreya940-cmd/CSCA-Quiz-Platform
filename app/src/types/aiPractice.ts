export interface GeneratedQuestion {
  id: string;
  prompt: string;
  concept: string;
  options: { letter: string; text: string }[];
  correctAnswer: string;
  explanation: string;
}

export interface GeneratedPracticeSet {
  aiGenerated: true;
  variantId: string;
  sourceQuestionId: string;
  sourceTitle: string;
  modelUsed: string;
  questions: GeneratedQuestion[];
}
