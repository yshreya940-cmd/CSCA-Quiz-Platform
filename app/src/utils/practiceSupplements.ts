import data from '../data/extractedQuestions.json';
import type {ExtractedPaper, ExtractedQuestion} from '../types/extractedQuestions';

const revisions = new Map((data.papers as ExtractedPaper[]).flatMap(paper => paper.questions)
  .filter(question => question.practiceSupplement)
  .map(question => [question.practiceSupplement!.originalQuestionId, question]));

// Preserve the saved ID, original crop and grading snapshot. Added choices can
// still be displayed in an older attempt without retroactively assigning a key.
export function practiceQuestionForDisplay(original: ExtractedQuestion) {
  const revision = revisions.get(original.id);
  if (!revision) return {question: original, legacySupplement: false};
  return {question: {...original, options: revision.options, optionsIncludedInStem: false,
    practiceSupplement: revision.practiceSupplement}, legacySupplement: true};
}
