import { FrqTypeNames, type FrqType } from '@ayc/content';

export function frqDisplayLabel(frqType: FrqType | undefined, points: number) {
  const typeName = frqType ? FrqTypeNames[frqType] : undefined;
  const pointLabel = `${points} ${points === 1 ? 'point' : 'points'}`;
  return typeName
    ? `Exam FRQ: ${typeName}, ${pointLabel}`
    : `Short-answer practice, ${pointLabel}`;
}
