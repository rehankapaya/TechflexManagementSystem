import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { Calendar, ChevronLeft, ChevronRight, ChevronDown, Check, X } from 'lucide-react';
import { MONTHS_SHORT, getCanonicalShortMonth, getMonthIndex } from '../utils/monthUtils';

/**
 * Shared hook managing 3 intuitive billing month filter modes:
 *  - 'single': Quick single-month picker with Prev/Next arrows (default)
 *  - 'multi':  Multi-select arbitrary month chips across any year(s)
 *  - 'range':  Classic From Month/Year -> To Month/Year continuous range
 */
export const useMonthFilter = () => {
  const now = new Date();
  const currentMonth = getCanonicalShortMonth(now);
  const currentYearNum = now.getFullYear();
  const currentYear = String(currentYearNum);

  const [mode, setMode] = useState('single'); // 'single' | 'multi' | 'range'

  // Single mode state
  const [singleMonth, setSingleMonth] = useState(currentMonth);
  const [singleYear, setSingleYear] = useState(currentYear);

  // Multi-select mode state ('Mon_YYYY' keys)
  const [multiYear, setMultiYear] = useState(currentYearNum);
  const [selectedKeys, setSelectedKeys] = useState([`${currentMonth}_${currentYear}`]);

  // Range mode state
  const [fromMonth, setFromMonth] = useState(currentMonth);
  const [fromYear, setFromYear] = useState(currentYear);
  const [toMonth, setToMonth] = useState(currentMonth);
  const [toYear, setToYear] = useState(currentYear);

  const selectedPeriods = useMemo(() => {
    if (mode === 'single') {
      const yNum = parseInt(singleYear, 10) || currentYearNum;
      const mIdx = getMonthIndex(singleMonth);
      const m = MONTHS_SHORT[mIdx] || currentMonth;
      return [{
        m,
        y: yNum,
        key: `${m}_${yNum}`,
        sortValue: new Date(yNum, mIdx, 1).getTime()
      }];
    }

    if (mode === 'multi') {
      const list = selectedKeys
        .map((key) => {
          const [mRaw, yRaw] = key.split('_');
          const yNum = parseInt(yRaw, 10);
          const mIdx = getMonthIndex(mRaw);
          if (isNaN(yNum) || mIdx < 0) return null;
          const m = MONTHS_SHORT[mIdx];
          return {
            m,
            y: yNum,
            key: `${m}_${yNum}`,
            sortValue: new Date(yNum, mIdx, 1).getTime()
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.sortValue - b.sortValue);

      if (list.length > 0) return list;
      // Safe fallback to single month if user cleared all chips temporarily
      const mIdx = getMonthIndex(currentMonth);
      return [{
        m: currentMonth,
        y: currentYearNum,
        key: `${currentMonth}_${currentYearNum}`,
        sortValue: new Date(currentYearNum, mIdx, 1).getTime()
      }];
    }

    // 'range'
    const fy = parseInt(fromYear, 10) || currentYearNum;
    const ty = parseInt(toYear, 10) || currentYearNum;
    const start = new Date(fy, getMonthIndex(fromMonth), 1);
    const end = new Date(ty, getMonthIndex(toMonth), 1);
    const range = [];
    const current = new Date(start);
    let safety = 0;
    while (current <= end && safety < 120) {
      const m = getCanonicalShortMonth(current);
      const y = current.getFullYear();
      range.push({ m, y, key: `${m}_${y}`, sortValue: current.getTime() });
      current.setMonth(current.getMonth() + 1);
      safety++;
    }
    if (range.length === 0) {
      return [{
        m: fromMonth,
        y: fy,
        key: `${fromMonth}_${fy}`,
        sortValue: start.getTime()
      }];
    }
    return range;
  }, [mode, singleMonth, singleYear, selectedKeys, fromMonth, fromYear, toMonth, toYear, currentMonth, currentYearNum]);

  const resetMonthFilter = useCallback(() => {
    setMode('single');
    setSingleMonth(currentMonth);
    setSingleYear(currentYear);
    setMultiYear(currentYearNum);
    setSelectedKeys([`${currentMonth}_${currentYear}`]);
    setFromMonth(currentMonth);
    setFromYear(currentYear);
    setToMonth(currentMonth);
    setToYear(currentYear);
  }, [currentMonth, currentYear, currentYearNum]);

  const setYearToDateRange = useCallback(() => {
    setMode('range');
    setFromMonth('Jan');
    setFromYear(currentYear);
    setToMonth(currentMonth);
    setToYear(currentYear);
  }, [currentMonth, currentYear]);

  const periodSummaryLabel = useMemo(() => {
    if (selectedPeriods.length === 1) {
      return `${selectedPeriods[0].m} ${selectedPeriods[0].y}`;
    }
    if (mode === 'range') {
      const first = selectedPeriods[0];
      const last = selectedPeriods[selectedPeriods.length - 1];
      return `${first.m} ${first.y} – ${last.m} ${last.y}`;
    }
    if (selectedPeriods.length <= 3) {
      return selectedPeriods.map((p) => `${p.m} ${p.y}`).join(', ');
    }
    return `${selectedPeriods.length} Months`;
  }, [selectedPeriods, mode]);

  return {
    mode,
    setMode,
    singleMonth,
    setSingleMonth,
    singleYear,
    setSingleYear,
    multiYear,
    setMultiYear,
    selectedKeys,
    setSelectedKeys,
    fromMonth,
    setFromMonth,
    fromYear,
    setFromYear,
    toMonth,
    setToMonth,
    toYear,
    setToYear,
    selectedPeriods,
    resetMonthFilter,
    setYearToDateRange,
    periodSummaryLabel,
    currentMonth,
    currentYear,
    currentYearNum
  };
};

/**
 * Clean UI control supporting Single Month (with Prev/Next steppers),
 * Multi-Month toggle chips, and Date Range selection.
 */
const MonthFilterBar = ({ filter, accent = 'blue', compact = false }) => {
  const {
    mode,
    setMode,
    singleMonth,
    setSingleMonth,
    singleYear,
    setSingleYear,
    multiYear,
    setMultiYear,
    selectedKeys,
    setSelectedKeys,
    fromMonth,
    setFromMonth,
    fromYear,
    setFromYear,
    toMonth,
    setToMonth,
    toYear,
    setToYear,
    periodSummaryLabel,
    currentMonth,
    currentYearNum
  } = filter;

  const [isMultiOpen, setIsMultiOpen] = useState(false);
  const multiPopoverRef = useRef(null);

  useEffect(() => {
    if (!compact || !isMultiOpen) return undefined;
    const handleClickOutside = (e) => {
      if (multiPopoverRef.current && !multiPopoverRef.current.contains(e.target)) {
        setIsMultiOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [compact, isMultiOpen]);

  const isEmerald = accent === 'emerald';
  const activeModeCls = isEmerald
    ? 'bg-emerald-600 text-white shadow-xs'
    : 'bg-blue-600 text-white shadow-xs';
  const activeChipCls = isEmerald
    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
    : 'bg-blue-600 text-white border-blue-600 shadow-xs';
  const accentTextCls = isEmerald ? 'text-emerald-600' : 'text-blue-600';
  const focusRingCls = isEmerald
    ? 'focus:ring-emerald-500/20 focus:border-emerald-500'
    : 'focus:ring-blue-500/20 focus:border-blue-500';

  const [yearOptions] = useState(() => {
    const start = 2023;
    const end = currentYearNum + 2;
    const arr = [];
    for (let y = start; y <= end; y++) arr.push(String(y));
    return arr;
  });

  const stepSingleMonth = (delta) => {
    const idx = getMonthIndex(singleMonth);
    const yNum = parseInt(singleYear, 10) || currentYearNum;
    const nextDate = new Date(yNum, idx + delta, 1);
    setSingleMonth(getCanonicalShortMonth(nextDate));
    setSingleYear(String(nextDate.getFullYear()));
  };

  const toggleMultiKey = (m, y) => {
    const key = `${m}_${y}`;
    setSelectedKeys((prev) => {
      if (prev.includes(key)) {
        // Keep at least 1 month selected so ledger isn't accidentally empty
        if (prev.length === 1) return prev;
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const selectAllMonthsForYear = () => {
    const yearKeys = MONTHS_SHORT.map((m) => `${m}_${multiYear}`);
    setSelectedKeys((prev) => Array.from(new Set([...prev, ...yearKeys])));
  };

  const clearOtherMonthsKeepCurrent = () => {
    setSelectedKeys([`${currentMonth}_${currentYearNum}`]);
    setMultiYear(currentYearNum);
  };

  const applyRangePreset = (monthsBack) => {
    const end = new Date(currentYearNum, getMonthIndex(currentMonth), 1);
    const start = new Date(end);
    start.setMonth(start.getMonth() - (monthsBack - 1));
    setFromMonth(getCanonicalShortMonth(start));
    setFromYear(String(start.getFullYear()));
    setToMonth(getCanonicalShortMonth(end));
    setToYear(String(end.getFullYear()));
  };

  const handleModeSwitch = (nextMode) => {
    if (nextMode === 'multi' && mode === 'single') {
      const yNum = parseInt(singleYear, 10) || currentYearNum;
      setMultiYear(yNum);
      setSelectedKeys((prev) =>
        prev.length ? prev : [`${singleMonth}_${yNum}`]
      );
    } else if (nextMode === 'range' && mode === 'single') {
      setFromMonth(singleMonth);
      setFromYear(singleYear);
      setToMonth(singleMonth);
      setToYear(singleYear);
    }
    setMode(nextMode);
    if (compact) {
      setIsMultiOpen(nextMode === 'multi');
    }
  };

  if (compact) {
    return (
      <div ref={multiPopoverRef} className="relative flex flex-wrap items-center gap-1.5">
        {/* Mode 1: Compact Single Month Stepper */}
        {mode === 'single' && (
          <div className="flex items-center gap-1.5">
            <div className="inline-flex items-center bg-slate-50 border border-slate-200 rounded-xl h-9 px-0.5 shrink-0">
              <button
                type="button"
                onClick={() => stepSingleMonth(-1)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white transition-colors cursor-pointer"
                title="Previous Month"
              >
                <ChevronLeft size={14} />
              </button>

              <Calendar size={12} className={`ml-0.5 mr-0.5 shrink-0 ${accentTextCls}`} />

              <select
                aria-label="Month"
                value={singleMonth}
                onChange={(e) => setSingleMonth(e.target.value)}
                className={`px-1 py-0.5 bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer ${focusRingCls}`}
              >
                {MONTHS_SHORT.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>

              <select
                aria-label="Year"
                value={singleYear}
                onChange={(e) => setSingleYear(e.target.value)}
                className={`px-1 py-0.5 bg-transparent text-xs font-mono font-bold text-slate-800 outline-none cursor-pointer border-l border-slate-200 ${focusRingCls}`}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => stepSingleMonth(1)}
                className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white transition-colors cursor-pointer"
                title="Next Month"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setSingleMonth(currentMonth);
                setSingleYear(String(currentYearNum));
              }}
              className="h-9 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer shrink-0"
              title="Jump to current month"
            >
              This Mo
            </button>
          </div>
        )}

        {/* Mode 2: Compact Multi-Month Trigger (opens clean popover) */}
        {mode === 'multi' && (
          <button
            type="button"
            onClick={() => setIsMultiOpen((o) => !o)}
            className="h-9 px-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            title="Select multiple months"
          >
            <Calendar size={13} className={accentTextCls} />
            <span className="max-w-[140px] truncate">{periodSummaryLabel}</span>
            <ChevronDown size={13} className={`text-slate-400 transition-transform ${isMultiOpen ? 'rotate-180' : ''}`} />
          </button>
        )}

        {/* Mode 3: Compact Range Selectors */}
        {mode === 'range' && (
          <div className="flex flex-wrap items-center gap-1">
            <select
              aria-label="From Month"
              value={fromMonth}
              onChange={(e) => setFromMonth(e.target.value)}
              className="h-9 px-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
            >
              {MONTHS_SHORT.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input
              aria-label="From Year"
              type="number"
              value={fromYear}
              onChange={(e) => setFromYear(e.target.value)}
              className="w-13 h-9 px-1 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-center text-slate-800"
            />
            <span className="text-slate-400 text-[11px] font-bold px-0.5">to</span>
            <select
              aria-label="To Month"
              value={toMonth}
              onChange={(e) => setToMonth(e.target.value)}
              className="h-9 px-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
            >
              {MONTHS_SHORT.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input
              aria-label="To Year"
              type="number"
              value={toYear}
              onChange={(e) => setToYear(e.target.value)}
              className="w-13 h-9 px-1 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-center text-slate-800"
            />
            <div className="hidden sm:inline-flex items-center gap-1 ml-0.5">
              <button
                type="button"
                onClick={() => applyRangePreset(3)}
                className="h-9 px-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                title="Last 3 months"
              >
                3M
              </button>
              <button
                type="button"
                onClick={() => applyRangePreset(6)}
                className="h-9 px-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                title="Last 6 months"
              >
                6M
              </button>
            </div>
          </div>
        )}

        {/* Mode Switcher Pills */}
        <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200/80 h-9 shrink-0">
          <button
            type="button"
            onClick={() => handleModeSwitch('single')}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
              mode === 'single' ? activeModeCls : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Single
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('multi')}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
              mode === 'multi' ? activeModeCls : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Multi</span>
            {mode === 'multi' && (
              <span className="px-1 rounded-full bg-white/25 text-[10px] font-mono">
                {selectedKeys.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('range')}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
              mode === 'range' ? activeModeCls : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Range
          </button>
        </div>

        {/* Multi-Month Popover */}
        {mode === 'multi' && isMultiOpen && (
          <div className="absolute top-full left-0 md:left-auto md:right-0 mt-2 z-40 w-[min(90vw,390px)] bg-white rounded-2xl border border-slate-200 shadow-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setMultiYear((y) => y - 1)}
                  className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-white cursor-pointer"
                  title="Previous Year"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="px-2 font-mono text-xs font-extrabold text-slate-800">{multiYear}</span>
                <button
                  type="button"
                  onClick={() => setMultiYear((y) => y + 1)}
                  className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-white cursor-pointer"
                  title="Next Year"
                >
                  <ChevronRight size={14} />
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={selectAllMonthsForYear}
                  className="px-2 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                >
                  All {multiYear}
                </button>
                <button
                  type="button"
                  onClick={clearOtherMonthsKeepCurrent}
                  className="px-2 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-500 cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {MONTHS_SHORT.map((m) => {
                const key = `${m}_${multiYear}`;
                const isSelected = selectedKeys.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleMultiKey(m, multiYear)}
                    className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      isSelected
                        ? activeChipCls
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {isSelected && <Check size={11} className="shrink-0" />}
                    <span>{m}</span>
                  </button>
                );
              })}
            </div>

            {selectedKeys.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-1 flex-1 min-w-0">
                  {selectedKeys
                    .slice()
                    .sort((a, b) => {
                      const [ma, ya] = a.split('_');
                      const [mb, yb] = b.split('_');
                      return new Date(ya, getMonthIndex(ma), 1) - new Date(yb, getMonthIndex(mb), 1);
                    })
                    .map((key) => {
                      const [m, y] = key.split('_');
                      return (
                        <span
                          key={key}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-[10px] font-mono font-bold text-slate-700"
                        >
                          <span>{m} {y}</span>
                          {selectedKeys.length > 1 && (
                            <button
                              type="button"
                              onClick={() => toggleMultiKey(m, y)}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              title={`Remove ${m} ${y}`}
                            >
                              <X size={10} />
                            </button>
                          )}
                        </span>
                      );
                    })}
                </div>
                <button
                  type="button"
                  onClick={() => setIsMultiOpen(false)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer shrink-0 ${activeModeCls}`}
                >
                  Done
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Header Row: Label + Mode Switcher Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
          <Calendar size={13} className={accentTextCls} />
          <span>Billing Period</span>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200/80">
          <button
            type="button"
            onClick={() => handleModeSwitch('single')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
              mode === 'single' ? activeModeCls : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Single Month
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('multi')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 ${
              mode === 'multi' ? activeModeCls : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Multi-Month</span>
            {mode === 'multi' && (
              <span className="px-1.5 py-0.2 rounded-full bg-white/25 text-[10px] font-mono">
                {selectedKeys.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('range')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
              mode === 'range' ? activeModeCls : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Range
          </button>
        </div>
      </div>

      {/* Mode 1: SINGLE MONTH (Quick & Simple) */}
      {mode === 'single' && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl p-1 flex-1 sm:flex-initial">
            <button
              type="button"
              onClick={() => stepSingleMonth(-1)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white transition-colors cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft size={15} />
            </button>

            <select
              value={singleMonth}
              onChange={(e) => setSingleMonth(e.target.value)}
              className={`px-2.5 py-1 bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer ${focusRingCls}`}
            >
              {MONTHS_SHORT.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>

            <select
              value={singleYear}
              onChange={(e) => setSingleYear(e.target.value)}
              className={`px-2 py-1 bg-transparent text-xs font-mono font-bold text-slate-800 outline-none cursor-pointer border-l border-slate-200 ${focusRingCls}`}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => stepSingleMonth(1)}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white transition-colors cursor-pointer"
              title="Next Month"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setSingleMonth(currentMonth);
              setSingleYear(String(currentYearNum));
            }}
            className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
          >
            This Month
          </button>
        </div>
      )}

      {/* Mode 2: MULTI-MONTH CHECKLIST */}
      {mode === 'multi' && (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setMultiYear((y) => y - 1)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                title="Previous Year"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="px-2 font-mono text-xs font-extrabold text-slate-800">{multiYear}</span>
              <button
                type="button"
                onClick={() => setMultiYear((y) => y + 1)}
                className="p-1 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                title="Next Year"
              >
                <ChevronRight size={14} />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={selectAllMonthsForYear}
                className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
              >
                Select All {multiYear}
              </button>
              <button
                type="button"
                onClick={clearOtherMonthsKeepCurrent}
                className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-500 cursor-pointer"
              >
                Reset to {currentMonth}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-1.5">
            {MONTHS_SHORT.map((m) => {
              const key = `${m}_${multiYear}`;
              const isSelected = selectedKeys.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleMultiKey(m, multiYear)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    isSelected
                      ? activeChipCls
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {isSelected && <Check size={11} className="shrink-0" />}
                  <span>{m}</span>
                </button>
              );
            })}
          </div>

          {/* Selected Month Pills Summary (especially helpful across multiple years) */}
          {selectedKeys.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/70">
              <span className="text-[10px] font-bold text-slate-400 uppercase mr-1">Selected:</span>
              {selectedKeys
                .slice()
                .sort((a, b) => {
                  const [ma, ya] = a.split('_');
                  const [mb, yb] = b.split('_');
                  return new Date(ya, getMonthIndex(ma), 1) - new Date(yb, getMonthIndex(mb), 1);
                })
                .map((key) => {
                  const [m, y] = key.split('_');
                  return (
                    <span
                      key={key}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-mono font-bold text-slate-700"
                    >
                      <span>{m} {y}</span>
                      {selectedKeys.length > 1 && (
                        <button
                          type="button"
                          onClick={() => toggleMultiKey(m, y)}
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          title={`Remove ${m} ${y}`}
                        >
                          <X size={11} />
                        </button>
                      )}
                    </span>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* Mode 3: DATE RANGE */}
      {mode === 'range' && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <select
              value={fromMonth}
              onChange={(e) => setFromMonth(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
            >
              {MONTHS_SHORT.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input
              type="number"
              value={fromYear}
              onChange={(e) => setFromYear(e.target.value)}
              className="w-16 px-2 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-center text-slate-800"
            />
            <span className="text-slate-400 text-xs font-bold px-0.5">to</span>
            <select
              value={toMonth}
              onChange={(e) => setToMonth(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
            >
              {MONTHS_SHORT.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input
              type="number"
              value={toYear}
              onChange={(e) => setToYear(e.target.value)}
              className="w-16 px-2 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono font-bold text-center text-slate-800"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyRangePreset(3)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
            >
              Last 3M
            </button>
            <button
              type="button"
              onClick={() => applyRangePreset(6)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
            >
              Last 6M
            </button>
            <button
              type="button"
              onClick={() => {
                setFromMonth('Jan');
                setFromYear(String(currentYearNum));
                setToMonth(currentMonth);
                setToYear(String(currentYearNum));
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
            >
              This Year
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default MonthFilterBar;
