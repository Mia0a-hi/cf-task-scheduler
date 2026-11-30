/**
 * Cron Expression Parser & Next Run Calculator
 * - Strict syntax and calendar possibility validation
 * - DST-safe timezone resolution via Intl.DateTimeFormat().formatToParts()
 * - Standard Vixie Cron DOM/DOW OR semantics when both are restricted
 * - Smart time-jumping search (avoids 527k-iteration loops on Workers CPU budget)
 */

const WEEKDAY_MAP = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
};

const MAX_DAYS_IN_MONTH = {
  1: 31, 2: 29, 3: 31, 4: 30, 5: 31, 6: 30,
  7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31
};

const dtfCache = new Map();

function getFormatter(timeZone) {
  let fmt = dtfCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
    dtfCache.set(timeZone, fmt);
  }
  return fmt;
}

const MONTH_NAMES = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12
};

const DOW_NAMES = {
  SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6
};

function parseCronToken(str, nameMap) {
  const upper = String(str || '').trim().toUpperCase();
  if (nameMap && Object.hasOwn(nameMap, upper)) {
    return nameMap[upper];
  }
  if (!/^\d+$/.test(upper)) {
    throw new Error(`Invalid integer value "${str}" in cron expression`);
  }
  return Number(upper);
}

function parseField(field, min, max, fieldName, nameMap = null) {
  if (!field) {
    throw new Error(`Missing cron field "${fieldName}"`);
  }

  const values = new Set();
  const trimmed = field.trim();
  const isWildcard = trimmed === '*';
  const parts = trimmed.split(',');

  for (const part of parts) {
    if (!part) {
      throw new Error(`Empty token in cron ${fieldName} field: "${field}"`);
    }

    if (part === '*') {
      for (let i = min; i <= max; i++) values.add(i);
    } else if (part.includes('/')) {
      const segments = part.split('/');
      if (segments.length !== 2) {
        throw new Error(`Invalid step syntax "${part}" in cron ${fieldName} field`);
      }
      const [range, stepStr] = segments;
      const step = parseCronToken(stepStr, null);
      if (step <= 0) {
        throw new Error(`Step must be > 0 in cron ${fieldName} field: "${part}"`);
      }

      let start = min;
      let end = max;
      if (range !== '*') {
        if (range.includes('-')) {
          const bounds = range.split('-');
          if (bounds.length !== 2) {
            throw new Error(`Invalid range "${range}" in cron ${fieldName} field`);
          }
          start = parseCronToken(bounds[0], nameMap);
          end = parseCronToken(bounds[1], nameMap);
        } else {
          start = parseCronToken(range, nameMap);
        }
      }

      if (start < min || end > max || start > end) {
        throw new Error(`Out-of-range value "${part}" (${min}-${max}) in cron ${fieldName} field`);
      }
      for (let i = start; i <= end; i += step) {
        values.add(i);
      }
    } else if (part.includes('-')) {
      const bounds = part.split('-');
      if (bounds.length !== 2) {
        throw new Error(`Invalid range "${part}" in cron ${fieldName} field`);
      }
      const start = parseCronToken(bounds[0], nameMap);
      const end = parseCronToken(bounds[1], nameMap);
      if (start < min || end > max || start > end) {
        throw new Error(`Out-of-range value "${part}" (${min}-${max}) in cron ${fieldName} field`);
      }
      for (let i = start; i <= end; i++) {
        values.add(i);
      }
    } else {
      const val = parseCronToken(part, nameMap);
      if (val < min || val > max) {
        throw new Error(`Out-of-range value "${val}" (${min}-${max}) in cron ${fieldName} field`);
      }
      values.add(val);
    }
  }

  if (values.size === 0) {
    throw new Error(`Cron ${fieldName} field "${field}" matched no values`);
  }

  return { set: values, isWildcard };
}

/**
 * Parse and validate a standard 5-part cron string
 * @param {string} cronString "min hour day month day-of-week"
 */
