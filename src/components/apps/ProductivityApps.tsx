import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  formatShortDate,
  type CalendarEventItem,
  type NoteItem,
} from '../../utils/appStorage';
import { buildMonthGrid } from '../../utils/calendar';

export function NotesApp({
  notes,
  onSaveNotes,
  onDeleteNote,
}: {
  notes: NoteItem[];
  onSaveNotes: (next: NoteItem[]) => void;
  onDeleteNote: (note: NoteItem) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(notes[0]?.id ?? null);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...notes]
      .sort((a, b) => (a.pinned === b.pinned ? b.updatedAt.localeCompare(a.updatedAt) : a.pinned ? -1 : 1))
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q)
      );
  }, [notes, search]);

  const active = notes.find((n) => n.id === selectedId) ?? filtered[0] ?? null;

  const createNote = () => {
    const nextNote: NoteItem = {
      id: `note-${Date.now()}`,
      title: 'Catatan Baru',
      body: '',
      pinned: false,
      updatedAt: new Date().toISOString(),
    };
    onSaveNotes([nextNote, ...notes]);
    setSelectedId(nextNote.id);
  };

  const updateActive = (patch: Partial<NoteItem>) => {
    if (!active) return;
    onSaveNotes(
      notes.map((n) =>
        n.id === active.id ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n
      )
    );
  };

  const exportTxt = () => {
    if (!active) return;
    const blob = new Blob([`${active.title}\n\n${active.body}`], {
      type: 'text/plain;charset=utf-8',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${active.title.replace(/[^a-z0-9-_]/gi, '_') || 'note'}.txt`;
    a.click();
  };

  return (
    <div className="h-full flex flex-col sm:flex-row bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100">
      <aside className="sm:w-64 shrink-0 border-b sm:border-b-0 sm:border-r border-slate-200 dark:border-blue-400/20 flex flex-col max-h-56 sm:max-h-none bg-white/75 dark:bg-[#060d24]">
        <div className="p-3 space-y-2 border-b border-slate-200 dark:border-blue-400/15">
          <button
            type="button"
            onClick={createNote}
            className="w-full h-8 nexora-accent-btn rounded-xl text-white text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Catatan Baru
          </button>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari catatan..."
              className="w-full h-8 pl-8 pr-2.5 rounded-lg text-xs bg-slate-100 dark:bg-[#0c163a] border border-slate-300 dark:border-blue-400/20"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1 nexora-scrollbar">
          {filtered.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setSelectedId(n.id)}
              className={`w-full p-2.5 rounded-xl text-left transition-colors ${
                active?.id === n.id
                  ? 'bg-blue-500/20 border border-sky-400/40'
                  : 'hover:bg-blue-500/10 border border-transparent'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold truncate">{n.title || 'Tanpa judul'}</span>
                {n.pinned && <Pin className="w-3 h-3 text-amber-400 shrink-0" />}
              </div>
              <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {formatShortDate(n.updatedAt)} · {n.body || 'Kosong'}
              </div>
            </button>
          ))}
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        {active ? (
          <>
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-blue-400/20 flex items-center justify-between gap-2">
              <input
                type="text"
                value={active.title}
                onChange={(e) => updateActive({ title: e.target.value })}
                aria-label="Judul catatan"
                className="flex-1 min-w-0 bg-transparent text-sm font-bold focus:outline-none"
              />
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => updateActive({ pinned: !active.pinned })}
                  aria-label="Pin note"
                  className={`h-8 w-8 rounded-lg flex items-center justify-center ${
                    active.pinned ? 'bg-amber-400/20 text-amber-400' : 'hover:bg-blue-500/10'
                  }`}
                >
                  <Pin className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={exportTxt}
                  aria-label="Export note"
                  className="h-8 w-8 rounded-lg hover:bg-blue-500/10 flex items-center justify-center"
                >
                  <Download className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteNote(active);
                    setSelectedId(null);
                  }}
                  aria-label="Delete note"
                  className="h-8 w-8 rounded-lg hover:bg-rose-500/15 text-rose-500 flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <textarea
              value={active.body}
              onChange={(e) => updateActive({ body: e.target.value })}
              placeholder="Tulis catatan Anda di sini..."
              className="flex-1 w-full p-4 bg-transparent resize-none text-sm leading-relaxed focus:outline-none nexora-scrollbar"
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-xs text-slate-500">
            Pilih atau buat catatan baru.
          </div>
        )}
      </div>
    </div>
  );
}

