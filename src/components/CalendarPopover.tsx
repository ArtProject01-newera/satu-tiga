import { useMemo, useState } from 'react';
import { useVisibilityClock } from '../utils/useVisibilityClock';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  buildMonthGrid,
  formatIndonesianFullDate,
  INDONESIAN_MONTHS,
  INDONESIAN_WEEKDAYS_SHORT,
  isSameDay,
  shiftMonth,
} from '../utils/calendar';

interface CalendarPopoverProps {
  isOpen: boolean;
}

export function CalendarPopover({ isOpen }: CalendarPopoverProps) {
  const now = useVisibilityClock({ enabled: isOpen, tickSeconds: true });
  const [view, setView] = useState(() => ({
    year: now.getFullYear(),
    monthIndex: now.getMonth(),
  }));
  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date());

  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth();
  const todayDate = now.getDate();
  const cells = useMemo(
    () => buildMonthGrid(view.year, view.monthIndex, new Date(todayYear, todayMonth, todayDate)),
    [view.year, view.monthIndex, todayYear, todayMonth, todayDate]
  );

  if (!isOpen) return null;

  const timeStr = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const handleGoToday = () => {
    const today = new Date();
    setView({ year: today.getFullYear(), monthIndex: today.getMonth() });
    setSelectedDate(today);
  };

  return (
    <div
      role="dialog"
      aria-label="Jam dan Kalender NEXORA"
      className="fixed bottom-16 right-3 w-[min(calc(100vw-1.5rem),328px)] z-[9500] rounded-3xl nexora-glass overflow-hidden animate-nexora-slide-right"
    >
      {/* Live Clock Header */}
      <div className="px-4 pt-4 pb-3 border-b border-blue-400/20">
        <div className="text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 tabular-nums font-mono">
          {timeStr}
        </div>
        <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
          {formatIndonesianFullDate(now)}
        </div>
      </div>

      {/* Month Navigation */}
      <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
          {INDONESIAN_MONTHS[view.monthIndex]} {view.year}
        </h3>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setView((v) => shiftMonth(v.year, v.monthIndex, -1))}
            aria-label="Bulan sebelumnya"
            className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleGoToday}
            className="h-7 px-2 rounded-lg text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            Hari Ini
          </button>
          <button
            type="button"
            onClick={() => setView((v) => shiftMonth(v.year, v.monthIndex, 1))}
            aria-label="Bulan berikutnya"
            className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="grid grid-cols-7 px-3 pb-1">
        {INDONESIAN_WEEKDAYS_SHORT.map((day) => (
          <div
            key={day}
            className="h-7 flex items-center justify-center text-[11px] font-medium text-slate-500 dark:text-slate-400"
          >
            {day}
          </div>
        ))}
      </div>

      {/* 42-Cell Grid */}
      <div className="grid grid-cols-7 gap-0.5 px-3 pb-3">
        {cells.map((cell) => {
          const isSelected = isSameDay(cell.date, selectedDate);
          return (
            <button
              key={cell.date.toISOString()}
              type="button"
              onClick={() => {
                setSelectedDate(cell.date);
                if (!cell.isCurrentMonth) {
                  setView({
                    year: cell.date.getFullYear(),
                    monthIndex: cell.date.getMonth(),
                  });
                }
              }}
              aria-label={formatIndonesianFullDate(cell.date)}
              aria-pressed={isSelected}
              className={`h-8 w-full rounded-lg text-xs tabular-nums flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                cell.isToday
                  ? 'bg-blue-600 text-white font-semibold hover:bg-blue-700'
                  : isSelected
                    ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-slate-100 font-semibold'
                    : cell.isCurrentMonth
                      ? 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      : 'text-slate-400 dark:text-slate-600 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
              }`}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      {/* Selected Date Footer */}
      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/80 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
          Dipilih: {formatIndonesianFullDate(selectedDate)}
        </span>
      </div>
    </div>
  );
}
