// Utilities for Monthly Recurring Expense Automation & Mobile PWA Push Reminders
import { parseExactCalendarDate, MONTHS_FULL } from './monthUtils.js';

export const DEFAULT_RECURRING_TEMPLATES = [
  {
    title: 'Institute Rent',
    aliases: 'Rent, Office Rent, Building Rent',
    category: 'General',
    amountMode: 'fixed',
    defaultAmount: 0,
    dueDay: 5,
    isActive: true,
  },
  {
    title: 'Electricity Bill',
    aliases: 'KE BILL, KE, K-Electric, Bijli, Electric Bill',
    category: 'General',
    amountMode: 'variable',
    defaultAmount: 0,
    dueDay: 15,
    isActive: true,
  },
  {
    title: 'Internet / Wi-Fi Bill',
    aliases: 'Internet Bill, Internet, WiFi, Wi-Fi, PTCL, StormFiber',
    category: 'General',
    amountMode: 'variable',
    defaultAmount: 0,
    dueDay: 10,
    isActive: true,
  },
  {
    title: 'Maintenance & Cleaning',
    aliases: 'Maintainance, Maintenance, Cleaning, Safai',
    category: 'General',
    amountMode: 'variable',
    defaultAmount: 0,
    dueDay: 10,
    isActive: true,
  },
];

// Built-in safe word-boundary alias families for backward compatibility with older manual entries
const BUILTIN_ALIAS_GROUPS = [
  ['rent', 'office rent', 'shop rent', 'building rent'],
  ['electricity', 'ke bill', 'k-electric', 'electric bill', 'bijli', 'wapda', 'lesco', 'iesco', 'mepco', 'hesco', 'fesco'],
  ['internet', 'internet bill', 'wi-fi', 'wifi', 'ptcl', 'stormfiber', 'nayatel', 'broadband', 'fiber bill'],
  ['maintenance', 'maintainance', 'maintinance', 'cleaning', 'safai', 'janitorial'],
];

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const containsWholePhrase = (text, phrase) => {
  if (!text || !phrase) return false;
  const escaped = escapeRegex(phrase.trim().toLowerCase());
  if (!escaped) return false;
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(text);
};

export const doesExpenseMatchTemplateByText = (template, description) => {
  const descLower = (description || '').trim().toLowerCase();
  if (!descLower || !template) return false;

  const titleLower = (template.title || '').trim().toLowerCase();
  if (titleLower && descLower === titleLower) return true;

  // Check explicit template aliases (comma-separated string or array)
  const rawAliases = Array.isArray(template.aliases)
    ? template.aliases
    : typeof template.aliases === 'string'
      ? template.aliases.split(',')
      : [];

  for (const alias of rawAliases) {
    const clean = String(alias || '').trim().toLowerCase();
    if (clean && (descLower === clean || containsWholePhrase(descLower, clean))) {
      return true;
    }
  }

  // Check built-in alias families matching the template title
  for (const group of BUILTIN_ALIAS_GROUPS) {
    const titleBelongsToGroup = group.some((kw) => containsWholePhrase(titleLower, kw));
    if (titleBelongsToGroup) {
      if (group.some((kw) => descLower === kw || containsWholePhrase(descLower, kw))) {
        return true;
      }
    }
  }

  return false;
};

export const ONE_TIME_SUGGESTIONS = [
  'Certificates Printing',
  'Stationery & Markers',
  'Cables & Networking',
  'Computer Repair / Parts',
  'Guest Hospitality / Refreshments',
];

const NOTIF_PREF_KEY = 'techflex_expense_push_enabled';
const LAST_PUSH_KEY_PREFIX = 'techflex_expense_last_push_';

/**
 * Formats YYYY-MM key for a month (1-12) and year.
 */
export const formatBillingPeriod = (month, year) => {
  const m = String(Number(month)).padStart(2, '0');
  return `${year}-${m}`;
};

/**
 * Computes a clean YYYY-MM-DD default entry date for a given billing month & year.
 * If recording for the current calendar month/year, returns today's local date;
 * otherwise clamps to `dueDay` inside that target month/year so ledger & BalanceSheet
 * credit the exact target month.
 */
