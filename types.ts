
export interface Draw {
  digits: number[]; // e.g., [1, 2, 3, 4]
  full: string;     // e.g., "1234"
}

export interface PairInfo {
  pair: string;
  positions: string;
  frequency: number;
}

export interface DigitDelay {
  digit: number;
  delay: number;
  racha: number; // For Grupo C logic
}

export interface PatternStats {
  pachasPercent: number;
  noPachasPercent: number;
  rep1Percent: number;
  rep2Percent: number;
}

export interface AuditResult<T> {
  step: number;
  data: T;
  verified: boolean;
}