export function parseCron(cronString) {
  if (typeof cronString !== 'string') {
    throw new Error('Cron expression must be a string');
  }
  const parts = cronString.trim().split(/\s+/);
  if (parts.length !== 5) {
    throw new Error(`Invalid cron format: "${cronString}". Expected 5 parts: min hour day month dayOfWeek`);
  }

  const minutes = parseField(parts[0], 0, 59, 'minute');
  const hours = parseField(parts[1], 0, 23, 'hour');
  const days = parseField(parts[2], 1, 31, 'day-of-month');
  const months = parseField(parts[3], 1, 12, 'month', MONTH_NAMES);
  const daysOfWeek = parseField(parts[4], 0, 7, 'day-of-week', DOW_NAMES);

  if (daysOfWeek.set.has(7)) {
    daysOfWeek.set.add(0);
  }

  // Reject impossible calendar combinations like "0 0 30 2 *" when DOM is restricted
  if (!days.isWildcard && daysOfWeek.isWildcard) {
    let possible = false;
    for (const m of months.set) {
      const maxD = MAX_DAYS_IN_MONTH[m];
      for (const d of days.set) {
        if (d <= maxD) {
          possible = true;
          break;
        }
      }
      if (possible) break;
    }
    if (!possible) {
      throw new Error(`Cron "${cronString}" has no valid calendar dates (e.g. Feb 30/31)`);
    }
  }

  return {
    minutes: minutes.set,
    hours: hours.set,
    days: days.set,
    months: months.set,
    daysOfWeek: daysOfWeek.set,
    domWildcard: days.isWildcard,
    dowWildcard: daysOfWeek.isWildcard,
    raw: cronString.trim()
  };
}

/**
 * Compute timezone offset in hours at a given Date
 */
export function getTimezoneOffsetHours(timeZone = 'Asia/Shanghai', date = new Date()) {
  try {
    const parts = getZonedParts(date, timeZone);
    const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0);
    const baseMinuteMs = Math.floor(date.getTime() / 60000) * 60000;
    return (asUtc - baseMinuteMs) / 3600000;
  } catch {
    return 8;
  }
}

/**
 * Extract local calendar parts for a Date in either IANA timezone or numeric offset hours
 */
function getZonedParts(date, timeZoneOrOffset) {
  if (typeof timeZoneOrOffset === 'number') {
    const d = new Date(date.getTime() + timeZoneOrOffset * 3600000);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
      dayOfWeek: d.getUTCDay()
    };
  }

  const tz = typeof timeZoneOrOffset === 'string' && timeZoneOrOffset ? timeZoneOrOffset : 'Asia/Shanghai';
  const fmt = getFormatter(tz);
  const parts = fmt.formatToParts(date);
  const out = {};
  for (const p of parts) {
    if (p.type !== 'literal') out[p.type] = p.value;
  }
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    dayOfWeek: WEEKDAY_MAP[out.weekday] ?? 0
  };
}

function matchesDay(parsed, day, dayOfWeek) {
  if (parsed.domWildcard && parsed.dowWildcard) return true;
  if (parsed.domWildcard) return parsed.daysOfWeek.has(dayOfWeek);
  if (parsed.dowWildcard) return parsed.days.has(day);
  // Standard Vixie Cron: when both DOM and DOW are restricted, match if EITHER matches
  return parsed.days.has(day) || parsed.daysOfWeek.has(dayOfWeek);
}

/**
 * Find next execution Date from a given timestamp
 * @param {string} cronString
 * @param {Date|number} fromDate
 * @param {string|number} timeZoneOrOffset IANA timezone or offset hours
 * @returns {Date}
 */
export function getNextCronRun(cronString, fromDate = new Date(), timeZoneOrOffset = 'Asia/Shanghai') {
  const parsed = parseCron(cronString);
  const fromMs = typeof fromDate === 'number' ? fromDate : fromDate.getTime();

  // Validate timezone if string
  if (typeof timeZoneOrOffset === 'string') {
    try {
      getFormatter(timeZoneOrOffset).format(new Date(fromMs));
    } catch {
      throw new Error(`Invalid timezone identifier: "${timeZoneOrOffset}"`);
    }
  }

  let currentMs = Math.floor(fromMs / 60000) * 60000 + 60000;
  // Search up to 4 years to handle Feb 29 leap-year schedules cleanly
  const maxMs = currentMs + 4 * 366 * 24 * 60 * 60 * 1000;

  while (currentMs < maxMs) {
    const p = getZonedParts(new Date(currentMs), timeZoneOrOffset);

    if (!parsed.months.has(p.month) || !matchesDay(parsed, p.day, p.dayOfWeek)) {
      // Safe skip toward end of current local day without ever skipping across DST days
      if (p.hour < 22) {
        currentMs += (22 - p.hour) * 3600000;
      } else {
        currentMs += 15 * 60000;
      }
      continue;
    }

    if (!parsed.hours.has(p.hour)) {
      // Safe step <= 20 min handles even 30-min DST transitions (e.g. Australia/Lord_Howe)
      const toNextHour = 60 - p.minute;
      currentMs += Math.min(20, toNextHour) * 60000;
      continue;
    }

    if (parsed.minutes.has(p.minute)) {
      return new Date(currentMs);
    }

    currentMs += 60000;
  }

  throw new Error(`Could not find next execution time within 4 years for cron "${cronString}"`);
}

