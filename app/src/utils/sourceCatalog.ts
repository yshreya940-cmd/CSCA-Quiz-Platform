import catalog from '../data/pastPapers.json';
import extractionData from '../data/extractedQuestions.json';
import type { Language } from '../types/csca';
import type { ExtractedPaper } from '../types/extractedQuestions';
import type { PaperDocument, PastPaper } from '../types/pastPapers';
import { extractionAvailability } from './extractionAvailability';

export const sourcePapers = catalog.papers as PastPaper[];
export const sourceExtractions = extractionData.papers as ExtractedPaper[];
export const sourceByVariant = new Map(sourceExtractions.map(entry => [entry.variantId, entry]));

export function preferredSourceVariant(paper: PastPaper, lang: Language): PaperDocument | undefined {
  const ready = paper.variants.filter(variant => extractionAvailability(paper, variant, sourceByVariant.get(variant.id)).ready);
  return ready.find(variant => variant.language === lang && !variant.containsSolutions) ??
    ready.find(variant => variant.language === lang) ?? ready.find(variant => variant.language === 'bilingual') ?? ready[0];
}
