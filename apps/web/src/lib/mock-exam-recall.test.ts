import { describe, expect, it } from 'vitest';
import { isRecallStem } from './mock-exam-recall';

describe('isRecallStem', () => {
  it.each([
    'An activator bound to a distant eukaryotic regulatory sequence increases transcription from a gene’s promoter. What is that sequence called?',
    'Bacteria take up an engineered plasmid from their surroundings. What is this process called?',
    'What is the name for a conditioned response weakening after the conditioned stimulus appears repeatedly without the unconditioned stimulus?',
    'What term describes the lowest stimulus intensity detected half the time?',
    'Which term describes salivation that occurs naturally when food appears, without prior conditioning?',
    'Across several decades, adults in a country earn higher average scores on the same standardized reasoning test. Which term names this population-level rise?',
    'Consider this experimental result. What is that effect called? Explain the mechanism.',
  ])('flags recall stem: %s', (stem) => {
    expect(isRecallStem(stem)).toBe(true);
  });

  it.each([
    'Which memory process best explains why the sleep group recalled more word pairs than the awake group?',
    'Based on these data, which prediction about the enhancer’s target gene is best supported?',
    'What is the percent change in mean rate as pH shifts from 7 to 8?',
    'A 2 kg ball has 25 J of kinetic energy. What is the magnitude of its momentum?',
    'Which language component determines whether “bank” refers to a river edge or a financial institution?',
    'Before a championship game, Mateo’s heart races and his attention sharpens. He describes the pressure as manageable and says it helps him play better than he does in practice. Which term best describes his stress experience?',
  ])('keeps application stem: %s', (stem) => {
    expect(isRecallStem(stem)).toBe(false);
  });
});

describe('bank-derived fixtures', () => {
  it.each([
    // AP Biology: a 10-month-old repeats "ba-ba-ba"-style sounds.
    'A 10-month-old repeats sounds like \'ba-ba-ba\'. Which term describes this pattern?',
    // AP Psychology: subject uses term-naming climate & a distinctive trial.
    'Which term describes the blink to the tone alone after pairings?',
  ])('flags a real recall MCQ from the bank: %s', (stem) => {
    expect(isRecallStem(stem)).toBe(true);
  });

  it.each([
    // AP Physics: a data display asks which figure to use, not a label.
    'A student wants one figure that compares how the still-air and fan samples cooled. Which display best shows both treatments cooling to a common room temperature over time?',
    // AP Biology: a prediction from a table.
    'Water samples in still air and moving air are held in the same room, and the moving-air samples cool faster. Which result in the table is most consistent with that claim?',
  ])('does not flag a real application MCQ from the bank: %s', (stem) => {
    expect(isRecallStem(stem)).toBe(false);
  });
});
