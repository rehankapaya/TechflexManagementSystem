import React, { useState, useMemo, useEffect } from 'react';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { ref, push, set, remove, update } from 'firebase/database';
import { downloadExpenseSample, parseExcelUpload, exportExpenses } from '../utils/bulkUpload';
import toast from 'react-hot-toast';
import { MONTHS_FULL, parseExactCalendarDate } from '../utils/monthUtils';
import {
  DEFAULT_RECURRING_TEMPLATES,
  ONE_TIME_SUGGESTIONS,
  formatBillingPeriod,
  getDefaultDateForBillingMonth,
  getExpenseBillingMonthYear,
  computeMonthlyBillStatus,
  getNotificationPermission,
  isPushReminderEnabled,
  setPushReminderEnabled,
  requestExpenseNotificationPermission,
  showMobilePushNotification,
  checkAndTriggerDueExpensePush
} from '../utils/recurringExpenses';
import { useModalClose } from '../hooks/useModalClose';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import {
  Receipt,
  Plus,
  FileSpreadsheet,
  Upload,
  Download,
  Pencil,
  Trash2,
  X,
  Calendar,
  CheckCircle2,
  DollarSign,
  BarChart3,
  Repeat,
  Bell,
  BellOff,
  BellRing,
  AlertTriangle,
  Clock,
  Sparkles,
  Link2
} from 'lucide-react';

