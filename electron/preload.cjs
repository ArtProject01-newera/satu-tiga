'use strict';

const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('NexoraDesktopHost', {
  isElectron: true,
  platform: process.platform,
  arch: process.arch,
  electronVersion: process.versions.electron,
});
