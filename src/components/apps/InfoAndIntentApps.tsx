import { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  CloudRain,
  CloudSun,
  Copy,
  Download,
  ExternalLink,
  HelpCircle,
  Loader2,
  MapPin,
  MessageSquare,
  Palette,
  Search,
  Send,
  Smartphone,
  Sun,
  Wind,
} from 'lucide-react';
import { ACCENT_PRESETS, APP_MAP, WALLPAPERS } from '../../data/desktopApps';
import type {
  AccentColorId,
  AppId,
  DesktopSettings,
  ThemeMode,
  WallpaperId,
} from '../../data/types';
import { formatShortDate, type FeedbackSubmission } from '../../utils/appStorage';
import { AppIcon } from '../AppIcon';

interface WeatherState {
  city: string;
  temp: number;
  humidity: number;
  wind: number;
  code: number;
  daily: Array<{ date: string; max: number; min: number; code: number }>;
}

function weatherLabel(code: number): string {
  if (code === 0) return 'Cerah';
  if (code <= 3) return 'Berawan Sebagian';
  if (code <= 48) return 'Berkabut';
  if (code <= 67) return 'Hujan';
  if (code <= 77) return 'Salju';
  if (code <= 82) return 'Hujan Ringan / Deras';
  return 'Badai Petir';
}

function WeatherGlyph({ code }: { code: number }) {
  if (code === 0) return <Sun className="w-8 h-8 text-amber-400" />;
  if (code <= 3) return <CloudSun className="w-8 h-8 text-sky-400" />;
  if (code >= 51) return <CloudRain className="w-8 h-8 text-blue-400" />;
  return <Cloud className="w-8 h-8 text-slate-300" />;
}

