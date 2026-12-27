import type { FileTreeNode, SourceFileEntry } from '../types';
import { appAndUiFiles } from './appAndUiFiles';
import { buildAndCiFiles } from './buildAndCiFiles';
import { dataAndSystemFiles } from './dataAndSystemFiles';
import { nativeAndRuntimeFiles } from './nativeAndRuntimeFiles';
import { stage1ExtrasFiles } from './stage1Extras';
import { stage2DesktopUiFiles } from './stage2DesktopUi';
import { stage3WindowManagerFiles } from './stage3WindowManager';
import { stage4FilesAndApkFiles } from './stage4FilesAndApk';
import { stage5GpuAndSysInfoFiles } from './stage5GpuAndSysInfo';
import { stage6RuntimeManagerFiles } from './stage6RuntimeManager';
import { stage7QualityAndReleaseFiles } from './stage7QualityAndRelease';
import { stage8PremiumUiFiles } from './stage8PremiumUi';
import { stage9SettingsRedesignFiles } from './stage9SettingsRedesign';
import { stage10BuiltInAppsFiles } from './stage10BuiltInApps';
import { stage11OneClickInstallerFiles } from './stage11OneClickInstaller';
import { stage12IconSystemEngineFiles } from './stage12IconSystemEngine';
import { stage13GlobalAppLauncherFiles } from './stage13GlobalAppLauncher';
import { stage14BuiltInWindowsEngineFiles } from './stage14BuiltInWindowsEngine';
import { stage15FloatingWindowSystemFiles } from './stage15FloatingWindowSystem';
import { stage16RealBrowserFiles } from './stage16RealBrowser';
import { stage17UniversalFloatingWindowsFiles } from './stage17UniversalFloatingWindows';
import { stage18DualArchitectureEngineFiles } from './stage18DualArchitectureEngine';
import { stage19GamepadMappingSystemFiles } from './stage19GamepadMappingSystem';
import { stage20OtaAutoUpdateFiles } from './stage20OtaAutoUpdate';
import { stage21XGameEngineFiles } from './stage21XGameEngine';
import { stage22KeymapperEngineFiles } from './stage22KeymapperEngine';
import { stage23PlaystationHubFiles } from './stage23PlaystationHub';
import { stage24FullStorageAccessFiles } from './stage24FullStorageAccess';

export const ALL_ANDROID_SOURCE_FILES: SourceFileEntry[] = Array.from(
  [
    ...buildAndCiFiles,
    ...appAndUiFiles,
    ...dataAndSystemFiles,
    ...nativeAndRuntimeFiles,
    ...stage1ExtrasFiles,
    ...stage2DesktopUiFiles,
    ...stage3WindowManagerFiles,
    ...stage4FilesAndApkFiles,
    ...stage5GpuAndSysInfoFiles,
    ...stage6RuntimeManagerFiles,
    ...stage7QualityAndReleaseFiles,
    ...stage8PremiumUiFiles,
    ...stage9SettingsRedesignFiles,
    ...stage10BuiltInAppsFiles,
    ...stage11OneClickInstallerFiles,
    ...stage12IconSystemEngineFiles,
    ...stage13GlobalAppLauncherFiles,
    ...stage14BuiltInWindowsEngineFiles,
    ...stage15FloatingWindowSystemFiles,
    ...stage16RealBrowserFiles,
    ...stage17UniversalFloatingWindowsFiles,
    ...stage18DualArchitectureEngineFiles,
    ...stage19GamepadMappingSystemFiles,
    ...stage20OtaAutoUpdateFiles,
    ...stage21XGameEngineFiles,
    ...stage22KeymapperEngineFiles,
    ...stage23PlaystationHubFiles,
    ...stage24FullStorageAccessFiles,
  ]
    .reduce((map, entry) => map.set(entry.path, entry), new Map<string, SourceFileEntry>())
    .values()
).sort((a, b) => a.path.localeCompare(b.path));

export function buildSourceTree(files: SourceFileEntry[]): FileTreeNode[] {
  const root: FileTreeNode[] = [];

  for (const file of files) {
    const parts = file.path.split('/');
    let currentLevel = root;
    let runningPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      runningPath = runningPath ? `${runningPath}/${part}` : part;
      const isLast = i === parts.length - 1;

      let existing = currentLevel.find((node) => node.name === part);
      if (!existing) {
        existing = {
          name: part,
          path: runningPath,
          isDirectory: !isLast,
          ...(isLast ? { file } : { children: [] }),
        };
        currentLevel.push(existing);
      }
      if (!isLast) {
        if (!existing.children) existing.children = [];
        currentLevel = existing.children;
      }
    }
  }

  const sortNodes = (nodes: FileTreeNode[]): FileTreeNode[] => {
    nodes.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.children) sortNodes(node.children);
    }
    return nodes;
  };

  return sortNodes(root);
}

export function findSourceFileByPath(path: string): SourceFileEntry | undefined {
  return ALL_ANDROID_SOURCE_FILES.find((f) => f.path === path);
}

export function getSourceProjectStats() {
  const modules = new Set(
    ALL_ANDROID_SOURCE_FILES.filter((f) => f.module.startsWith(':')).map((f) => f.module)
  );
  const totalLines = ALL_ANDROID_SOURCE_FILES.reduce(
    (sum, f) => sum + f.content.split('\n').length,
    0
  );
  return {
    fileCount: ALL_ANDROID_SOURCE_FILES.length,
    moduleCount: modules.size,
    totalLines,
  };
}
