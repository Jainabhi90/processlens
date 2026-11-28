/**
 * Timestamp normalization and calendar validation for ProcessLens.
 *
 * Requirements (P0-03):
 * - Parse declared ISO local timestamps using IST (+05:30) explicitly.
 * - Internally use epoch milliseconds (number).
 * - Never depend on host machine timezone.
 * - Reject ambiguous or invalid calendar dates (e.g., Feb 29 in non-leap year, Apr 31, month 13).
 * - Reject out-of-range timezone offsets (offsets outside -14:00 to +14:00).
 * - Never fabricate timestamps.
 * - Support Excel serial timestamps with explicit boundary semantics (1 to 2,958,465).
 */

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000; // +05:30 = 19,800,000 ms
const MS_PER_DAY = 86_400_000;
const EXCEL_EPOCH_UTC_MS = Date.UTC(1899, 11, 30); // 1899-12-30

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function getDaysInMonth(year: number, month: number): number {
  switch (month) {
    case 1: // Jan
    case 3: // Mar
    case 5: // May
    case 7: // Jul
    case 8: // Aug
    case 10: // Oct
    case 12: // Dec
      return 31;
    case 4: // Apr
    case 6: // Jun
    case 9: // Sep
    case 11: // Nov
      return 30;
    case 2: // Feb
      return isLeapYear(year) ? 29 : 28;
    default:
      return 0;
  }
}

export type ParseTimestampResult =
  { success: true; epochMs: number } | { success: false; error: string };

/**
 * Parses a date string or Excel serial number into epoch milliseconds in IST (+05:30).
 */
export function parseTimestampToEpochMs(value: unknown): ParseTimestampResult {
  if (value === null || value === undefined || value === "") {
    return { success: false, error: "Timestamp value is missing or empty" };
  }

  // Handle number (Excel serial timestamp)
  // Day 1 is 1900-01-01. Serial < 1 is unsupported / invalid in Excel date convention.
  if (typeof value === "number") {
    if (
      !Number.isFinite(value) ||
      value < 1 ||
      (value >= 60 && value < 61) ||
      value > 2_958_465
    ) {
      return {
        success: false,
        error: `Invalid Excel serial timestamp: ${value}`,
      };
    }
    const totalMs = Math.round(value * MS_PER_DAY);
    const epochMs =
      EXCEL_EPOCH_UTC_MS +
      totalMs +
      (value < 60 ? MS_PER_DAY : 0) -
      IST_OFFSET_MS;
    return { success: true, epochMs };
  }

  if (typeof value !== "string") {
    return {
      success: false,
      error: `Unsupported timestamp type: ${typeof value}`,
    };
  }

  const trimmed = value.trim();
  if (trimmed === "") {
    return { success: false, error: "Timestamp string is empty" };
  }

  // Check if string is a numeric Excel serial timestamp (e.g. "46000.5")
  if (
    /^\d+(?:\.\d+)?$/.test(trimmed) &&
    !trimmed.includes("-") &&
    !trimmed.includes(":")
  ) {
    return parseTimestampToEpochMs(Number(trimmed));
  }

  // ISO formats:
  // "YYYY-MM-DD HH:mm:ss"
  // "YYYY-MM-DDTHH:mm:ss"
  // "YYYY-MM-DDTHH:mm:ss.sss"
  // "YYYY-MM-DDTHH:mm:ss+05:30" / "YYYY-MM-DDTHH:mm:ssZ"
  // "YYYY-MM-DD"
  const isoRegex =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?)?(?:(Z)|([+-]\d{2}):?(\d{2}))?$/;

  const match = trimmed.match(isoRegex);
  if (!match) {
    return {
      success: false,
      error: `Unparseable timestamp format: "${trimmed}"`,
    };
  }

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);

  if (year < 1970 || year > 2100) {
    return { success: false, error: `Year out of valid range: ${year}` };
  }

  if (month < 1 || month > 12) {
    return { success: false, error: `Invalid calendar month: ${month}` };
  }

  const maxDays = getDaysInMonth(year, month);
  if (day < 1 || day > maxDays) {
    return {
      success: false,
      error: `Invalid calendar day ${day} for month ${month}/${year}`,
    };
  }

  const hour = match[4] !== undefined ? parseInt(match[4], 10) : 0;
  const minute = match[5] !== undefined ? parseInt(match[5], 10) : 0;
  const second = match[6] !== undefined ? parseInt(match[6], 10) : 0;
  const ms = match[7] !== undefined ? parseInt(match[7].padEnd(3, "0"), 10) : 0;

  if (hour < 0 || hour > 23) {
    return { success: false, error: `Invalid hour: ${hour}` };
  }
  if (minute < 0 || minute > 59) {
    return { success: false, error: `Invalid minute: ${minute}` };
  }
  if (second < 0 || second > 59) {
    return { success: false, error: `Invalid second: ${second}` };
  }

  const utcLocalMs = Date.UTC(year, month - 1, day, hour, minute, second, ms);

  // If explicit offset is given:
  if (match[8] === "Z") {
    // Explicit UTC
    return { success: true, epochMs: utcLocalMs };
  } else if (match[9] !== undefined && match[10] !== undefined) {
    // Explicit timezone offset e.g. +05:30
    const offsetSign = match[9].startsWith("-") ? -1 : 1;
    const offsetHours = Math.abs(parseInt(match[9], 10));
    const offsetMins = parseInt(match[10], 10);

    // Validate offset ranges (-14:00 to +14:00)
    if (
      offsetHours > 14 ||
      (offsetHours === 14 && offsetMins > 0) ||
      offsetMins > 59
    ) {
      return {
        success: false,
        error: `Timezone offset out of range (-14:00 to +14:00): ${match[9]}:${match[10]}`,
      };
    }

    const explicitOffsetMs =
      offsetSign * (offsetHours * 60 + offsetMins) * 60 * 1000;
    return { success: true, epochMs: utcLocalMs - explicitOffsetMs };
  }

  // Declared local ISO timestamps are interpreted as IST (+05:30) explicitly
  return { success: true, epochMs: utcLocalMs - IST_OFFSET_MS };
}
