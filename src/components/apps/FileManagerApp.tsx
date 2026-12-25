import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  Folder,
  FolderOpen,
  Package,
  Search,
} from 'lucide-react';
import {
  ALL_ANDROID_SOURCE_FILES,
  buildSourceTree,
  findSourceFileByPath,
  getSourceProjectStats,
} from '../../data/androidProject';
import type { FileTreeNode } from '../../data/types';
import { downloadSingleSourceFile } from '../../utils/projectZip';
import { SafExplorerTab } from './SafExplorerTab';

interface FileManagerAppProps {
  initialPath?: string;
  onExportZip: () => void;
  exportStatus?: string | null;
  onInspectApkFile?: (file: File) => void;
  onOpenExportCenter?: () => void;
}

export function FileManagerApp({
  initialPath,
  onExportZip,
  exportStatus,
  onInspectApkFile,
  onOpenExportCenter,
}: FileManagerAppProps) {
  const [activeTab, setActiveTab] = useState<'source' | 'saf'>('source');
  const [selectedPath, setSelectedPath] = useState<string>(
    initialPath && findSourceFileByPath(initialPath)
      ? initialPath
      : 'settings.gradle.kts'
  );
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(
    () =>
      new Set([
        '.github',
        '.github/workflows',
        'app',
        'app/src',
        'app/src/main',
        'core',
        'core/native',
        'core/native/src',
        'core/native/src/main',
        'core/native/src/main/cpp',
        'core/system',
        'core/windowmanager',
        'core/data',
        'runtime',
        'runtime/api',
        'runtime/wine-adapter',
        'runtime/box64-validator',
        'docs',
        'gradle',
      ])
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [wrapLines, setWrapLines] = useState(true);

  useEffect(() => {
    if (initialPath && findSourceFileByPath(initialPath)) {
      setSelectedPath(initialPath);
      setActiveTab('source');
    }
  }, [initialPath]);

  const stats = useMemo(() => getSourceProjectStats(), []);
  const tree = useMemo(() => buildSourceTree(ALL_ANDROID_SOURCE_FILES), []);
  const activeFile = useMemo(
    () => findSourceFileByPath(selectedPath) ?? ALL_ANDROID_SOURCE_FILES[0],
    [selectedPath]
  );

  const filteredFlatFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    return ALL_ANDROID_SOURCE_FILES.filter(
      (f) =>
        f.path.toLowerCase().includes(q) ||
        f.module.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const toggleDir = (dirPath: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  };

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  };

  const renderTree = (nodes: FileTreeNode[], depth = 0) =>
    nodes.map((node) => {
      if (node.isDirectory) {
        const isOpen = expandedDirs.has(node.path);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="w-full pr-2 py-1.5 flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 rounded text-left"
            >
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              )}
              {isOpen ? (
                <FolderOpen className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
              ) : (
                <Folder className="w-3.5 h-3.5 shrink-0 text-slate-500" />
              )}
              <span className="truncate font-medium">{node.name}</span>
            </button>
            {isOpen && node.children && <div>{renderTree(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const isSelected = node.path === activeFile.path;
      return (
        <button
          key={node.path}
          type="button"
          onClick={() => setSelectedPath(node.path)}
          style={{ paddingLeft: `${24 + depth * 12}px` }}
          className={`w-full pr-2 py-1.5 flex items-center gap-1.5 text-xs rounded text-left transition-colors ${
            isSelected
              ? 'bg-blue-600/12 text-blue-700 dark:text-blue-300 font-medium'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
          <span className="truncate font-mono text-[11px]">{node.name}</span>
        </button>
      );
    });

  const codeLines = activeFile.content.split('\n');

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-950">
      {/* Toolbar */}
      <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900/50">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab('source')}
            aria-pressed={activeTab === 'source'}
            className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'source'
                ? 'bg-blue-600/12 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500/35'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
            }`}
          >
            Repo Android ({stats.fileCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('saf')}
            aria-pressed={activeTab === 'saf'}
            className={`h-7 px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'saf'
                ? 'bg-blue-600/12 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500/35'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
            }`}
          >
            Explorer Lokal (SAF)
          </button>
          <span
            aria-hidden="true"
            className="hidden lg:inline text-slate-400 dark:text-slate-600 pl-2"
          >
            ·
          </span>
          <span className="hidden lg:inline text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap pl-1">
            {stats.moduleCount} modules · {stats.totalLines.toLocaleString('id-ID')} lines
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenExportCenter && (
            <button
              type="button"
              onClick={onOpenExportCenter}
              className="h-8 px-3 rounded-lg border border-blue-400/40 bg-blue-600/10 hover:bg-blue-600/20 text-blue-700 dark:text-blue-300 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Package className="w-3.5 h-3.5" />
              Export APK / EXE
            </button>
          )}
          <button
            type="button"
            onClick={onExportZip}
            className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Download className="w-3.5 h-3.5" />
            {exportStatus ?? 'Download Project (.zip)'}
          </button>
        </div>
      </div>

      {/* Main Content */}
      {activeTab === 'saf' ? (
        <SafExplorerTab onInspectApkFile={(file) => onInspectApkFile?.(file)} />
      ) : (
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        {/* Sidebar Tree */}
        <aside className="w-full md:w-64 lg:w-72 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 flex flex-col max-h-52 md:max-h-none">
          <div className="p-2.5 border-b border-slate-200/70 dark:border-slate-800/70">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter file atau modul..."
                aria-label="Filter Android source files"
                className="w-full h-8 pl-8 pr-2.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 nexora-scrollbar">
            {filteredFlatFiles ? (
              filteredFlatFiles.length === 0 ? (
                <p className="text-xs text-slate-500 p-3 text-center">
                  Tidak ada file cocok dengan filter.
                </p>
              ) : (
                filteredFlatFiles.map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedPath(file.path)}
                    className={`w-full px-2.5 py-2 rounded text-left transition-colors ${
                      file.path === activeFile.path
                        ? 'bg-blue-600/12 text-blue-700 dark:text-blue-300'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-[11px] font-mono truncate">{file.path}</div>
                    <div className="text-[10px] text-slate-500 truncate">{file.module}</div>
                  </button>
                ))
              )
            ) : (
              renderTree(tree)
            )}
          </div>
        </aside>

        {/* Source Viewer */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeFile.path}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {activeFile.module} · {activeFile.description}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setWrapLines((prev) => !prev)}
                aria-label="Toggle line wrap"
                aria-pressed={wrapLines}
                className={`h-7 px-2.5 rounded-md border text-xs font-medium whitespace-nowrap transition-colors ${
                  wrapLines
                    ? 'border-blue-500/50 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                Wrap
              </button>
              <button
                type="button"
                onClick={handleCopy}
                aria-label="Copy source code"
                className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Disalin' : 'Salin'}
              </button>
              <button
                type="button"
                onClick={() => downloadSingleSourceFile(activeFile)}
                aria-label="Download current file"
                className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                File
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto bg-slate-50 dark:bg-slate-950 nexora-scrollbar">
            <pre className="p-4 text-[12px] leading-5 font-mono selectable-code text-slate-800 dark:text-slate-200">
              <code>
                {codeLines.map((line, index) => (
                  <div key={index} className="flex">
                    <span className="w-10 pr-4 text-right select-none text-slate-400 dark:text-slate-600 tabular-nums shrink-0">
                      {index + 1}
                    </span>
                    <span className={wrapLines ? 'whitespace-pre-wrap break-words min-w-0 flex-1' : 'whitespace-pre'}>
                      {line || ' '}
                    </span>
                  </div>
                ))}
              </code>
            </pre>
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
