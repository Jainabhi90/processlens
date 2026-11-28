import { describe, expect, it } from 'vitest';
import { parseTimestampToEpochMs } from '../../../src/core/ingestion/datetime';

describe('Timestamp Normalization & Calendar Validation (ING-03)', () => {
  it('parses standard ISO timestamp explicitly in IST (+05:30) without host timezone dependency', () => {
    // 2026-08-19 16:21:00 in IST (+05:30)
    // UTC time: 2026-08-19 10:51:00 UTC
    const expectedUtcMs = Date.UTC(2026, 7, 19, 10, 51, 0);

    const res1 = parseTimestampToEpochMs('2026-08-19 16:21:00');
    expect(res1.success).toBe(true);
    if (res1.success) {
      expect(res1.epochMs).toBe(expectedUtcMs);
    }

    const res2 = parseTimestampToEpochMs('2026-08-19T16:21:00');
    expect(res2.success).toBe(true);
    if (res2.success) {
      expect(res2.epochMs).toBe(expectedUtcMs);
    }
  });

  it('handles timestamps with explicit timezone offsets', () => {
    // Explicit +05:30
    const res1 = parseTimestampToEpochMs('2026-08-19T16:21:00+05:30');
    expect(res1.success).toBe(true);
    if (res1.success) {
      expect(res1.epochMs).toBe(Date.UTC(2026, 7, 19, 10, 51, 0));
    }

    // Explicit UTC Z
    const res2 = parseTimestampToEpochMs('2026-08-19T10:51:00Z');
    expect(res2.success).toBe(true);
    if (res2.success) {
      expect(res2.epochMs).toBe(Date.UTC(2026, 7, 19, 10, 51, 0));
    }
  });

  it('handles date-only strings by defaulting time to 00:00:00 IST', () => {
    // 2026-08-19 00:00:00 IST -> 2026-08-18 18:30:00 UTC
    const expected = Date.UTC(2026, 7, 19, 0, 0, 0) - (5.5 * 3600 * 1000);
    const res = parseTimestampToEpochMs('2026-08-19');
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.epochMs).toBe(expected);
    }
  });

  it('rejects invalid calendar dates strictly (e.g. Feb 29 in non-leap year)', () => {
    // 2026 is not a leap year
    const resFeb29NonLeap = parseTimestampToEpochMs('2026-02-29 12:00:00');
    expect(resFeb29NonLeap.success).toBe(false);

    // 2024 is a leap year
    const resFeb29Leap = parseTimestampToEpochMs('2024-02-29 12:00:00');
    expect(resFeb29Leap.success).toBe(true);

    // April has 30 days, not 31
    const resApr31 = parseTimestampToEpochMs('2026-04-31 10:00:00');
    expect(resApr31.success).toBe(false);

    // Month 13
    const resMonth13 = parseTimestampToEpochMs('2026-13-01 10:00:00');
    expect(resMonth13.success).toBe(false);

    // Day 0
    const resDay0 = parseTimestampToEpochMs('2026-05-00 10:00:00');
    expect(resDay0.success).toBe(false);

    // Invalid hour/minute/second
    expect(parseTimestampToEpochMs('2026-05-10 24:00:00').success).toBe(false);
    expect(parseTimestampToEpochMs('2026-05-10 12:60:00').success).toBe(false);
    expect(parseTimestampToEpochMs('2026-05-10 12:30:60').success).toBe(false);
  });

  it('rejects ambiguous or non-ISO formats', () => {
    expect(parseTimestampToEpochMs('19/08/2026 16:21:00').success).toBe(false);
    expect(parseTimestampToEpochMs('08-19-2026').success).toBe(false);
    expect(parseTimestampToEpochMs('not-a-date').success).toBe(false);
    expect(parseTimestampToEpochMs('').success).toBe(false);
    expect(parseTimestampToEpochMs(null).success).toBe(false);
    expect(parseTimestampToEpochMs(undefined).success).toBe(false);
  });

  it('converts Excel serial timestamps accurately with explicit test semantics', () => {
    // Day 1 in Excel is 1900-01-01.
    // 46000 days from 1899-12-30:
    const serial = 46000.5; // at 12:00:00 local IST
    const expected = Date.UTC(1899, 11, 30) + Math.round(serial * 86400000) - (5.5 * 3600 * 1000);

    const resNum = parseTimestampToEpochMs(serial);
    expect(resNum.success).toBe(true);
    if (resNum.success) {
      expect(resNum.epochMs).toBe(expected);
    }

    const resStr = parseTimestampToEpochMs('46000.5');
    expect(resStr.success).toBe(true);
    if (resStr.success) {
      expect(resStr.epochMs).toBe(expected);
    }

    // Invalid negative serial
    expect(parseTimestampToEpochMs(-10).success).toBe(false);
    expect(parseTimestampToEpochMs(0).success).toBe(false);
  });
});
