import { describe, expect, it } from 'vitest';
import type { Question, Stimulus } from '../src/schema.js';
import { checkStimulusQuality } from '../src/stimulus-quality-rules.js';

const options = [
  { key: 'A', text: 'One', rationale: 'Correct: because.' },
  { key: 'B', text: 'Two', rationale: 'Not quite: because.' },
];

function mcq(id: string, stem: string, stimulusId?: string): Question {
  return {
    id,
    topicId: '1.1',
    kind: 'mcq',
    stem,
    difficulty: 1,
    source: 'generated',
    options,
    answer: 'A',
    ...(stimulusId ? { stimulusId } : {}),
  };
}

function findings(
  rule: 'repeated-linked-stem' | 'repeated-stimulus-sequence',
  questions: Question[],
  stimuli: Stimulus[],
) {
  return checkStimulusQuality('biology', questions, stimuli).filter(
    (finding) => finding.rule === rule,
  );
}

describe('linked stem quality rules', () => {
  it('keeps the exact normalized stem check at three items, not two', () => {
    const questions = [
      mcq('q1', 'Which result best supports the claim?', 's01'),
      mcq('q2', 'Which result best supports the claim?', 's02'),
    ];
    expect(findings('repeated-linked-stem', questions, [])).toHaveLength(0);
    questions.push(mcq('q3', 'Which result best supports the claim?', 's03'));
    const matches = findings('repeated-linked-stem', questions, []);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.questionIds).toEqual(['q1', 'q2', 'q3']);
  });

  it('flags shared stem skeletons after removing linked stimulus vocabulary', () => {
    const examples = [
      {
        id: 'biology-s21',
        nounPhrase: 'warning-cue frequency and feeding behavior',
      },
      {
        id: 'biology-s22',
        nounPhrase: 'light exposure and memory retention',
      },
      {
        id: 'biology-s23',
        nounPhrase: 'salt dosage and seed germination',
      },
    ];
    const questions = examples.map(({ id, nounPhrase }, index) =>
      mcq(
        `skeleton-${index}`,
        `In the ${nounPhrase} experiment, which factor is the independent variable?`,
        id,
      ),
    );
    const stimuli: Stimulus[] = examples.map(({ id, nounPhrase }) => ({
      id,
      title: 'Study',
      body: `The ${nounPhrase} were measured during the experiment.`,
    }));

    const matches = findings('repeated-linked-stem', questions, stimuli);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.questionIds).toEqual([
      'skeleton-0',
      'skeleton-1',
      'skeleton-2',
    ]);
    expect(
      findings(
        'repeated-linked-stem',
        questions.slice(0, 2),
        stimuli.slice(0, 2),
      ),
    ).toHaveLength(0);
  });

  it('skips stem skeletons shorter than three tokens', () => {
    const questions = [
      mcq('short-1', 'Which is best for light?', 'biology-s24'),
      mcq('short-2', 'Which is best for sound?', 'biology-s25'),
      mcq('short-3', 'Which is best for color?', 'biology-s26'),
    ];
    const stimuli: Stimulus[] = [
      {
        id: 'biology-s24',
        title: 'Light',
        body: 'Which is best for light?',
      },
      {
        id: 'biology-s25',
        title: 'Sound',
        body: 'Which is best for sound?',
      },
      {
        id: 'biology-s26',
        title: 'Color',
        body: 'Which is best for color?',
      },
    ];
    expect(findings('repeated-linked-stem', questions, stimuli)).toHaveLength(
      0,
    );
  });

  it('flags the same ordered skeleton sequence in two stimulus sets', () => {
    const firstStimulus: Stimulus = {
      id: 'biology-s31',
      title: 'Study one',
      body: 'The light exposure and recall score response were measured.',
    };
    const secondStimulus: Stimulus = {
      id: 'biology-s32',
      title: 'Study two',
      body: 'The noise level and response time were measured.',
    };
    const questions = [
      mcq(
        'sequence-1a',
        'Which result supports the light exposure claim based on recall score?',
        firstStimulus.id,
      ),
      mcq(
        'sequence-1b',
        'Which measure best represents the light exposure response?',
        firstStimulus.id,
      ),
      mcq(
        'sequence-2a',
        'Which result supports the noise level claim based on response time?',
        secondStimulus.id,
      ),
      mcq(
        'sequence-2b',
        'Which measure best represents the noise level response?',
        secondStimulus.id,
      ),
    ];
    const stimuli = [firstStimulus, secondStimulus];
    const matches = findings('repeated-stimulus-sequence', questions, stimuli);
    expect(matches).toHaveLength(1);
    expect(matches[0]?.stimulusIds).toEqual(['biology-s31', 'biology-s32']);
    expect(matches[0]?.questionIds).toEqual([
      'sequence-1a',
      'sequence-1b',
      'sequence-2a',
      'sequence-2b',
    ]);

    const reordered = [...questions.slice(0, 2), questions[3]!, questions[2]!];
    expect(
      findings('repeated-stimulus-sequence', reordered, stimuli),
    ).toHaveLength(0);
  });
});
