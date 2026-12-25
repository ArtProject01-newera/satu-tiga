import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  FlipHorizontal,
  Mic,
  RotateCw,
  ScanLine,
  Square,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { WALLPAPERS } from '../../data/desktopApps';
import type { GalleryPhoto } from '../../utils/appStorage';

export function GalleryApp({
  photos,
  onAddPhoto,
  onDeletePhoto,
}: {
  photos: GalleryPhoto[];
  onAddPhoto: (photo: GalleryPhoto) => void;
  onDeletePhoto: (photo: GalleryPhoto) => void;
}) {
  const allItems: GalleryPhoto[] = [
    ...photos,
    ...WALLPAPERS.map((w) => ({
      id: `wp-${w.id}`,
      title: w.name,
      src: w.src,
      source: 'wallpaper' as const,
      createdAt: '',
    })),
  ];
  const [selected, setSelected] = useState<GalleryPhoto | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      onAddPhoto({
        id: `photo-${Date.now()}`,
        title: file.name,
        src: reader.result,
        source: 'upload',
        createdAt: new Date().toISOString(),
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100">
      <div className="p-3 border-b border-slate-200 dark:border-blue-400/20 flex items-center justify-between gap-2">
        <div className="text-xs font-semibold">Gallery ({allItems.length})</div>
        <label className="nexora-accent-btn h-8 px-3 rounded-lg text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          Tambah Foto
          <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
        </label>
      </div>

      {selected ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="px-4 py-2 border-b border-slate-200 dark:border-blue-400/15 flex items-center justify-between gap-2 text-xs">
            <button type="button" onClick={() => { setSelected(null); setZoom(1); setRotation(0); }} className="font-medium text-sky-500">
              ← Kembali
            </button>
            <span className="truncate font-semibold">{selected.title}</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} className="w-8 h-8 rounded-lg hover:bg-blue-500/15 flex items-center justify-center"><ZoomOut className="w-4 h-4" /></button>
              <button type="button" onClick={() => setZoom((z) => Math.min(3, z + 0.25))} className="w-8 h-8 rounded-lg hover:bg-blue-500/15 flex items-center justify-center"><ZoomIn className="w-4 h-4" /></button>
              <button type="button" onClick={() => setRotation((r) => (r + 90) % 360)} className="w-8 h-8 rounded-lg hover:bg-blue-500/15 flex items-center justify-center"><RotateCw className="w-4 h-4" /></button>
              {selected.source !== 'wallpaper' && (
                <button type="button" onClick={() => { onDeletePhoto(selected); setSelected(null); }} className="w-8 h-8 rounded-lg hover:bg-rose-500/15 text-rose-500 flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>
              )}
            </div>
          </div>
          <div className="flex-1 overflow-auto flex items-center justify-center p-4 bg-slate-950/90">
            <img
              src={selected.src}
              alt={selected.title}
              referrerPolicy="no-referrer"
              style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
              className="max-h-full max-w-full object-contain rounded-lg transition-transform duration-150"
            />
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 nexora-scrollbar">
          {allItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelected(item)}
              className="group rounded-xl overflow-hidden border border-slate-200 dark:border-blue-400/20 hover:border-sky-400/60 bg-white dark:bg-[#0c163a] text-left"
            >
              <div className="aspect-video w-full overflow-hidden bg-slate-900">
                <img
                  src={item.src}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                />
              </div>
              <div className="p-2 text-[11px] font-medium truncate">{item.title}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function CameraApp({ onSavePhoto }: { onSavePhoto: (photo: GalleryPhoto) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mirrored, setMirrored] = useState(true);
  const [lastShot, setLastShot] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [stream]);

  const startCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Kamera tidak tersedia pada browser/perangkat ini.');
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true });
      setStream(s);
      if (videoRef.current) videoRef.current.srcObject = s;
    } catch {
      setError('Izin kamera ditolak atau tidak ada perangkat kamera.');
    }
  };

  const stopCamera = () => {
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
  };

  const capture = () => {
    const v = videoRef.current;
    if (!v || !stream) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth || 640;
    canvas.height = v.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (mirrored) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    setLastShot(dataUrl);
    onSavePhoto({
      id: `cam-${Date.now()}`,
      title: `Camera ${new Date().toLocaleTimeString('id-ID', { hour12: false })}`,
      src: dataUrl,
      source: 'camera',
      createdAt: new Date().toISOString(),
    });
  };

  return (
    <div className="h-full flex flex-col p-4 gap-3 bg-slate-950 text-white">
      <div className="flex-1 min-h-0 rounded-2xl overflow-hidden bg-slate-900 border border-blue-400/25 flex items-center justify-center relative">
        {stream ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{ transform: mirrored ? 'scaleX(-1)' : undefined }}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="text-center p-6 space-y-2">
            <Camera className="w-10 h-10 mx-auto text-sky-400 opacity-80" />
            <p className="text-xs text-slate-300">
              {error || 'Aktifkan kamera untuk mengambil foto dan menyimpannya ke Gallery.'}
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!stream ? (
            <button type="button" onClick={startCamera} className="nexora-accent-btn h-9 px-4 rounded-xl text-xs font-medium inline-flex items-center gap-1.5">
              <Camera className="w-4 h-4" /> Aktifkan Kamera
            </button>
          ) : (
            <>
              <button type="button" onClick={capture} className="nexora-accent-btn h-9 px-5 rounded-xl text-xs font-semibold">
                Ambil Foto
              </button>
              <button type="button" onClick={() => setMirrored((m) => !m)} className="h-9 px-3 rounded-xl bg-white/10 text-xs inline-flex items-center gap-1.5">
                <FlipHorizontal className="w-4 h-4" /> Mirror
              </button>
              <button type="button" onClick={stopCamera} className="h-9 px-3 rounded-xl bg-rose-600/80 text-xs font-medium">
                Hentikan
              </button>
            </>
          )}
        </div>
        {lastShot && (
          <div className="flex items-center gap-2">
            <img src={lastShot} alt="Hasil foto" className="w-10 h-10 rounded-lg object-cover border border-sky-400/50" />
            <span className="text-[11px] text-emerald-400">Disimpan ke Gallery</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function RecorderApp() {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [clips, setClips] = useState<Array<{ id: string; url: string; name: string }>>([]);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  const start = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Perekam audio MediaRecorder tidak didukung pada browser ini.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setClips((prev) => [
          {
            id: `rec-${Date.now()}`,
            url,
            name: `Rekaman ${new Date().toLocaleTimeString('id-ID', { hour12: false })}.webm`,
          },
          ...prev,
        ]);
        stream.getTracks().forEach((t) => t.stop());
      };
      rec.start();
      recorderRef.current = rec;
      setElapsed(0);
      setRecording(true);
    } catch {
      setError('Izin mikrofon ditolak atau tidak tersedia.');
    }
  };

  const stop = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  return (
    <div className="h-full flex flex-col p-5 gap-4 bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100">
      <div className="p-6 rounded-2xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/25 text-center space-y-3">
        <div className="text-4xl font-bold font-mono tabular-nums">
          {String(Math.floor(elapsed / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}
        </div>
        <button
          type="button"
          onClick={recording ? stop : start}
          className={`h-11 px-6 rounded-full text-white text-sm font-semibold inline-flex items-center gap-2 ${
            recording ? 'bg-rose-600 hover:bg-rose-700' : 'nexora-accent-btn'
          }`}
        >
          {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          {recording ? 'Berhenti' : 'Mulai Rekam'}
        </button>
        {error && <p className="text-xs text-rose-500">{error}</p>}
      </div>

      <div className="flex-1 overflow-y-auto space-y-2 nexora-scrollbar">
        {clips.length === 0 ? (
          <p className="text-xs text-center text-slate-500 py-6">
            Belum ada rekaman suara pada sesi ini.
          </p>
        ) : (
          clips.map((c) => (
            <div key={c.id} className="p-3 rounded-xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/20 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium truncate">{c.name}</span>
                <a href={c.url} download={c.name} className="text-sky-500 inline-flex items-center gap-1">
                  <Download className="w-3.5 h-3.5" /> Unduh
                </a>
              </div>
              <audio src={c.url} controls className="w-full h-8" />
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function ScannerApp({ onSavePhoto }: { onSavePhoto: (photo: GalleryPhoto) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [highContrast, setHighContrast] = useState(true);
  const [contrastLevel, setContrastLevel] = useState(145);
  const [qrResult, setQrResult] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!sourceUrl || !canvasRef.current) return;
    const img = new Image();
    img.onload = () => {
      const c = canvasRef.current;
      if (!c) return;
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.filter = highContrast
        ? `grayscale(100%) contrast(${contrastLevel}%) brightness(108%)`
        : 'none';
      ctx.drawImage(img, 0, 0);
      ctx.filter = 'none';

      // Optional native BarcodeDetector QR scan if supported
      const BD = (window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (src: HTMLImageElement) => Promise<Array<{ rawValue: string }>>;
        };
      }).BarcodeDetector;
      if (BD) {
        const detector = new BD({ formats: ['qr_code'] });
        detector
          .detect(img)
          .then((codes) => setQrResult(codes[0]?.rawValue ?? 'Tidak ada kode QR terdeteksi.'))
          .catch(() => setQrResult(null));
      } else {
        setQrResult('BarcodeDetector QR belum didukung di browser ini; mode pindai dokumen tetap aktif.');
      }
    };
    img.src = sourceUrl;
  }, [sourceUrl, highContrast, contrastLevel]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    setSavedMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setSourceUrl(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const saveScan = () => {
    const c = canvasRef.current;
    if (!c) return;
    const url = c.toDataURL('image/png');
    onSavePhoto({
      id: `scan-${Date.now()}`,
      title: `Scan ${new Date().toLocaleTimeString('id-ID', { hour12: false })}`,
      src: url,
      source: 'scanner',
      createdAt: new Date().toISOString(),
    });
    setSavedMsg('Hasil pindaian disimpan ke Gallery.');
  };

  return (
    <div className="h-full flex flex-col p-4 gap-3 bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="nexora-accent-btn h-8 px-3.5 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
          <Upload className="w-3.5 h-3.5" />
          Pilih Foto Dokumen / QR
          <input type="file" accept="image/*" onChange={handleFile} className="hidden" />
        </label>
        {sourceUrl && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={highContrast} onChange={(e) => setHighContrast(e.target.checked)} className="accent-blue-500" />
              Mode Dokumen
            </label>
            <input
              type="range"
              min={100}
              max={240}
              value={contrastLevel}
              onChange={(e) => setContrastLevel(Number(e.target.value))}
              aria-label="Kontras"
              className="w-24 accent-blue-500"
            />
            <button type="button" onClick={saveScan} className="h-8 px-3 rounded-lg bg-emerald-600 text-white font-medium">
              Simpan ke Gallery
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 rounded-2xl border border-slate-300 dark:border-blue-400/25 bg-white dark:bg-[#0c163a] flex items-center justify-center overflow-auto p-3">
        {sourceUrl ? (
          <canvas ref={canvasRef} className="max-w-full max-h-full rounded-lg shadow" />
        ) : (
          <div className="text-center text-xs text-slate-500 space-y-2">
            <ScanLine className="w-10 h-10 mx-auto text-sky-400 opacity-75" />
            <p>Unggah gambar dokumen atau kode QR untuk memindai dan meningkatkan kontras.</p>
          </div>
        )}
      </div>

      {qrResult && <p className="text-[11px] font-mono text-sky-600 dark:text-sky-300 break-all">QR: {qrResult}</p>}
      {savedMsg && <p className="text-[11px] text-emerald-500">{savedMsg}</p>}
    </div>
  );
}
