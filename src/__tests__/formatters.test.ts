import { describe, it, expect } from 'vitest'
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatMonthYear,
  truncate,
  slugify,
  isValidEmail,
  formatWeekdayDate,
  formatUnitPriceEUR,
} from '@/lib/utils/formatters'

// C6: formatCurrency is the C6 euro amount now (it was USD and unused).
describe('formatCurrency', () => {
  it('should format positive numbers', () => {
    expect(formatCurrency(1234.56)).toBe('1\u202f234,56\u00a0€')
  })

  it('should format zero', () => {
    expect(formatCurrency(0)).toBe('0,00\u00a0€')
  })

  it('should format negative numbers', () => {
    expect(formatCurrency(-500)).toBe('\u2212500,00\u00a0€')
  })

  it('should handle large numbers', () => {
    expect(formatCurrency(1000000)).toBe('1\u202f000\u202f000,00\u00a0€')
  })
})

describe('formatUnitPriceEUR', () => {
  // Intl separators are U+202F (thousands) and U+00A0 (before €); normalise them for readability.
  const fmt = (n: number) => formatUnitPriceEUR(n).replace(/[\u202f\u00a0]/g, ' ')

  it('keeps the decimals a unit price carries, so quantity × price gives the line amount', () => {
    expect(fmt(15.015)).toBe('15,015 €')
    expect(fmt(1234.565)).toBe('1 234,565 €')
  })

  it('still shows two decimals for a price at the cent or whole', () => {
    expect(fmt(200)).toBe('200,00 €')
    expect(fmt(19.9)).toBe('19,90 €')
  })

  it('caps at 6 decimals, hiding float noise', () => {
    expect(fmt(0.1 + 0.2)).toBe('0,30 €')
    expect(fmt(1.23456789)).toBe('1,234568 €')
  })
})

describe('formatDate', () => {
  it('should format Date object as dd/mm/YYYY', () => {
    // Construct via local fields to avoid timezone-dependent assertions.
    const date = new Date(2026, 0, 18, 12, 0, 0)
    expect(formatDate(date)).toBe('18/01/2026')
  })

  it('should zero-pad single-digit day and month', () => {
    const date = new Date(2026, 8, 5, 12, 0, 0)
    expect(formatDate(date)).toBe('05/09/2026')
  })

  it('should format a parseable date string', () => {
    expect(formatDate('2026-12-25T12:00:00')).toBe('25/12/2026')
  })

  it('should format a date-only ISO string without timezone shift', () => {
    // Backend issue_date/due_date are YYYY-MM-DD; the literal-parts fast-path
    // must keep the day stable regardless of the runtime timezone.
    expect(formatDate('2026-06-28')).toBe('28/06/2026')
    expect(formatDate('2026-01-05')).toBe('05/01/2026')
  })
})

describe('formatDateTime', () => {
  it('should format as dd/mm/YYYY HH:MM (24h)', () => {
    const date = new Date(2026, 0, 18, 14, 30, 0)
    expect(formatDateTime(date)).toBe('18/01/2026 14:30')
  })

  it('should zero-pad time components', () => {
    const date = new Date(2026, 0, 18, 9, 5, 0)
    expect(formatDateTime(date)).toBe('18/01/2026 09:05')
  })
})

describe('formatMonthYear', () => {
  it('formats a "YYYY-MM-01" date string in English', () => {
    expect(formatMonthYear('2026-06-01', 'en')).toBe('June 2026')
  })

  it('formats a "YYYY-MM" date string (no day component)', () => {
    expect(formatMonthYear('2026-06', 'en')).toBe('June 2026')
  })

  it('formats in French', () => {
    expect(formatMonthYear('2026-06-01', 'fr')).toBe('juin 2026')
  })

  it('formats in Vietnamese', () => {
    // Intl renders Vietnamese month names as "tháng 6 năm 2026"
    expect(formatMonthYear('2026-06-01', 'vi')).toContain('6')
    expect(formatMonthYear('2026-06-01', 'vi')).toContain('2026')
  })

  it('zero-pads single-digit months consistently', () => {
    expect(formatMonthYear('2026-01-01', 'en')).toBe('January 2026')
  })

  it('returns the raw string unchanged when it does not match YYYY-MM(-DD)', () => {
    expect(formatMonthYear('not-a-date', 'en')).toBe('not-a-date')
  })
})

describe('truncate', () => {
  it('should not truncate short strings', () => {
    expect(truncate('Hello', 10)).toBe('Hello')
  })

  it('should truncate long strings with ellipsis', () => {
    expect(truncate('Hello World', 8)).toBe('Hello...')
  })

  it('should handle exact length', () => {
    expect(truncate('Hello', 5)).toBe('Hello')
  })

  it('should handle empty string', () => {
    expect(truncate('', 10)).toBe('')
  })
})

describe('slugify', () => {
  it('should convert to lowercase', () => {
    expect(slugify('Hello World')).toBe('hello-world')
  })

  it('should replace spaces with hyphens', () => {
    expect(slugify('my blog post')).toBe('my-blog-post')
  })

  it('should remove special characters', () => {
    expect(slugify('Hello! World?')).toBe('hello-world')
  })

  it('should trim whitespace', () => {
    expect(slugify('  hello  ')).toBe('hello')
  })

  it('should handle multiple spaces', () => {
    expect(slugify('hello   world')).toBe('hello-world')
  })
})

describe('isValidEmail', () => {
  it('should validate correct email', () => {
    expect(isValidEmail('test@example.com')).toBe(true)
  })

  it('should validate email with subdomain', () => {
    expect(isValidEmail('user@mail.example.com')).toBe(true)
  })

  it('should reject email without @', () => {
    expect(isValidEmail('invalid.email')).toBe(false)
  })

  it('should reject email without domain', () => {
    expect(isValidEmail('test@')).toBe(false)
  })

  it('should reject email with spaces', () => {
    expect(isValidEmail('test @example.com')).toBe(false)
  })

  it('should reject empty string', () => {
    expect(isValidEmail('')).toBe(false)
  })
})

describe("formatWeekdayDate", () => {
  it("names the weekday in the app locale", () => {
    expect(formatWeekdayDate("2026-09-26", "en")).toBe("Saturday 26/09/2026");
    expect(formatWeekdayDate("2026-09-26", "fr")).toBe("Samedi 26/09/2026");
    expect(formatWeekdayDate("2026-09-26", "vi")).toMatch(/^Thứ Bảy 26\/09\/2026$/i);
  });

  it("keeps a date-only string on its calendar day west of UTC", () => {
    const tz = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      expect(formatWeekdayDate("2026-09-26", "en")).toBe("Saturday 26/09/2026");
    } finally {
      process.env.TZ = tz;
    }
  });

  it("reads a Date in local time", () => {
    expect(formatWeekdayDate(new Date(2026, 8, 25), "en")).toBe("Friday 25/09/2026");
  });
});
