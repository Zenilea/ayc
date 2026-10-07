const examFrqTypeNames: Record<string, string> = {
  'interpret-experimental': 'Interpret and evaluate experimental results',
  'interpret-experimental-graphing':
    'Interpret and evaluate experimental results with graphing',
  'scientific-investigation': 'Scientific investigation',
  'conceptual-analysis': 'Conceptual analysis',
  'analyze-model': 'Analyze a model or visual representation',
  'analyze-data': 'Analyze data',
  'mathematical-routines': 'Mathematical routines',
  'translation-between-representations': 'Translation between representations',
  'experimental-design-analysis': 'Experimental design and analysis',
  'qualitative-quantitative-translation':
    'Qualitative/quantitative translation',
  'calculator-active': 'Calculator active',
  'no-calculator': 'No calculator',
  'article-analysis': 'Article analysis',
  'evidence-based': 'Evidence based',
};

export function frqDisplayLabel(frqType: string | undefined, points: number) {
  const typeName = frqType ? examFrqTypeNames[frqType] : undefined;
  const pointLabel = `${points} ${points === 1 ? 'point' : 'points'}`;
  return typeName
    ? `Exam FRQ: ${typeName}, ${pointLabel}`
    : `Short-answer practice, ${pointLabel}`;
}
