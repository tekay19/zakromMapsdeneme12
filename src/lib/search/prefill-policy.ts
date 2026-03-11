type AdaptDeepPrefillBudgetArgs = {
  normalizedKeyword: string;
  tierBudget: number;
  heatScore: number;
  adaptiveEnabled: boolean;
};

export function scoreQuerySpecificity(normalizedKeyword: string): number {
  const words = normalizedKeyword.split(" ").filter(Boolean);
  const uniqueWords = new Set(words);
  const longWordCount = words.filter((word) => word.length >= 6).length;
  const numericSignals = words.filter((word) => /\d/.test(word)).length;

  let score = 0;
  if (uniqueWords.size >= 2) score += 35;
  if (uniqueWords.size >= 3) score += 15;
  score += Math.min(20, longWordCount * 6);
  score += Math.min(10, numericSignals * 5);
  if (words.length === 1) score -= 25;

  return Math.max(0, Math.min(100, score));
}

export function adaptDeepPrefillBudget(args: AdaptDeepPrefillBudgetArgs): number {
  const hardCapByTier = Math.max(1, Math.floor(args.tierBudget));
  if (!args.adaptiveEnabled) return hardCapByTier;

  const specificity = scoreQuerySpecificity(args.normalizedKeyword);
  const broadMultiplier = specificity < 30 ? 0.8 : specificity < 55 ? 0.9 : 1;
  const heatMultiplier = args.heatScore >= 40 ? 0.75 : args.heatScore >= 15 ? 0.85 : 1;
  const adapted = Math.floor(hardCapByTier * broadMultiplier * heatMultiplier);

  return Math.max(1, Math.min(hardCapByTier, adapted));
}