export function WeatherApp() {
  const [cityQuery, setCityQuery] = useState('Jakarta');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherState | null>(null);

  const fetchByCoords = async (lat: number, lon: number, label: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5`
      );
      if (!res.ok) throw new Error('Gagal memuat cuaca.');
      const data = await res.json();
      setWeather({
        city: label,
        temp: Math.round(data.current.temperature_2m),
        humidity: Math.round(data.current.relative_humidity_2m),
        wind: Math.round(data.current.wind_speed_10m),
        code: data.current.weather_code,
        daily: data.daily.time.map((date: string, i: number) => ({
          date,
          max: Math.round(data.daily.temperature_2m_max[i]),
          min: Math.round(data.daily.temperature_2m_min[i]),
          code: data.daily.weather_code[i],
        })),
      });
    } catch {
      setError('Tidak dapat terhubung ke layanan cuaca Open-Meteo. Periksa koneksi internet Anda.');
    } finally {
      setLoading(false);
    }
  };

  const searchCity = async (query: string) => {
    const clean = query.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=1&language=id`
      );
      if (!res.ok) throw new Error('Gagal mencari kota.');
      const geo = await res.json();
      const first = geo.results?.[0];
      if (!first) {
        setError(`Kota "${clean}" tidak ditemukan.`);
        setLoading(false);
        return;
      }
      await fetchByCoords(first.latitude, first.longitude, `${first.name}${first.country ? `, ${first.country}` : ''}`);
    } catch {
      setError('Pencarian lokasi gagal. Pastikan koneksi internet aktif.');
      setLoading(false);
    }
  };

  const useGps = () => {
    if (!navigator.geolocation) {
      setError('Geolocation tidak didukung pada browser ini.');
      return;
    }
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void fetchByCoords(pos.coords.latitude, pos.coords.longitude, 'Lokasi Saat Ini');
      },
      () => {
        setError('Izin lokasi ditolak. Cari kota secara manual.');
        setLoading(false);
      }
    );
  };

  useEffect(() => {
    void searchCity('Jakarta');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="h-full overflow-y-auto p-5 space-y-4 bg-gradient-to-b from-slate-100 to-slate-200/70 dark:from-[#061130] dark:to-[#091845] text-slate-900 dark:text-slate-100 nexora-scrollbar">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void searchCity(cityQuery);
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={cityQuery}
            onChange={(e) => setCityQuery(e.target.value)}
            placeholder="Cari kota (mis. Bandung, Surabaya)..."
            className="w-full h-9 pl-9 pr-3 rounded-xl text-xs bg-white/90 dark:bg-[#0c1a47] border border-slate-300 dark:border-blue-400/30"
          />
        </div>
        <button type="submit" className="nexora-accent-btn h-9 px-4 rounded-xl text-white text-xs font-medium">
          Cari
        </button>
        <button type="button" onClick={useGps} className="h-9 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/15 text-xs font-medium inline-flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5" /> GPS
        </button>
      </form>

      {loading && (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-sky-200">
          <Loader2 className="w-4 h-4 animate-spin" /> Memuat data cuaca langsung dari Open-Meteo...
        </div>
      )}

      {error && !loading && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-400/35 text-xs text-amber-900 dark:text-amber-100">
          {error}
        </div>
      )}

      {weather && !loading && (
        <>
          <div className="p-5 rounded-2xl nexora-settings-hero text-white flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs text-sky-200 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" /> {weather.city}
              </div>
              <div className="text-5xl font-bold font-mono tabular-nums">{weather.temp}°C</div>
              <div className="text-sm text-blue-100">{weatherLabel(weather.code)}</div>
            </div>
            <div className="flex flex-col items-end gap-2">
              <WeatherGlyph code={weather.code} />
              <div className="text-xs text-blue-100/90 flex items-center gap-3 font-mono tabular-nums">
                <span>Kelembapan {weather.humidity}%</span>
                <span className="inline-flex items-center gap-1">
                  <Wind className="w-3.5 h-3.5" /> {weather.wind} km/j
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {weather.daily.map((d) => (
              <div
                key={d.date}
                className="p-3 rounded-xl bg-white/85 dark:bg-[#0c1a47]/80 border border-slate-200 dark:border-blue-400/20 text-center space-y-1"
              >
                <div className="text-[11px] text-slate-500 dark:text-slate-300">
                  {new Date(d.date).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' })}
                </div>
                <div className="text-sm font-bold font-mono tabular-nums">
                  {d.max}° / <span className="font-normal text-slate-500 dark:text-slate-400">{d.min}°</span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {weatherLabel(d.code)}
                </div>
              </div>
            ))}
          </div>
          <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
            Sumber data langsung: Open-Meteo API (tanpa API key).
          </p>
        </>
      )}
    </div>
  );
}

