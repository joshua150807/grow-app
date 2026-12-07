export type AnswerKind = 'leitfragen' | 'feedback';

export type AnswerQualityInput = {
  kind: AnswerKind;
  answer: string;
  /** The question that was answered (Leitfragen). */
  questionText?: string;
  /** The user's other answers, to catch "same text everywhere". */
  otherAnswers?: string[];
  /** Yes/no style questions: a short honest answer (e.g. "Ja, absolut.") is enough. */
  relaxedLength?: boolean;
};

export type AnswerQualityVerdict = 'approve' | 'reject' | 'uncertain';

export type AnswerQualityResult = {
  verdict: AnswerQualityVerdict;
  /** 0 (spam) … 1 (clearly genuine). */
  score: number;
  /** Machine-readable reason codes, e.g. 'too_short', 'keyboard_mash'. */
  reasons: string[];
  /** Which evaluator made the final call. */
  source: 'rules' | 'ai' | 'fallback';
};

export type AnswerQualityEvaluator = {
  evaluate(input: AnswerQualityInput): Promise<AnswerQualityResult>;
};