export const getDefaultDateForBillingMonth = (month, year, dueDay = 10) => {
  const now = new Date();
  const targetMonth = Number(month);
  const targetYear = Number(year);

  if (now.getMonth() + 1 === targetMonth && now.getFullYear() === targetYear) {
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${mm}-${dd}`;
  }

  const daysInMonth = new Date(targetYear, targetMonth, 0).getDate();
  const safeDay = Math.min(Math.max(1, Number(dueDay) || 1), daysInMonth);
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
};

/**
 * Resolves the 1-indexed month & year an expense record belongs to,
 * preferring explicit `billingPeriod` ("YYYY-MM") and falling back to parsed `date`.
 */
export const getExpenseBillingMonthYear = (expense) => {
  if (!expense) return null;
  if (typeof expense.billingPeriod === 'string' && /^\d{4}-\d{1,2}$/.test(expense.billingPeriod.trim())) {
    const [y, m] = expense.billingPeriod.trim().split('-').map(Number);
    if (y && m >= 1 && m <= 12) return { month: m, year: y };
  }
  const d = parseExactCalendarDate(expense.date);
  if (!d) return null;
  return { month: d.getMonth() + 1, year: d.getFullYear() };
};

/**
 * Evaluates all recurring templates against recorded expenses for a specific month (1-12) and year.
 */
export const computeMonthlyBillStatus = (templates = [], expenses = [], month, year) => {
  const targetMonth = Number(month);
  const targetYear = Number(year);
  const targetPeriod = formatBillingPeriod(targetMonth, targetYear);
  const now = new Date();
  const isCurrentMonth = now.getMonth() + 1 === targetMonth && now.getFullYear() === targetYear;
  const isPastMonth =
    targetYear < now.getFullYear() || (targetYear === now.getFullYear() && targetMonth < now.getMonth() + 1);
  const todayDay = now.getDate();

  const monthExpenses = (expenses || []).filter((exp) => {
    const my = getExpenseBillingMonthYear(exp);
    return my && my.month === targetMonth && my.year === targetYear;
  });

  const activeTemplates = (templates || []).filter((t) => t && t.isActive !== false);
  const claimedExpenseIds = new Set();

  // Pass 1: exact recurringTemplateId matches first
  const matchesByTemplateId = new Map();
  activeTemplates.forEach((template) => {
    const directMatches = monthExpenses.filter((exp) => {
      if (exp.recurringTemplateId && exp.recurringTemplateId === template.id) return true;
      if (exp.billingPeriod === targetPeriod && exp.recurringTemplateId === template.id) return true;
      return false;
    });
    directMatches.forEach((exp) => {
      if (exp.id) claimedExpenseIds.add(exp.id);
    });
    matchesByTemplateId.set(template.id, directMatches);
  });

  // Pass 2: match historical / legacy unlinked entries by exact title, custom aliases, or smart synonyms
  const items = activeTemplates.map((template) => {
    let matchedExpenses = matchesByTemplateId.get(template.id) || [];

    if (matchedExpenses.length === 0) {
      const legacyMatches = monthExpenses.filter((exp) => {
        if (exp.recurringTemplateId) return false; // Already linked to another template
        if (exp.id && claimedExpenseIds.has(exp.id)) return false;
        return doesExpenseMatchTemplateByText(template, exp.description);
      });
      legacyMatches.forEach((exp) => {
        if (exp.id) claimedExpenseIds.add(exp.id);
      });
      matchedExpenses = legacyMatches;
    }

    const paidAmount = matchedExpenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0);
    const isPaid = matchedExpenses.length > 0;
    const dueDay = Math.min(Math.max(1, Number(template.dueDay) || 10), 28);
    const isOverdue = !isPaid && (isPastMonth || (isCurrentMonth && todayDay > dueDay));
    const isDueTodayOrPassed = !isPaid && (isPastMonth || (isCurrentMonth && todayDay >= dueDay));

    return {
      template,
      status: isPaid ? 'paid' : isOverdue ? 'overdue' : 'due',
      isPaid,
      isOverdue,
      isDueTodayOrPassed,
      dueDay,
      paidAmount,
      matchedExpenses,
      lastPaidDate: matchedExpenses[0]?.date || null,
    };
  });

  const paidItems = items.filter((i) => i.isPaid);
  const dueItems = items.filter((i) => !i.isPaid);
  const overdueItems = items.filter((i) => i.isOverdue);
  const unlinkedMonthExpenses = monthExpenses.filter(
    (exp) => !exp.recurringTemplateId && (!exp.id || !claimedExpenseIds.has(exp.id))
  );

  return {
    items,
    paidItems,
    dueItems,
    overdueItems,
    unlinkedMonthExpenses,
    dueCount: dueItems.length,
    overdueCount: overdueItems.length,
    paidCount: paidItems.length,
    totalCount: items.length,
    totalPaidAmount: paidItems.reduce((sum, i) => sum + i.paidAmount, 0),
  };
};

// ---------------- MOBILE / PWA PUSH NOTIFICATIONS ----------------

export const isNotificationSupported = () => {
  return typeof window !== 'undefined' && 'Notification' in window;
};

export const getNotificationPermission = () => {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission; // 'default' | 'granted' | 'denied'
};

export const isPushReminderEnabled = () => {
  try {
    const val = localStorage.getItem(NOTIF_PREF_KEY);
    // Default ON once permission is granted unless explicitly disabled by user
    return val !== 'false';
  } catch {
    return true;
  }
};

export const setPushReminderEnabled = (enabled) => {
  try {
    localStorage.setItem(NOTIF_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage issues
  }
};

/**
 * Displays a notification using the active PWA Service Worker (required on Android Chrome)
 * with a clean fallback to window.Notification on desktop browsers.
 */
export const showMobilePushNotification = async ({
  title,
  body,
  tag = 'techflex-expense-reminder',
  url = '/dashboard/expenses',
}) => {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }

  const options = {
    body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag,
    renotify: true,
    vibrate: [180, 90, 180],
    data: { url },
  };

  try {
    if ('serviceWorker' in navigator) {
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(title, options);
        return true;
      }
    }

    const notif = new Notification(title, options);
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore
      }
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
};

/**
 * Requests OS/browser push notification permission cleanly on user tap.
 */
export const requestExpenseNotificationPermission = async () => {
  if (!isNotificationSupported()) {
    return { ok: false, status: 'unsupported', reason: 'Notifications are not supported in this browser.' };
  }

  if (Notification.permission === 'denied') {
    return {
      ok: false,
      status: 'denied',
      reason: 'Notifications are blocked in browser/app settings. Enable notifications in site settings and try again.',
    };
  }

  const perm = Notification.permission === 'granted'
    ? 'granted'
    : await Notification.requestPermission();

  if (perm === 'granted') {
    setPushReminderEnabled(true);
    return { ok: true, status: 'granted' };
  }

  return { ok: false, status: perm, reason: 'Permission was not granted.' };
};

/**
 * Checks current month's due recurring bills and triggers at most ONE push reminder per calendar day
 * when bills are due (today >= dueDay) or unpaid past due date.
 */
export const checkAndTriggerDueExpensePush = async (templates = [], expenses = [], force = false) => {
  if (!isNotificationSupported() || Notification.permission !== 'granted') return false;
  if (!force && !isPushReminderEnabled()) return false;
  if (!templates || templates.length === 0) return false;

  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const monthLabel = `${MONTHS_FULL[month - 1]} ${year}`;
  const todayKey = `${year}-${String(month).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const storageKey = `${LAST_PUSH_KEY_PREFIX}${todayKey}`;

  if (!force) {
    try {
      if (localStorage.getItem(storageKey) === 'sent') return false;
    } catch {
      // Ignore
    }
  }

  const summary = computeMonthlyBillStatus(templates, expenses, month, year);
  const reminderTargets = force ? summary.dueItems : summary.items.filter((i) => i.isDueTodayOrPassed);

  if (reminderTargets.length === 0) return false;

  const names = reminderTargets.slice(0, 3).map((i) => i.template.title).join(', ');
  const extra = reminderTargets.length > 3 ? ` +${reminderTargets.length - 3} more` : '';
  const title = `${reminderTargets.length} Monthly ${reminderTargets.length === 1 ? 'Bill' : 'Bills'} Due (${monthLabel})`;
  const body = `Due: ${names}${extra}. Open TechFlex Expenses to enter bill amount and mark paid.`;

  const sent = await showMobilePushNotification({
    title,
    body,
    tag: `techflex-due-bills-${year}-${month}`,
    url: '/dashboard/expenses',
  });

  if (sent && !force) {
    try {
      localStorage.setItem(storageKey, 'sent');
    } catch {
      // Ignore
    }
  }

  return sent;
};
