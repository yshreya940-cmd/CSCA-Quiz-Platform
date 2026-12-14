export interface AnswerExplanation {
  questionId: string;
  selectedAnswer: string;
  correctAnswer: string;
  canExplain: boolean;
  whyIncorrect: string;
  steps: string[];
  takeaway: string;
  aiGenerated: true;
  modelUsed: string;
}