export function ThemesApp({
  settings,
  onUpdateSettings,
  onUpdateTheme,
  onUpdateWallpaper,
}: {
  settings: DesktopSettings;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onUpdateTheme: (theme: ThemeMode) => void;
  onUpdateWallpaper: (wp: WallpaperId) => void;
}) {
  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100 nexora-scrollbar">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl nexora-accent-btn text-white flex items-center justify-center">
          <Palette className="w-5 h-5" />
        </span>
        <div>
          <h2 className="text-base font-bold">Themes Studio</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pilih wallpaper HD, mode tema, warna aksen, dan efek kaca NEXORA.
          </p>
        </div>
      </div>

      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold">Wallpaper Desktop</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {WALLPAPERS.map((wp) => {
            const active = settings.wallpaper === wp.id;
            return (
              <button
                key={wp.id}
                type="button"
                onClick={() => onUpdateWallpaper(wp.id)}
                className={`text-left rounded-2xl overflow-hidden border transition-all ${
                  active ? 'border-sky-400 ring-2 ring-sky-400/35' : 'border-slate-300/60 dark:border-blue-400/20'
                }`}
              >
                <div className="aspect-video relative bg-slate-900">
                  <img src={wp.src} alt={wp.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  {active && (
                    <span className="absolute top-2 right-2 w-6 h-6 rounded-full nexora-accent-btn text-white flex items-center justify-center">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
                <div className="p-2.5 bg-white dark:bg-[#0c163a]">
                  <div className="text-xs font-semibold">{wp.name}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/20 space-y-3">
          <h3 className="text-xs font-semibold">Mode Warna</h3>
          <div className="flex gap-2">
            {(['dark', 'light'] as ThemeMode[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onUpdateTheme(t)}
                className={`flex-1 h-9 rounded-xl text-xs font-medium border ${
                  settings.theme === t
                    ? 'nexora-accent-btn text-white border-sky-300/40'
                    : 'border-slate-300 dark:border-blue-400/25'
                }`}
              >
                {t === 'dark' ? 'Dark Navy' : 'Light Mode'}
              </button>
            ))}
          </div>
          <label className="flex items-center justify-between text-xs pt-2 border-t border-slate-200 dark:border-blue-400/15 cursor-pointer">
            <span>Efek Transparansi Kaca</span>
            <input
              type="checkbox"
              checked={settings.transparencyEffects}
              onChange={() => onUpdateSettings({ transparencyEffects: !settings.transparencyEffects })}
              className="accent-blue-500 w-4 h-4"
            />
          </label>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/20 space-y-3">
          <h3 className="text-xs font-semibold">Warna Aksen</h3>
          <div className="grid grid-cols-2 gap-2">
            {ACCENT_PRESETS.map((p) => {
              const active = settings.accentColor === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onUpdateSettings({ accentColor: p.id as AccentColorId })}
                  className={`h-9 px-2.5 rounded-xl border flex items-center gap-2 text-xs ${
                    active ? 'border-sky-400 bg-blue-500/15 font-semibold' : 'border-slate-300 dark:border-blue-400/20'
                  }`}
                >
                  <span className={`w-4 h-4 rounded bg-gradient-to-br ${p.swatchClass}`} />
                  <span className="truncate">{p.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}

export function FeedbackApp({
  items,
  onSaveItems,
}: {
  items: FeedbackSubmission[];
  onSaveItems: (next: FeedbackSubmission[]) => void;
}) {
  const [category, setCategory] = useState<FeedbackSubmission['category']>('bug');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    const entry: FeedbackSubmission = {
      id: `fb-${Date.now()}`,
      category,
      subject: subject.trim(),
      message: message.trim(),
      createdAt: new Date().toISOString(),
    };
    onSaveItems([entry, ...items]);
    setSubject('');
    setMessage('');
    setStatus('Laporan tersimpan secara lokal. Anda dapat mengekspor JSON kapan saja.');
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'nexora-feedback.json';
    a.click();
  };

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100 nexora-scrollbar">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl nexora-accent-btn text-white flex items-center justify-center">
            <MessageSquare className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-base font-bold">Services &amp; Feedback</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Simpan laporan masalah &amp; saran fitur secara lokal (tidak mengirim data diam-diam ke server eksternal).
            </p>
          </div>
        </div>
        {items.length > 0 && (
          <button type="button" onClick={exportJson} className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 text-xs font-medium inline-flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Ekspor JSON
          </button>
        )}
      </div>

      <form onSubmit={submit} className="p-4 rounded-2xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/20 space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as FeedbackSubmission['category'])}
            className="h-9 px-2.5 rounded-xl bg-slate-100 dark:bg-[#070e28] border border-slate-300 dark:border-blue-400/25"
          >
            <option value="bug">Laporan Bug</option>
            <option value="feature">Usulan Fitur</option>
            <option value="performance">Performa RAM 3 GB</option>
            <option value="other">Lainnya</option>
          </select>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subjek laporan..."
            className="sm:col-span-2 h-9 px-3 rounded-xl bg-slate-100 dark:bg-[#070e28] border border-slate-300 dark:border-blue-400/25"
          />
        </div>
        <textarea
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Jelaskan masalah atau masukan Anda..."
          className="w-full p-3 rounded-xl bg-slate-100 dark:bg-[#070e28] border border-slate-300 dark:border-blue-400/25"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-emerald-500">{status}</span>
          <button type="submit" className="nexora-accent-btn h-8 px-4 rounded-xl text-white font-medium inline-flex items-center gap-1.5">
            <Send className="w-3.5 h-3.5" /> Simpan Laporan
          </button>
        </div>
      </form>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold flex items-center gap-1.5">
          <HelpCircle className="w-3.5 h-3.5 text-sky-400" /> Bantuan Singkat
        </h3>
        <div className="divide-y divide-slate-200 dark:divide-blue-400/15 rounded-2xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a] text-xs px-4">
          <div className="py-3">
            <div className="font-semibold">Mengapa Chrome/Gmail/YouTube membuka tautan web?</div>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">
              Di preview browser web, Android Intent tidak dapat dijalankan. Pada APK Android 10+, aplikasi terpasang dibuka langsung melalui PackageManager.
            </p>
          </div>
          <div className="py-3">
            <div className="font-semibold">Bagaimana cara menghemat RAM?</div>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">
              Buka Settings → Performance lalu pilih mode Hemat Daya untuk mematikan efek blur dan animasi berat.
            </p>
          </div>
        </div>
      </section>

      {items.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold">Riwayat Masukan ({items.length})</h3>
          <div className="space-y-2">
            {items.map((item) => (
              <div key={item.id} className="p-3 rounded-xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/20 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="font-semibold">{item.subject}</span>
                  <span className="text-[10.5px] font-mono text-slate-500">{formatShortDate(item.createdAt)}</span>
                </div>
                <p className="text-slate-600 dark:text-slate-300 mt-1">{item.message}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function AndroidIntentLauncherApp({ appId }: { appId: AppId }) {
  const meta = APP_MAP[appId];
  const [copied, setCopied] = useState(false);

  const isInternal = meta.sourceType !== 'android_intent';
  const pkg = meta.androidPackage ?? '';
  const url = meta.webUrl ?? 'https://play.google.com/store';
  const playUrl = pkg ? `https://play.google.com/store/apps/details?id=${pkg}` : 'https://play.google.com/store';

  const copyPkg = async () => {
    try {
      await navigator.clipboard.writeText(pkg);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (isInternal) {
    return (
      <div className="p-6 flex flex-col items-center justify-center text-slate-900 dark:text-slate-100">
        <div className="max-w-md w-full p-5 rounded-2xl text-center space-y-3">
          <div className="flex justify-center">
            <AppIcon appId={appId} size="xl" />
          </div>
          <div>
            <h2 className="text-lg font-bold">{meta.name}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Aplikasi Internal NEXORA · Kategori {meta.category}
            </p>
          </div>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {meta.description}
          </p>
          <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-400/20 text-[11px] font-mono text-slate-600 dark:text-sky-200 break-all">
            {meta.modulePath}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 flex flex-col items-center justify-center text-slate-900 dark:text-slate-100">
      <div className="max-w-md w-full p-5 rounded-2xl text-center space-y-4">
        <div className="flex justify-center">
          <AppIcon appId={appId} size="xl" />
        </div>
        <div>
          <h2 className="text-lg font-bold">{meta.name}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Aplikasi Eksternal Android · Kategori {meta.category}
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-400/25 text-left text-[11.5px] leading-relaxed text-slate-700 dark:text-blue-100 space-y-1.5">
          <div className="font-semibold flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-sky-400 shrink-0" />
            Peluncuran Langsung Android Intent (API 29+)
          </div>
          <p>
            Klik ikon aplikasi langsung meluncurkan{' '}
            <span className="font-mono text-sky-600 dark:text-sky-300">{pkg}</span> melalui{' '}
            <span className="font-mono">ApplicationLaunchManager</span> &amp;{' '}
            <span className="font-mono">PackageManager</span> tanpa membuka layar info ini.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 justify-center">
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="nexora-accent-btn h-9 px-4 rounded-xl text-white text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Buka Versi Web Resmi
          </a>
          <a
            href={playUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-4 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/15 text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            Pasang di Play Store
          </a>
        </div>

        {pkg && (
          <button
            type="button"
            onClick={copyPkg}
            className="text-[11px] font-mono text-slate-500 dark:text-slate-400 hover:text-sky-400 inline-flex items-center gap-1"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Package name disalin' : pkg}
          </button>
        )}
      </div>
    </div>
  );
}
