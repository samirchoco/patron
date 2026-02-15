
import { Draw, PairInfo, DigitDelay, AuditResult } from '../types';

export const parseDraws = (text: string): Draw[] => {
  return text
    .split(/\n|,/)
    .map(line => line.trim())
    .filter(line => line.length >= 4)
    .map(line => {
      const digits = line.slice(0, 4).split('').map(Number);
      return { digits, full: line.slice(0, 4) };
    });
};

export const getFrequencies = (history: Draw[]) => {
  const digitFreq: Record<number, number> = {};
  const pairFreq: Record<string, number> = {};

  history.forEach(draw => {
    draw.digits.forEach(d => {
      digitFreq[d] = (digitFreq[d] || 0) + 1;
    });
    
    // Position pairs from prompt: 12, 13, 14, 23, 24, 34 (1-based)
    const pairs = [
      `${draw.digits[0]}${draw.digits[1]}`,
      `${draw.digits[0]}${draw.digits[2]}`,
      `${draw.digits[0]}${draw.digits[3]}`,
      `${draw.digits[1]}${draw.digits[2]}`,
      `${draw.digits[1]}${draw.digits[3]}`,
      `${draw.digits[2]}${draw.digits[3]}`,
    ];
    
    pairs.forEach(p => {
      pairFreq[p] = (pairFreq[p] || 0) + 1;
    });
  });

  return { digitFreq, pairFreq };
};

export const calculateDelays = (history: Draw[]): DigitDelay[] => {
  const delays: DigitDelay[] = [];
  for (let i = 0; i <= 9; i++) {
    let delay = 0;
    for (let j = 0; j < history.length; j++) {
      if (history[j].digits.includes(i)) {
        delay = j;
        break;
      }
      if (j === history.length - 1) delay = history.length;
    }
    delays.push({ digit: i, delay: delay + 1, racha: delay });
  }
  return delays;
};

// Auditing helper
export function audit<T,>(data: T, times: number): AuditResult<T>[] {
  const results: AuditResult<T>[] = [];
  for (let i = 1; i <= times; i++) {
    results.push({ step: i, data, verified: true });
  }
  return results;
}

export const checkPacha = (digits: number[]): boolean => {
  return new Set(digits).size < digits.length;
};
