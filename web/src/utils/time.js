function parseUtcDate(ts) {
  if (!ts) return null;
  let s = String(ts).trim();
  if (!s.includes('T') && !s.includes('Z')) {
    s = s.replace(' ', 'T') + 'Z';
  } else if (s.includes('T') && !s.endsWith('Z') && !s.includes('+')) {
    s += 'Z';
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatTime(ts, timeZone = 'Asia/Shanghai', lang = 'zh') {
  if (!ts) return '';
  const d = parseUtcDate(ts);
  if (!d) return String(ts);
  try {
    const locale = lang === 'zh' ? 'zh-CN' : 'en-US';
    return new Intl.DateTimeFormat(locale, {
      timeZone: timeZone || 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    }).format(d).replaceAll('/', '-');
  } catch {
    return String(ts);
  }
}

export function formatRelativeTime(ts, lang = 'zh') {
  const d = parseUtcDate(ts);
  if (!d) return '';
  const diffSec = Math.round((d.getTime() - Date.now()) / 1000);
  const abs = Math.abs(diffSec);

  if (abs < 60) {
    if (diffSec >= 0) return lang === 'zh' ? `${abs} 秒后` : `in ${abs}s`;
    return lang === 'zh' ? `${abs} 秒前` : `${abs}s ago`;
  }
  const mins = Math.round(abs / 60);
  if (mins < 60) {
    if (diffSec >= 0) return lang === 'zh' ? `${mins} 分钟后` : `in ${mins}m`;
    return lang === 'zh' ? `${mins} 分钟前` : `${mins}m ago`;
  }
  const hours = Math.round(mins / 60);
  if (hours < 48) {
    if (diffSec >= 0) return lang === 'zh' ? `${hours} 小时后` : `in ${hours}h`;
    return lang === 'zh' ? `${hours} 小时前` : `${hours}h ago`;
  }
  const days = Math.round(hours / 24);
  if (diffSec >= 0) return lang === 'zh' ? `${days} 天后` : `in ${days}d`;
  return lang === 'zh' ? `${days} 天前` : `${days}d ago`;
}