const Expenses = () => {
  const { currentUser, isAdmin } = useAuth();
  const { expenses = [], courses = [], recurringExpenses = [] } = useData();
  const [loading, setLoading] = useState(false);
  const [savingBillId, setSavingBillId] = useState(null);

  const now = new Date();
  const [filterMonth, setFilterMonth] = useState(now.getMonth() + 1);
  const [filterYear, setFilterYear] = useState(now.getFullYear());
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState('all'); // 'all' | 'recurring' | 'manual'

  // Inline quick-entry state per recurring template: { [templateId]: amountString }
  const [billAmounts, setBillAmounts] = useState({});
  const [billDates, setBillDates] = useState({});
  const [expandedExtraIds, setExpandedExtraIds] = useState({});
  const [linkingTemplateId, setLinkingTemplateId] = useState(null);
  const [linkSelectedExpenseId, setLinkSelectedExpenseId] = useState({});
  const [showPausedTemplates, setShowPausedTemplates] = useState(false);

  // Edit expense modal state
  const [showEditExpenseModal, setShowEditExpenseModal] = useState(false);
  const [editFormData, setEditFormData] = useState(null);

  // Add / Edit Recurring Bill Template modal state
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState(null);
  const [templateForm, setTemplateForm] = useState({
    title: '',
    aliases: '',
    category: 'General',
    amountMode: 'variable',
    defaultAmount: '',
    dueDay: 10,
    isActive: true
  });

  // Mobile / PWA Push notification UI state
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [pushEnabled, setPushEnabled] = useState(() => isPushReminderEnabled());

  useModalClose(showEditExpenseModal && Boolean(editFormData), () => setShowEditExpenseModal(false));
  useModalClose(showTemplateModal, () => setShowTemplateModal(false));

  const today = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const [formData, setFormData] = useState({
    date: today,
    amount: '',
    description: '',
    courseName: 'General',
  });

  // Reset inline amount/date drafts whenever the active billing month/year changes
  useEffect(() => {
    setBillAmounts({});
    setBillDates({});
    setExpandedExtraIds({});
    setLinkingTemplateId(null);
  }, [filterMonth, filterYear]);

  // Compute recurring bill statuses for the selected month & year
  const monthlyBillSummary = useMemo(
    () => computeMonthlyBillStatus(recurringExpenses, expenses, filterMonth, filterYear),
    [recurringExpenses, expenses, filterMonth, filterYear]
  );

  const pausedTemplates = useMemo(
    () => (recurringExpenses || []).filter((t) => t && t.isActive === false),
    [recurringExpenses]
  );

  // ---------------- MANUAL / ONE-TIME EXPENSE HANDLERS ----------------

  const handleChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.amount || !formData.description) return;
    setLoading(true);
    try {
      const payload = {
        date: formData.date,
        amount: Number(formData.amount),
        description: formData.description.trim(),
        courseName: formData.courseName,
        isRecurring: false,
        addedBy: currentUser?.name || currentUser?.email || 'Admin',
        timestamp: new Date().toISOString()
      };
      await set(push(ref(db, 'expenses')), payload);
      toast.success('Manual expense saved');
      setFormData({ ...formData, amount: '', description: '' });
    } catch {
      toast.error('Error adding expense');
    } finally {
      setLoading(false);
    }
  };

  const handleEditExpense = (expense) => {
    setEditFormData({
      id: expense.id,
      date: expense.date,
      amount: expense.amount,
      description: expense.description,
      courseName: expense.courseName || 'General',
      recurringTemplateId: expense.recurringTemplateId || null,
      billingPeriod: expense.billingPeriod || null,
      isRecurring: Boolean(expense.isRecurring || expense.recurringTemplateId),
    });
    setShowEditExpenseModal(true);
  };

  const handleUpdateExpense = async (e) => {
    e.preventDefault();
    if (!editFormData.amount || !editFormData.description) return;
    setLoading(true);
    try {
      const parsedDate = parseExactCalendarDate(editFormData.date);
      const updatedBillingPeriod =
        editFormData.isRecurring && parsedDate
          ? formatBillingPeriod(parsedDate.getMonth() + 1, parsedDate.getFullYear())
          : editFormData.billingPeriod || null;

      const payload = {
        date: editFormData.date,
        amount: Number(editFormData.amount),
        description: editFormData.description.trim(),
        courseName: editFormData.courseName,
        isRecurring: Boolean(editFormData.isRecurring),
        recurringTemplateId: editFormData.recurringTemplateId || null,
        billingPeriod: updatedBillingPeriod,
        addedBy: currentUser?.name || currentUser?.email || 'Admin',
        timestamp: new Date().toISOString()
      };
      await set(ref(db, `expenses/${editFormData.id}`), payload);
      toast.success('Expense updated successfully');
      setShowEditExpenseModal(false);
      setEditFormData(null);
    } catch {
      toast.error('Error updating expense');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Delete this expense record?')) {
      await remove(ref(db, `expenses/${id}`));
      toast.success('Expense deleted');
    }
  };

  // ---------------- RECURRING BILL AUTOMATION HANDLERS ----------------

  const handleQuickSetupDefaults = async () => {
    if (!isAdmin) return toast.error('Only admins can set up monthly templates');
    setLoading(true);
    try {
      const existingLower = new Set(
        (recurringExpenses || []).map((t) => (t.title || '').trim().toLowerCase())
      );
      const toCreate = DEFAULT_RECURRING_TEMPLATES.filter(
        (t) => !existingLower.has(t.title.trim().toLowerCase())
      );
      if (toCreate.length === 0) {
        toast('Standard recurring bills already exist');
        return;
      }
      const updates = {};
      const nowIso = new Date().toISOString();
      toCreate.forEach((tpl) => {
        const key = push(ref(db, 'recurring_expenses')).key;
        updates[`recurring_expenses/${key}`] = {
          ...tpl,
          createdAt: nowIso,
          updatedAt: nowIso,
          createdBy: currentUser?.name || currentUser?.email || 'Admin',
        };
      });
      await update(ref(db), updates);
      toast.success(`Added ${toCreate.length} monthly bill templates!`);
    } catch (err) {
      toast.error('Setup failed: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const openAddTemplateModal = () => {
    setEditingTemplateId(null);
    setTemplateForm({
      title: '',
      aliases: '',
      category: 'General',
      amountMode: 'variable',
      defaultAmount: '',
      dueDay: 10,
      isActive: true,
    });
    setShowTemplateModal(true);
  };

  const openEditTemplateModal = (tpl) => {
    setEditingTemplateId(tpl.id);
    setTemplateForm({
      title: tpl.title || '',
      aliases: Array.isArray(tpl.aliases) ? tpl.aliases.join(', ') : (tpl.aliases || ''),
      category: tpl.category || 'General',
      amountMode: tpl.amountMode === 'fixed' ? 'fixed' : 'variable',
      defaultAmount: tpl.defaultAmount ? String(tpl.defaultAmount) : '',
      dueDay: tpl.dueDay || 10,
      isActive: tpl.isActive !== false,
    });
    setShowTemplateModal(true);
  };

  const handleSaveTemplate = async (e) => {
    e.preventDefault();
    if (!templateForm.title.trim()) return toast.error('Enter bill name');
    setLoading(true);
    try {
      const payload = {
        title: templateForm.title.trim(),
        aliases: templateForm.aliases.trim(),
        category: templateForm.category || 'General',
        amountMode: templateForm.amountMode,
        defaultAmount: Number(templateForm.defaultAmount) || 0,
        dueDay: Math.min(Math.max(1, parseInt(templateForm.dueDay, 10) || 10), 28),
        isActive: Boolean(templateForm.isActive),
        updatedAt: new Date().toISOString(),
      };

      if (editingTemplateId) {
        await update(ref(db, `recurring_expenses/${editingTemplateId}`), payload);
        toast.success('Recurring bill updated');
      } else {
        payload.createdAt = new Date().toISOString();
        payload.createdBy = currentUser?.name || currentUser?.email || 'Admin';
        await set(push(ref(db, 'recurring_expenses')), payload);
        toast.success('Recurring bill template added');
      }
      setShowTemplateModal(false);
    } catch (err) {
      toast.error('Failed to save template: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteTemplate = async (tpl) => {
    if (!window.confirm(`Remove recurring bill "${tpl.title}"? Past paid expenses remain in the ledger.`)) return;
    try {
      await remove(ref(db, `recurring_expenses/${tpl.id}`));
      toast.success('Recurring bill removed');
    } catch (err) {
      toast.error('Delete failed: ' + err.message);
    }
  };

  const handleToggleTemplateActive = async (tpl) => {
    try {
      await update(ref(db, `recurring_expenses/${tpl.id}`), {
        isActive: tpl.isActive === false,
        updatedAt: new Date().toISOString(),
      });
      toast.success(tpl.isActive === false ? `${tpl.title} activated` : `${tpl.title} paused`);
    } catch (err) {
      toast.error('Update failed: ' + err.message);
    }
  };

  const handleRecordRecurringBill = async (e, item) => {
    e.preventDefault();
    const { template, dueDay } = item;
    const rawAmt =
      billAmounts[template.id] !== undefined
        ? billAmounts[template.id]
        : template.defaultAmount > 0
          ? String(template.defaultAmount)
          : '';
    const numericAmt = Number(rawAmt);
    if (!numericAmt || numericAmt <= 0) {
      return toast.error(`Please enter the bill amount for ${template.title}`);
    }

    const entryDate =
      billDates[template.id] || getDefaultDateForBillingMonth(filterMonth, filterYear, dueDay);
    const billingPeriod = formatBillingPeriod(filterMonth, filterYear);

    setSavingBillId(template.id);
    try {
      const payload = {
        date: entryDate,
        amount: numericAmt,
        description: template.title,
        courseName: template.category || 'General',
        recurringTemplateId: template.id,
        billingPeriod,
        isRecurring: true,
        addedBy: currentUser?.name || currentUser?.email || 'Admin',
        timestamp: new Date().toISOString(),
      };
      await set(push(ref(db, 'expenses')), payload);
      toast.success(`${template.title} (${MONTHS_FULL[filterMonth - 1]} ${filterYear}) recorded!`);
      setBillAmounts((prev) => {
        const next = { ...prev };
        delete next[template.id];
        return next;
      });
      setExpandedExtraIds((prev) => ({ ...prev, [template.id]: false }));
    } catch (err) {
      toast.error('Failed to record bill: ' + err.message);
    } finally {
      setSavingBillId(null);
    }
  };

  const handleLinkExistingExpense = async (template) => {
    const selectedId = linkSelectedExpenseId[template.id];
    if (!selectedId) return toast.error('Select an existing expense entry to link');
    const exp = expenses.find((x) => x.id === selectedId);
    if (!exp) return toast.error('Expense entry not found');

    const billingPeriod = formatBillingPeriod(filterMonth, filterYear);
    setSavingBillId(template.id);
    try {
      const updates = {
        [`expenses/${exp.id}/recurringTemplateId`]: template.id,
        [`expenses/${exp.id}/billingPeriod`]: billingPeriod,
        [`expenses/${exp.id}/isRecurring`]: true,
      };

      // Also remember the legacy entry name as an alias on the template so future months auto-sync
      const expDesc = (exp.description || '').trim();
      if (expDesc) {
        const existingAliases = (Array.isArray(template.aliases)
          ? template.aliases
          : String(template.aliases || '').split(',')
        )
          .map((a) => a.trim())
          .filter(Boolean);
        const alreadyHas =
          expDesc.toLowerCase() === (template.title || '').trim().toLowerCase() ||
          existingAliases.some((a) => a.toLowerCase() === expDesc.toLowerCase());
        if (!alreadyHas) {
          updates[`recurring_expenses/${template.id}/aliases`] = [...existingAliases, expDesc].join(', ');
        }
      }

      await update(ref(db), updates);
      toast.success(`Linked "${exp.description}" to ${template.title}!`);
      setLinkingTemplateId(null);
    } catch (err) {
      toast.error('Failed to link entry: ' + err.message);
    } finally {
      setSavingBillId(null);
    }
  };

  // ---------------- MOBILE PUSH REMINDER HANDLERS ----------------

  const handleEnableOrTogglePush = async () => {
    if (notifPerm === 'unsupported') {
      return toast.error('This browser does not support push notifications.');
    }

    if (notifPerm === 'granted') {
      const next = !pushEnabled;
      setPushReminderEnabled(next);
      setPushEnabled(next);
      toast.success(next ? 'Monthly bill due alerts turned ON' : 'Monthly bill due alerts paused');
      return;
    }

    const res = await requestExpenseNotificationPermission();
    setNotifPerm(res.status);
    if (res.ok) {
      setPushEnabled(true);
      toast.success('Push reminders enabled for this device!');
      const sentDue = await checkAndTriggerDueExpensePush(recurringExpenses, expenses, true);
      if (!sentDue) {
        await showMobilePushNotification({
          title: 'TechFlex Expense Alerts Active',
          body: 'You will receive reminders on this device whenever monthly bills (Rent, Internet, Electricity) are due.',
          tag: 'techflex-expense-welcome',
        });
      }
    } else {
      toast.error(res.reason || 'Could not enable notifications');
    }
  };

  const handleSendTestPush = async () => {
    if (notifPerm !== 'granted') {
      return handleEnableOrTogglePush();
    }
    const sentDue = await checkAndTriggerDueExpensePush(recurringExpenses, expenses, true);
    if (sentDue) {
      toast.success('Due bill reminder pushed to notification tray!');
    } else {
      const ok = await showMobilePushNotification({
        title: `TechFlex Monthly Bills (${MONTHS_FULL[filterMonth - 1]} ${filterYear})`,
        body: 'All active recurring monthly bills are currently paid!',
        tag: 'techflex-expense-test',
      });
      if (ok) toast.success('Test notification sent!');
      else toast.error('Notification could not be displayed by browser');
    }
  };

  // ---------------- BULK UPLOAD HANDLER ----------------

  const handleBulkUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setLoading(true);
    try {
      const rows = await parseExcelUpload(file);
      let successCount = 0;

      for (const row of rows) {
        const date = row['Date (DD-MMM-YYYY)'] || row['Date (YYYY-MM-DD)'] || row['Date'];
        const course = row['Course Name'] || row['Course Name (or General)'] || row['Course Category'];
        const desc = row['Description'];
        const amt = row['Amount'];

        if (date && desc && amt) {
          const payload = {
            date,
            amount: Number(amt),
            description: desc,
            courseName: course || 'General',
            isRecurring: false,
            addedBy: currentUser?.name || currentUser?.email || 'Admin',
            timestamp: new Date().toISOString()
          };
          await set(push(ref(db, 'expenses')), payload);
          successCount++;
        }
      }

      toast.success(`Successfully uploaded ${successCount} expenses!`);
    } catch (error) {
      toast.error('Failed to upload: ' + error.message);
    } finally {
      setLoading(false);
      e.target.value = null;
    }
  };

  // ---------------- DERIVED DATA ----------------

  const currentYear = new Date().getFullYear();
  const years = Array.from(
    new Set([
      currentYear,
      ...expenses.map((e) => {
        const my = getExpenseBillingMonthYear(e);
        return my ? my.year : NaN;
      })
    ])
  )
    .filter((y) => !isNaN(y))
    .sort((a, b) => a - b);

  const monthsFull = MONTHS_FULL;

  const monthAllExpenses = useMemo(() => {
    return expenses
      .filter((e) => {
        const my = getExpenseBillingMonthYear(e);
        return my && my.month === parseInt(filterMonth, 10) && my.year === parseInt(filterYear, 10);
      })
      .sort((a, b) => {
        const da = parseExactCalendarDate(a.date)?.getTime() || 0;
        const dbDate = parseExactCalendarDate(b.date)?.getTime() || 0;
        return dbDate - da;
      });
  }, [expenses, filterMonth, filterYear]);

  const filteredExpenses = useMemo(() => {
    if (ledgerTypeFilter === 'recurring') {
      return monthAllExpenses.filter((e) => Boolean(e.isRecurring || e.recurringTemplateId));
    }
    if (ledgerTypeFilter === 'manual') {
      return monthAllExpenses.filter((e) => !(e.isRecurring || e.recurringTemplateId));
    }
    return monthAllExpenses;
  }, [monthAllExpenses, ledgerTypeFilter]);

  const totalExpense = monthAllExpenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const categoryData = monthAllExpenses.reduce((acc, curr) => {
    const cat = curr.courseName || 'General';
    acc[cat] = (acc[cat] || 0) + (Number(curr.amount) || 0);
    return acc;
  }, {});

  const chartData = Object.keys(categoryData).map((key) => ({
    name: key,
    amount: categoryData[key]
  }));

  const COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#6366F1'];

  return (
    <div className="space-y-6 font-sans animate-fade-in pb-10">
      {/* HEADER & MONTH SUMMARY */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2">
            <Receipt className="text-blue-600" size={22} />
            <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
              Operating Expenses
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 sm:mt-1 font-medium">
            Automate recurring monthly bills with due alerts & record occasional expenses manually
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Month Total & Due Pills */}
          <div className="px-4 py-2.5 rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/20 flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center font-bold shrink-0">
              <DollarSign size={16} />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-100 block leading-none">
                {monthsFull[filterMonth - 1]} {filterYear} Total
              </span>
              <div className="text-lg sm:text-xl font-black font-mono mt-0.5 leading-tight">
                PKR {totalExpense.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* RECURRING MONTHLY BILLS AUTOMATION PANEL */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 bg-slate-50/70 border-b border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <Repeat size={18} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight">
                  Monthly Recurring Bills
                </h2>
                <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold">
                  {monthsFull[filterMonth - 1]} {filterYear}
                </span>
                {monthlyBillSummary.totalCount > 0 && (
                  monthlyBillSummary.dueCount > 0 ? (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${
                      monthlyBillSummary.overdueCount > 0
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}>
                      {monthlyBillSummary.dueCount} Due · {monthlyBillSummary.paidCount}/{monthlyBillSummary.totalCount} Paid
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                      All {monthlyBillSummary.totalCount} Paid
                    </span>
                  )
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
                Just type the bill amount and click Add — unpaid bills automatically stay marked Due for the selected month
              </p>
            </div>
          </div>

          {/* Push Notification Controls & Template Management */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleEnableOrTogglePush}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                notifPerm === 'granted' && pushEnabled
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                  : notifPerm === 'denied'
                    ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
              title="Enable or toggle mobile browser push notifications for due monthly bills"
            >
              {notifPerm === 'granted' && pushEnabled ? (
                <BellRing size={14} className="text-emerald-600" />
              ) : notifPerm === 'denied' ? (
                <BellOff size={14} className="text-rose-600" />
              ) : (
                <Bell size={14} className="text-indigo-600" />
              )}
              <span>
                {notifPerm === 'granted' && pushEnabled
                  ? 'Push Alerts: On'
                  : notifPerm === 'granted'
                    ? 'Push Alerts: Paused'
                    : notifPerm === 'denied'
                      ? 'Push Blocked'
                      : 'Enable Mobile Push'}
              </span>
            </button>

            {notifPerm === 'granted' && (
              <button
                type="button"
                onClick={handleSendTestPush}
                className="px-2.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-600 text-[11px] font-bold transition-colors cursor-pointer"
                title="Send a test due reminder notification now"
              >
                Test Alert
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={openAddTemplateModal}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer"
              >
                <Plus size={14} />
                <span>Add Recurring Bill</span>
              </button>
            )}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {monthlyBillSummary.items.length === 0 ? (
            <div className="p-5 sm:p-6 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center mx-auto">
                <Repeat size={20} />
              </div>
              <div className="max-w-lg mx-auto space-y-1">
                <h3 className="text-sm font-bold text-slate-900">No monthly recurring bills configured yet</h3>
                <p className="text-xs text-slate-500">
                  Set up regular bills once (Rent, Electricity, Internet, Maintenance) so each month you only enter the bill amount in one tap and receive due alerts.
                </p>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleQuickSetupDefaults}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles size={14} />
                    <span>Quick Setup Standard Bills (Rent, Electricity, Internet, Maintenance)</span>
                  </button>
                  <button
                    type="button"
                    onClick={openAddTemplateModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Add Custom Bill</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {monthlyBillSummary.items.map((item) => {
                const { template, isPaid, isOverdue, dueDay, paidAmount, lastPaidDate } = item;
                const defaultDraftAmt = template.defaultAmount > 0 ? String(template.defaultAmount) : '';
                const draftAmount =
                  billAmounts[template.id] !== undefined ? billAmounts[template.id] : defaultDraftAmt;
                const draftDate =
                  billDates[template.id] || getDefaultDateForBillingMonth(filterMonth, filterYear, dueDay);
                const showEntryForm = !isPaid || Boolean(expandedExtraIds[template.id]);

                return (
                  <div
                    key={template.id}
                    className={`p-3.5 sm:p-4 rounded-2xl border transition-all space-y-3 ${
                      isPaid
                        ? 'bg-emerald-50/40 border-emerald-200/80'
                        : isOverdue
                          ? 'bg-rose-50/50 border-rose-200 shadow-2xs'
                          : 'bg-amber-50/40 border-amber-200/90 shadow-2xs'
                    }`}
                  >
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-extrabold text-sm text-slate-900 truncate">
                            {template.title}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-600 uppercase">
                            {template.category || 'General'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-semibold">
                            {template.amountMode === 'fixed' ? 'Fixed' : 'Variable Bill'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap text-[11px]">
                          {isPaid ? (
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                              <CheckCircle2 size={13} />
                              <span>
                                Paid: PKR {paidAmount.toLocaleString()}
                                {lastPaidDate ? ` · ${parseExactCalendarDate(lastPaidDate)?.toLocaleDateString('en-GB') || lastPaidDate}` : ''}
                              </span>
                            </span>
                          ) : isOverdue ? (
                            <span className="inline-flex items-center gap-1 font-bold text-rose-700">
                              <AlertTriangle size={13} />
                              <span>Overdue (Due Day: {dueDay}) — Not Added for {monthsFull[filterMonth - 1]}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-bold text-amber-800">
                              <Clock size={13} />
                              <span>Due for {monthsFull[filterMonth - 1]} (Due Day: {dueDay})</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {!isPaid && monthlyBillSummary.unlinkedMonthExpenses.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setLinkingTemplateId((cur) => (cur === template.id ? null : template.id))
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 text-slate-600 hover:text-indigo-700 text-[10px] font-bold cursor-pointer"
                            title="Link an existing expense entry from this month instead of adding a duplicate"
                          >
                            <Link2 size={11} />
                            <span>{linkingTemplateId === template.id ? 'Close' : 'Link Old'}</span>
                          </button>
                        )}
                        {isPaid && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedExtraIds((prev) => ({ ...prev, [template.id]: !prev[template.id] }))
                            }
                            className="px-2 py-1 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold cursor-pointer"
                            title="Add another payment entry for this bill in this month"
                          >
                            {expandedExtraIds[template.id] ? 'Hide' : '+ Extra'}
                          </button>
                        )}
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditTemplateModal(template)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-white border border-transparent hover:border-slate-200 transition-colors cursor-pointer"
                              title="Edit Recurring Template"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTemplate(template)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-white border border-transparent hover:border-slate-200 transition-colors cursor-pointer"
                              title="Remove Recurring Template"
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Inline 1-Tap Quick Entry Form */}
                    {showEntryForm && (
                      <form
                        onSubmit={(e) => handleRecordRecurringBill(e, item)}
                        className="flex flex-wrap sm:flex-nowrap items-center gap-2 pt-1"
                      >
                        <div className="relative flex-1 min-w-[125px]">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400">
                            PKR
                          </span>
                          <input
                            type="number"
                            min="1"
                            step="any"
                            placeholder={template.defaultAmount > 0 ? String(template.defaultAmount) : 'Enter bill amount'}
                            value={draftAmount}
                            onChange={(e) =>
                              setBillAmounts((prev) => ({ ...prev, [template.id]: e.target.value }))
                            }
                            required
                            className="w-full h-9 pl-10 pr-2.5 rounded-xl border border-slate-200 bg-white text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                          />
                        </div>

                        <input
                          type="date"
                          aria-label={`${template.title} date`}
                          value={draftDate}
                          onChange={(e) =>
                            setBillDates((prev) => ({ ...prev, [template.id]: e.target.value }))
                          }
                          required
                          className="h-9 px-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 w-[132px] shrink-0 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        />

                        <button
                          type="submit"
                          disabled={savingBillId === template.id}
                          className={`h-9 px-3.5 rounded-xl text-white text-xs font-bold inline-flex items-center justify-center gap-1 shadow-2xs transition-colors cursor-pointer shrink-0 disabled:opacity-60 ${
                            isOverdue
                              ? 'bg-rose-600 hover:bg-rose-700'
                              : 'bg-emerald-600 hover:bg-emerald-700'
                          }`}
                        >
                          <Plus size={13} />
                          <span>{savingBillId === template.id ? 'Adding...' : 'Add Bill'}</span>
                        </button>
                      </form>
                    )}

                    {/* Optional Inline Link-Existing Picker */}
                    {!isPaid && linkingTemplateId === template.id && monthlyBillSummary.unlinkedMonthExpenses.length > 0 && (
                      <div className="p-2.5 rounded-xl bg-white border border-indigo-200 flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <select
                          aria-label={`Select existing expense for ${template.title}`}
                          value={linkSelectedExpenseId[template.id] || ''}
                          onChange={(e) =>
                            setLinkSelectedExpenseId((prev) => ({ ...prev, [template.id]: e.target.value }))
                          }
                          className="flex-1 min-w-[160px] h-8 px-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800"
                        >
                          <option value="">Select existing {monthsFull[filterMonth - 1]} entry...</option>
                          {monthlyBillSummary.unlinkedMonthExpenses.map((exp) => (
                            <option key={exp.id} value={exp.id}>
                              {exp.description} — PKR {Number(exp.amount || 0).toLocaleString()} ({parseExactCalendarDate(exp.date)?.toLocaleDateString('en-GB') || exp.date})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => handleLinkExistingExpense(template)}
                          disabled={savingBillId === template.id}
                          className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer shrink-0 disabled:opacity-60"
                        >
                          Link & Mark Paid
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Paused Templates Toggle (for Admins) */}
          {pausedTemplates.length > 0 && isAdmin && (
            <div className="mt-4 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowPausedTemplates((s) => !s)}
                className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                {showPausedTemplates ? 'Hide' : 'Show'} {pausedTemplates.length} paused recurring{' '}
                {pausedTemplates.length === 1 ? 'bill' : 'bills'}
              </button>
              {showPausedTemplates && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {pausedTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700"
                    >
                      <span className="font-bold">{tpl.title}</span>
                      <button
                        type="button"
                        onClick={() => handleToggleTemplateActive(tpl)}
                        className="text-emerald-700 font-bold hover:underline cursor-pointer"
                      >
                        Resume
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(tpl)}
                        className="text-rose-600 hover:text-rose-800 cursor-pointer"
                        title="Delete permanently"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* MAIN TWO-COLUMN GRID: ONE-TIME MANUAL EXPENSE + LEDGER & CHART */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: ONE-TIME MANUAL FORM & BULK EXCEL (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Manual One-Time Expense Form */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="pb-3 mb-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <Plus size={18} className="text-blue-600" />
                <span>One-Time / Manual Expense</span>
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                For occasional purchases: certificates printing, stationery, cables, repairs, etc.
              </p>
            </div>

            {/* Quick-Tap Suggestion Chips */}
            <div className="flex flex-wrap gap-1.5 mb-4">
              {ONE_TIME_SUGGESTIONS.map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, description: label }))}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                    formData.description === label
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  + {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Date
                </label>
                <input
                  type="date"
                  name="date"
                  value={formData.date}
                  onChange={handleChange}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Course / Department Category
                </label>
                <select
                  name="courseName"
                  value={formData.courseName}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                >
                  <option value="General">General / Administrative</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Description
                </label>
                <input
                  type="text"
                  name="description"
                  placeholder="e.g. Certificates print, Marker box, LAN cable"
                  value={formData.description}
                  onChange={handleChange}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Amount (PKR)
                </label>
                <input
                  type="number"
                  name="amount"
                  placeholder="0.00"
                  value={formData.amount}
                  onChange={handleChange}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-emerald-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <CheckCircle2 size={16} />
                <span>{loading ? 'Recording...' : 'Save One-Time Expense'}</span>
              </button>
            </form>
          </div>

          {/* Bulk Operations */}
          {isAdmin && (
            <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <FileSpreadsheet className="text-emerald-600" size={18} />
                <h3 className="text-sm font-bold text-slate-900 tracking-tight">Bulk Excel Actions</h3>
              </div>
              <p className="text-xs text-slate-500 leading-relaxed">
                Import historical expenses or export {monthsFull[filterMonth - 1]} {filterYear} records to an Excel file.
              </p>
              <div className="flex flex-col gap-2.5">
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={downloadExpenseSample}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-all cursor-pointer"
                  >
                    <Download size={14} />
                    <span>Sample File</span>
                  </button>
                  <input
                    type="file"
                    accept=".xlsx, .xls"
                    onChange={handleBulkUpload}
                    id="expense-upload"
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => document.getElementById('expense-upload').click()}
                    disabled={loading}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all shadow-xs disabled:opacity-60 cursor-pointer"
                  >
                    <Upload size={14} />
                    <span>Upload File</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => exportExpenses(monthAllExpenses, `${monthsFull[filterMonth - 1]}_${filterYear}`)}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all cursor-pointer"
                >
                  <FileSpreadsheet size={14} className="text-emerald-600" />
                  <span>Export {monthsFull[filterMonth - 1]} Expenses</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: CHART & TABLE (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Recharts Distribution */}
          {chartData.length > 0 && (
            <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <BarChart3 className="text-blue-600" size={18} />
                <h3 className="text-sm font-bold text-slate-900 tracking-tight">
                  Category Breakdown ({monthsFull[filterMonth - 1]} {filterYear})
                </h3>
              </div>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                    <Tooltip
                      formatter={(val) => [`PKR ${Number(val).toLocaleString()}`, 'Amount']}
                      contentStyle={{ borderRadius: '12px', border: '1px solid #E2E8F0', fontSize: '12px' }}
                    />
                    <Bar dataKey="amount" radius={[6, 6, 0, 0]}>
                      {chartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Expenses Ledger Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 bg-slate-50/70 border-b border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-700">Expense Ledger</span>
                <span className="font-mono text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">
                  {filteredExpenses.length} Records
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Type Filter Pills */}
                <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200/80">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'recurring', label: 'Monthly Bills' },
                    { id: 'manual', label: 'One-Time' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setLedgerTypeFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        ledgerTypeFilter === tab.id
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Month & Year Filter */}
                <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-white border border-slate-200 shadow-2xs">
                  <Calendar size={13} className="text-blue-600 shrink-0" />
                  <select
                    aria-label="Billing Month"
                    value={filterMonth}
                    onChange={(e) => setFilterMonth(Number(e.target.value))}
                    className="bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer"
                  >
                    {monthsFull.map((m, i) => (
                      <option key={m} value={i + 1}>{m}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Billing Year"
                    value={filterYear}
                    onChange={(e) => setFilterYear(Number(e.target.value))}
                    className="bg-transparent text-xs font-mono font-bold text-slate-800 outline-none cursor-pointer border-l border-slate-200 pl-1.5"
                  >
                    {years.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* MOBILE EXPENSES CARDS (< md) */}
            <div className="block md:hidden space-y-3 p-3 bg-slate-100/70 rounded-2xl">
              {filteredExpenses.length > 0 ? (
                filteredExpenses.map((e) => {
                  const isRec = Boolean(e.isRecurring || e.recurringTemplateId);
                  const displayDate = parseExactCalendarDate(e.date)?.toLocaleDateString('en-GB') || e.date;
                  return (
                    <div
                      key={`mob_exp_${e.id}`}
                      className="p-4 space-y-2.5 bg-white rounded-2xl border border-slate-300 shadow-[0_2px_8px_rgba(15,23,42,0.05)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold border uppercase tracking-wider ${
                              e.courseName === 'General'
                                ? 'bg-slate-100 text-slate-800 border-slate-300'
                                : 'bg-amber-100 text-amber-900 border-amber-300'
                            }`}
                          >
                            {e.courseName}
                          </span>
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              isRec
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {isRec ? 'Monthly Bill' : 'One-Time'}
                          </span>
                          <span className="font-mono text-xs font-semibold text-slate-500">
                            {displayDate}
                          </span>
                        </div>

                        {isAdmin && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEditExpense(e)}
                              className="p-1.5 rounded-lg text-blue-700 hover:bg-blue-50 bg-blue-50/50 transition-colors cursor-pointer border border-blue-200"
                              title="Edit Expense"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(e.id)}
                              className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-50 bg-rose-50/50 transition-colors cursor-pointer border border-rose-200"
                              title="Delete Expense"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </div>

                      <p className="text-sm font-bold text-slate-900 leading-snug">
                        {e.description}
                      </p>

                      <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs">
                        <span className="text-[11px] text-slate-600 font-medium">
                          Added by: <strong className="text-slate-900 font-bold">{e.addedBy || 'Admin'}</strong>
                        </span>
                        <span className="font-mono font-black text-sm text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                          PKR {Number(e.amount).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-8 text-center text-slate-500 text-xs font-semibold">
                  No expenses recorded for {monthsFull[filterMonth - 1]} {filterYear}.
                </div>
              )}
            </div>

            {/* DESKTOP TABLE (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase font-bold tracking-wider text-[11px]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Category / Type</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4">Added By</th>
                    {isAdmin && <th className="py-3 px-4 text-center">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredExpenses.length > 0 ? (
                    filteredExpenses.map((e) => {
                      const isRec = Boolean(e.isRecurring || e.recurringTemplateId);
                      const displayDate = parseExactCalendarDate(e.date)?.toLocaleDateString('en-GB') || e.date;
                      return (
                        <tr key={e.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4 font-mono text-slate-600 font-medium whitespace-nowrap">
                            {displayDate}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${
                                  e.courseName === 'General'
                                    ? 'bg-slate-100 text-slate-700 border-slate-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                {e.courseName}
                              </span>
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  isRec
                                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                    : 'bg-slate-50 text-slate-500 border-slate-200'
                                }`}
                              >
                                {isRec ? 'Bill' : 'Manual'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-medium text-slate-900 max-w-[210px] truncate">
                            {e.description}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                            PKR {Number(e.amount).toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4 text-[11px] text-slate-400 font-medium">
                            {e.addedBy || 'Admin'}
                          </td>
                          {isAdmin && (
                            <td className="py-3.5 px-4 text-center">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleEditExpense(e)}
                                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                  title="Edit Expense"
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(e.id)}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                  title="Delete Expense"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={isAdmin ? 6 : 5} className="py-12 text-center text-slate-400 text-xs">
                        No expenses recorded for {monthsFull[filterMonth - 1]} {filterYear}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* ADD / EDIT RECURRING BILL TEMPLATE MODAL */}
      {showTemplateModal && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setShowTemplateModal(false); }}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95"
          >
            <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100 shrink-0 bg-slate-50/60">
              <h3 className="text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
                <Repeat size={18} className="text-indigo-600" />
                <span>{editingTemplateId ? 'Edit Recurring Bill' : 'Add Monthly Recurring Bill'}</span>
              </h3>
              <button
                type="button"
                aria-label="Close Dialog"
                onClick={() => setShowTemplateModal(false)}
                className="w-9 h-9 rounded-full bg-slate-100 text-slate-500 hover:text-slate-700 hover:bg-slate-200 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveTemplate} className="p-5 sm:p-6 overflow-y-auto overscroll-contain space-y-4 flex-1">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Bill Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Electricity Bill, PTCL Internet, Rent"
                  value={templateForm.title}
                  onChange={(e) => setTemplateForm({ ...templateForm, title: e.target.value })}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Old Names / Aliases (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. KE BILL, Bijli, Maintanance (comma separated)"
                  value={templateForm.aliases}
                  onChange={(e) => setTemplateForm({ ...templateForm, aliases: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Automatically matches past manual entries saved under older names.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                    Category
                  </label>
                  <select
                    value={templateForm.category}
                    onChange={(e) => setTemplateForm({ ...templateForm, category: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold"
                  >
                    <option value="General">General</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                    Monthly Due Day (1–28)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="28"
                    value={templateForm.dueDay}
                    onChange={(e) => setTemplateForm({ ...templateForm, dueDay: e.target.value })}
                    required
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Bill Amount Behavior
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTemplateForm({ ...templateForm, amountMode: 'variable' })}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                      templateForm.amountMode === 'variable'
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-900 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <div>Variable Monthly</div>
                    <div className="text-[10px] font-normal opacity-75">e.g. Electricity, Maintenance</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTemplateForm({ ...templateForm, amountMode: 'fixed' })}
                    className={`p-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                      templateForm.amountMode === 'fixed'
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-900 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <div>Fixed Amount</div>
                    <div className="text-[10px] font-normal opacity-75">e.g. Rent, Fiber Internet</div>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Default / Fixed Amount (PKR) {templateForm.amountMode === 'variable' ? '(Optional)' : ''}
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder={templateForm.amountMode === 'fixed' ? 'Enter monthly fixed amount' : 'Leave 0 to type exact bill each month'}
                  value={templateForm.defaultAmount}
                  onChange={(e) => setTemplateForm({ ...templateForm, defaultAmount: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-emerald-700"
                />
              </div>

              {editingTemplateId && (
                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={templateForm.isActive}
                    onChange={(e) => setTemplateForm({ ...templateForm, isActive: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>Active (show due status & push alerts every month)</span>
                </label>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 size={16} />
                  <span>{loading ? 'Saving...' : editingTemplateId ? 'Update Bill' : 'Create Recurring Bill'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowTemplateModal(false)}
                  className="px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT EXPENSE MODAL */}
      {showEditExpenseModal && editFormData && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setShowEditExpenseModal(false); }}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95"
          >
            <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100 shrink-0 bg-slate-50/60">
              <h3 className="text-base font-bold text-slate-900 tracking-tight">Edit Expense Record</h3>
              <button
                type="button"
                aria-label="Close Dialog"
                onClick={() => setShowEditExpenseModal(false)}
                className="w-9 h-9 rounded-full bg-slate-100 text-slate-500 hover:text-slate-700 hover:bg-slate-200 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUpdateExpense} className="p-5 sm:p-6 overflow-y-auto overscroll-contain space-y-4 flex-1">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Date
                </label>
                <input
                  type="date"
                  value={editFormData.date}
                  onChange={(e) => setEditFormData({ ...editFormData, date: e.target.value })}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Category
                </label>
                <select
                  value={editFormData.courseName}
                  onChange={(e) => setEditFormData({ ...editFormData, courseName: e.target.value })}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold"
                >
                  <option value="General">General / Administrative</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Description
                </label>
                <input
                  type="text"
                  value={editFormData.description}
                  onChange={(e) => setEditFormData({ ...editFormData, description: e.target.value })}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5 uppercase tracking-wider">
                  Amount (PKR)
                </label>
                <input
                  type="number"
                  value={editFormData.amount}
                  onChange={(e) => setEditFormData({ ...editFormData, amount: e.target.value })}
                  required
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-emerald-700"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 size={16} />
                  <span>{loading ? 'Updating...' : 'Update Expense'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEditExpenseModal(false)}
                  className="px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Expenses;
