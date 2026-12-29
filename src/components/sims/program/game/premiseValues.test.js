import { describe, expect, it } from 'vitest';
import { isRatePremise, parsePremiseText, premiseText } from './premiseValues';

describe('premises editor values', () => {
  it('shows rates as percentages and amounts as they are', () => {
    expect(premiseText(['nationalInflation'], 0.035)).toBe('3.5');
    expect(premiseText(['nationalLeadingRate'], 0.0675)).toBe('6.75');
    expect(premiseText(['depreciationByCategory', 'tooling'], 0.1)).toBe('10');
    expect(premiseText(['fxClose'], 18.4)).toBe('18.4');
    expect(premiseText(['startingMoney'], 1500000)).toBe('1500000');
    expect(isRatePremise(['startingMoney'])).toBe(false);
  });

  it('accepts decimals: 12 means 12%, not 1200%', () => {
    expect(parsePremiseText(['isr'], '12')).toEqual({ value: 0.12 });
    expect(parsePremiseText(['nationalInflation'], '3.65')).toEqual({ value: 0.0365 });
    expect(parsePremiseText(['nationalInflation'], '3,5%')).toEqual({ value: 0.035 });
    expect(parsePremiseText(['ptu'], '.5')).toEqual({ value: 0.005 });
    expect(parsePremiseText(['fxClose'], '19.85')).toEqual({ value: 19.85 });
  });

  it('rejects rates outside 0-100% and bad amounts', () => {
    expect(parsePremiseText(['isr'], '200').error).toBe('Use 0 to 100');
    expect(parsePremiseText(['isr'], '-1').error).toBe('Use 0 to 100');
    expect(parsePremiseText(['isr'], '').error).toBe('Enter a number');
    expect(parsePremiseText(['isr'], '1.2.3').error).toBe('Enter a number');
    expect(parsePremiseText(['fxClose'], '0').error).toBe('Must be above 0');
    expect(parsePremiseText(['startingMoney'], '-5').error).toBe("Can't be negative");
  });
});