export function CalculatorApp() {
  const [display, setDisplay] = useState('0');
  const [stored, setStored] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [fresh, setFresh] = useState(true);
  const [memory, setMemory] = useState(0);
  const [history, setHistory] = useState<string[]>([]);

  const inputDigit = (d: string) => {
    if (fresh) {
      setDisplay(d === '.' ? '0.' : d);
      setFresh(false);
    } else if (!(d === '.' && display.includes('.'))) {
      setDisplay(display === '0' && d !== '.' ? d : display + d);
    }
  };

  const applyOp = (a: number, b: number, operator: string) => {
    switch (operator) {
      case '+':
        return a + b;
      case '-':
        return a - b;
      case '×':
        return a * b;
      case '÷':
        return b === 0 ? NaN : a / b;
      default:
        return b;
    }
  };

  const pressOperator = (nextOp: string) => {
    const val = Number(display);
    if (stored !== null && op && !fresh) {
      const res = applyOp(stored, val, op);
      setStored(res);
      setDisplay(Number.isFinite(res) ? String(res) : 'Error');
    } else {
      setStored(val);
    }
    setOp(nextOp);
    setFresh(true);
  };

  const pressEquals = () => {
    if (stored === null || !op) return;
    const val = Number(display);
    const res = applyOp(stored, val, op);
    const label = `${stored} ${op} ${val} = ${Number.isFinite(res) ? res : 'Error'}`;
    setHistory((h) => [label, ...h].slice(0, 6));
    setDisplay(Number.isFinite(res) ? String(res) : 'Error');
    setStored(null);
    setOp(null);
    setFresh(true);
  };

  const unary = (fn: 'sqrt' | 'sq' | 'pct' | 'inv' | 'neg') => {
    const val = Number(display);
    const res =
      fn === 'sqrt'
        ? Math.sqrt(val)
        : fn === 'sq'
          ? val * val
          : fn === 'pct'
            ? val / 100
            : fn === 'inv'
              ? val === 0
                ? NaN
                : 1 / val
              : -val;
    setDisplay(Number.isFinite(res) ? String(res) : 'Error');
    setFresh(true);
  };

  const btn =
    'h-11 rounded-xl bg-white dark:bg-[#0d1840] border border-slate-200 dark:border-blue-400/20 hover:bg-blue-500/15 text-sm font-medium transition-colors';

  return (
    <div className="h-full flex flex-col p-4 gap-3 bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100">
      <div className="rounded-2xl p-4 bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/25 text-right">
        <div className="h-4 text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {stored !== null && op ? `${stored} ${op}` : memory !== 0 ? `M = ${memory}` : ''}
        </div>
        <div className="text-3xl font-bold font-mono tabular-nums truncate">{display}</div>
      </div>

      <div className="grid grid-cols-4 gap-1.5 text-[11px]">
        <button type="button" onClick={() => setMemory(0)} className="h-8 rounded-lg bg-slate-200/70 dark:bg-white/5 hover:bg-blue-500/15">MC</button>
        <button type="button" onClick={() => { setDisplay(String(memory)); setFresh(true); }} className="h-8 rounded-lg bg-slate-200/70 dark:bg-white/5 hover:bg-blue-500/15">MR</button>
        <button type="button" onClick={() => setMemory((m) => m + Number(display))} className="h-8 rounded-lg bg-slate-200/70 dark:bg-white/5 hover:bg-blue-500/15">M+</button>
        <button type="button" onClick={() => setMemory((m) => m - Number(display))} className="h-8 rounded-lg bg-slate-200/70 dark:bg-white/5 hover:bg-blue-500/15">M-</button>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        <button type="button" onClick={() => unary('pct')} className={btn}>%</button>
        <button type="button" onClick={() => unary('sqrt')} className={btn}>√x</button>
        <button type="button" onClick={() => { setDisplay('0'); setStored(null); setOp(null); setFresh(true); }} className={btn}>C</button>
        <button type="button" onClick={() => setDisplay((d) => (d.length > 1 ? d.slice(0, -1) : '0'))} className={btn}>⌫</button>
        <button type="button" onClick={() => unary('inv')} className={btn}>1/x</button>
        <button type="button" onClick={() => unary('sq')} className={btn}>x²</button>
        <button type="button" onClick={() => unary('neg')} className={btn}>±</button>
        <button type="button" onClick={() => pressOperator('÷')} className={btn}>÷</button>
        {['7', '8', '9'].map((d) => <button key={d} type="button" onClick={() => inputDigit(d)} className={btn}>{d}</button>)}
        <button type="button" onClick={() => pressOperator('×')} className={btn}>×</button>
        {['4', '5', '6'].map((d) => <button key={d} type="button" onClick={() => inputDigit(d)} className={btn}>{d}</button>)}
        <button type="button" onClick={() => pressOperator('-')} className={btn}>-</button>
        {['1', '2', '3'].map((d) => <button key={d} type="button" onClick={() => inputDigit(d)} className={btn}>{d}</button>)}
        <button type="button" onClick={() => pressOperator('+')} className={btn}>+</button>
        <button type="button" onClick={() => inputDigit('0')} className={`${btn} col-span-2`}>0</button>
        <button type="button" onClick={() => inputDigit('.')} className={btn}>.</button>
        <button type="button" onClick={pressEquals} className="h-11 rounded-xl nexora-accent-btn text-white text-sm font-bold">=</button>
      </div>

      {history.length > 0 && (
        <div className="flex-1 overflow-y-auto text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 space-y-1 pt-1 border-t border-slate-200 dark:border-blue-400/15 nexora-scrollbar">
          {history.map((h, i) => (
            <div key={i} className="text-right">{h}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ClockApp() {
  const [tab, setTab] = useState<'clock' | 'stopwatch' | 'timer'>('clock');
  const [now, setNow] = useState(() => new Date());
  const [swMs, setSwMs] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);
  const [timerSec, setTimerSec] = useState(60);
  const [timerLeft, setTimerLeft] = useState(60);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!swRunning) return;
    const id = setInterval(() => setSwMs((v) => v + 50), 50);
    return () => clearInterval(id);
  }, [swRunning]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerLeft((v) => {
        if (v <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return v - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const fmtSw = (ms: number) => {
    const mins = Math.floor(ms / 60000);
    const secs = Math.floor((ms % 60000) / 1000);
    const cs = Math.floor((ms % 1000) / 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  };

  const zones = [
    { label: 'Jakarta (WIB)', tz: 'Asia/Jakarta' },
    { label: 'Tokyo', tz: 'Asia/Tokyo' },
    { label: 'London', tz: 'Europe/London' },
    { label: 'New York', tz: 'America/New_York' },
  ];

  return (
    <div className="h-full flex flex-col p-5 gap-4 bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100">
      <div className="inline-flex self-start gap-1 p-1 rounded-xl bg-slate-200/75 dark:bg-[#0c163a] border border-slate-300/60 dark:border-blue-400/20">
        {(['clock', 'stopwatch', 'timer'] as const).map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`h-8 px-4 rounded-lg text-xs font-medium capitalize ${
              tab === id ? 'nexora-accent-btn text-white' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {id}
          </button>
        ))}
      </div>

      {tab === 'clock' && (
        <div className="space-y-4">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/25 text-center">
            <div className="text-4xl sm:text-5xl font-bold font-mono tabular-nums">
              {now.toLocaleTimeString('id-ID', { hour12: false })}
            </div>
            <div className="text-xs text-sky-600 dark:text-sky-300 mt-1">
              {now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {zones.map((z) => (
              <div key={z.tz} className="p-3.5 rounded-xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/20">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{z.label}</div>
                <div className="text-lg font-semibold font-mono tabular-nums">
                  {now.toLocaleTimeString('id-ID', { timeZone: z.tz, hour: '2-digit', minute: '2-digit', hour12: false })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'stopwatch' && (
        <div className="space-y-4 flex-1 flex flex-col">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/25 text-center text-4xl font-bold font-mono tabular-nums">
            {fmtSw(swMs)}
          </div>
          <div className="flex items-center justify-center gap-2">
            <button type="button" onClick={() => setSwRunning((r) => !r)} className="nexora-accent-btn h-9 px-5 rounded-xl text-white text-xs font-medium">
              {swRunning ? 'Pause' : 'Start'}
            </button>
            <button type="button" disabled={!swRunning} onClick={() => setLaps((l) => [swMs, ...l])} className="h-9 px-4 rounded-xl border border-slate-300 dark:border-blue-400/30 text-xs font-medium disabled:opacity-40">
              Lap
            </button>
            <button type="button" onClick={() => { setSwRunning(false); setSwMs(0); setLaps([]); }} className="h-9 px-4 rounded-xl border border-slate-300 dark:border-blue-400/30 text-xs font-medium">
              Reset
            </button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-1 text-xs font-mono tabular-nums nexora-scrollbar">
            {laps.map((l, i) => (
              <div key={i} className="px-3 py-1.5 rounded-lg bg-white/70 dark:bg-[#0c163a] flex justify-between">
                <span>Lap {laps.length - i}</span>
                <span>{fmtSw(l)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'timer' && (
        <div className="space-y-4 text-center">
          <div className="p-6 rounded-2xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/25 text-4xl font-bold font-mono tabular-nums">
            {String(Math.floor(timerLeft / 60)).padStart(2, '0')}:{String(timerLeft % 60).padStart(2, '0')}
          </div>
          <div className="flex items-center justify-center gap-2">
            {[30, 60, 180, 300].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => { setTimerRunning(false); setTimerSec(s); setTimerLeft(s); }}
                className="h-8 px-3 rounded-lg bg-white dark:bg-[#0c163a] border border-slate-300 dark:border-blue-400/25 text-xs font-mono"
              >
                {s >= 60 ? `${s / 60}m` : `${s}s`}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-center gap-2">
            <button type="button" onClick={() => setTimerRunning((r) => !r)} className="nexora-accent-btn h-9 px-5 rounded-xl text-white text-xs font-medium">
              {timerRunning ? 'Pause' : 'Start'}
            </button>
            <button type="button" onClick={() => { setTimerRunning(false); setTimerLeft(timerSec); }} className="h-9 px-4 rounded-xl border border-slate-300 dark:border-blue-400/30 text-xs font-medium">
              Reset
            </button>
          </div>
          {timerLeft === 0 && (
            <p className="text-xs text-emerald-500 font-semibold">Timer selesai.</p>
          )}
        </div>
      )}
    </div>
  );
}

export function CalendarApp({
  events,
  onSaveEvents,
}: {
  events: CalendarEventItem[];
  onSaveEvents: (next: CalendarEventItem[]) => void;
}) {
  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const toKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const [selectedKey, setSelectedKey] = useState(() => toKey(today));
  const [title, setTitle] = useState('');
  const [time, setTime] = useState('09:00');

  const grid = useMemo(
    () => buildMonthGrid(cursor.getFullYear(), cursor.getMonth(), today),
    [cursor, today]
  );

  const dayEvents = events.filter((e) => e.dateKey === selectedKey);

  const addEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSaveEvents([
      ...events,
      { id: `evt-${Date.now()}`, dateKey: selectedKey, title: title.trim(), time },
    ]);
    setTitle('');
  };

  return (
    <div className="h-full flex flex-col sm:flex-row bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100">
      <div className="flex-1 p-4 flex flex-col min-w-0">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold">
            {cursor.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}
          </h2>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="w-8 h-8 rounded-lg hover:bg-blue-500/15 flex items-center justify-center">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button type="button" onClick={() => { setCursor(new Date(today.getFullYear(), today.getMonth(), 1)); setSelectedKey(toKey(today)); }} className="h-8 px-2.5 rounded-lg text-xs font-medium hover:bg-blue-500/15">
              Hari Ini
            </button>
            <button type="button" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="w-8 h-8 rounded-lg hover:bg-blue-500/15 flex items-center justify-center">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-500 mb-1">
          {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => <div key={d}>{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1 flex-1">
          {grid.map((cell) => {
            const key = toKey(cell.date);
            const selected = key === selectedKey;
            const has = events.some((ev) => ev.dateKey === key);
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedKey(key)}
                className={`rounded-xl flex flex-col items-center justify-center gap-0.5 text-xs tabular-nums ${
                  selected
                    ? 'nexora-accent-btn text-white font-semibold'
                    : cell.isToday
                      ? 'bg-blue-500/20 text-sky-500 dark:text-sky-300 font-semibold'
                      : cell.isCurrentMonth
                        ? 'hover:bg-blue-500/10'
                        : 'opacity-40'
                }`}
              >
                <span>{cell.day}</span>
                {has && <span className={`w-1.5 h-1.5 rounded-full ${selected ? 'bg-white' : 'bg-sky-400'}`} />}
              </button>
            );
          })}
        </div>
      </div>

      <aside className="sm:w-64 border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-blue-400/20 p-4 flex flex-col gap-3 bg-white/70 dark:bg-[#060d24]">
        <div className="text-xs font-semibold">Jadwal · {selectedKey}</div>
        <form onSubmit={addEvent} className="space-y-2 text-xs">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Tambah jadwal..."
            className="w-full h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-[#0c163a] border border-slate-300 dark:border-blue-400/25"
          />
          <div className="flex gap-2">
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="flex-1 h-8 px-2 rounded-lg bg-slate-100 dark:bg-[#0c163a] border border-slate-300 dark:border-blue-400/25 font-mono"
            />
            <button type="submit" className="nexora-accent-btn h-8 px-3 rounded-lg text-white font-medium">
              Tambah
            </button>
          </div>
        </form>
        <div className="flex-1 overflow-y-auto space-y-1.5 nexora-scrollbar">
          {dayEvents.map((ev) => (
            <div key={ev.id} className="p-2.5 rounded-xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/20 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <div className="font-medium truncate">{ev.title}</div>
                <div className="text-[10.5px] font-mono text-slate-500">{ev.time}</div>
              </div>
              <button type="button" onClick={() => onSaveEvents(events.filter((x) => x.id !== ev.id))} className="text-rose-500 p-1">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