/**
 * Preview next N execution dates for UI / diagnostics
 */
export function getNextCronRuns(cronString, count = 5, fromDate = new Date(), timeZoneOrOffset = 'Asia/Shanghai') {
  const results = [];
  let cursor = typeof fromDate === 'number' ? new Date(fromDate) : new Date(fromDate.getTime());
  for (let i = 0; i < count; i++) {
    const next = getNextCronRun(cronString, cursor, timeZoneOrOffset);
    results.push(next);
    cursor = next;
  }
  return results;
}

/**
 * Convert cron to friendly readable text (Bilingual: zh / en)
 */
export function describeCron(cronString, lang = 'zh') {
  try {
    parseCron(cronString);
    const parts = cronString.trim().split(/\s+/);
    const [min, hour, dom, mon, dow] = parts;
    const isEn = lang === 'en';
    const isNum = (s) => /^\d+$/.test(s);

    if (min === '*' && hour === '*' && dom === '*' && mon === '*' && dow === '*') {
      return isEn ? 'Every minute' : '每分钟执行一次';
    }
    if (min.startsWith('*/') && hour === '*' && dom === '*' && mon === '*' && dow === '*') {
      const step = min.substring(2);
      return isEn ? `Every ${step} minutes` : `每 ${step} 分钟执行一次`;
    }
    if (isNum(min) && hour.startsWith('*/') && dom === '*' && mon === '*' && dow === '*') {
      const step = hour.substring(2);
      const mPad = min.padStart(2, '0');
      return isEn ? `Every ${step} hours at :${mPad}` : `每 ${step} 小时的第 ${mPad} 分执行`;
    }
    if (isNum(min) && hour === '*' && dom === '*' && mon === '*' && dow === '*') {
      const mPad = min.padStart(2, '0');
      return isEn ? `Every hour at :${mPad}` : `每小时第 ${mPad} 分执行`;
    }
    if (isNum(min) && isNum(hour) && dom === '*' && mon === '*' && dow === '*') {
      const timeStr = `${hour.padStart(2, '0')}:${min.padStart(2, '0')}`;
      return isEn ? `Every day at ${timeStr}` : `每天 ${timeStr} 执行`;
    }
    if (isNum(min) && /^\d+(,\d+)+$/.test(hour) && dom === '*' && mon === '*' && dow === '*') {
      const times = hour.split(',').map(h => `${h.padStart(2, '0')}:${min.padStart(2, '0')}`).join(', ');
      return isEn ? `Daily at ${times}` : `每天 ${times} 执行`;
    }
    const dowUpper = dow.toUpperCase();
    if (isNum(min) && isNum(hour) && dom === '*' && mon === '*' && (dowUpper === '1-5' || dowUpper === 'MON-FRI')) {
      const timeStr = `${hour.padStart(2, '0')}:${min.padStart(2, '0')}`;
      return isEn ? `Weekdays (Mon-Fri) at ${timeStr}` : `工作日 (周一至周五) ${timeStr} 执行`;
    }
    if (isNum(min) && isNum(hour) && dom === '*' && mon === '*' && (dowUpper === '0,6' || dowUpper === '6,0' || dowUpper === 'SAT,SUN' || dowUpper === 'SUN,SAT')) {
      const timeStr = `${hour.padStart(2, '0')}:${min.padStart(2, '0')}`;
      return isEn ? `Weekends at ${timeStr}` : `每周末 ${timeStr} 执行`;
    }
    if (isNum(min) && isNum(hour) && isNum(dom) && mon === '*' && dow === '*') {
      const timeStr = `${hour.padStart(2, '0')}:${min.padStart(2, '0')}`;
      return isEn ? `Monthly on day ${dom} at ${timeStr}` : `每月 ${dom} 日 ${timeStr} 执行`;
    }
    return isEn ? `Cron: ${cronString.trim()}` : `Cron 规则: ${cronString.trim()}`;
  } catch (err) {
    return lang === 'en' ? `Invalid Cron: ${err.message}` : `无效表达式: ${err.message}`;
  }
}
