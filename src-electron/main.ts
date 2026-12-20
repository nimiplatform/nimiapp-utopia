import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu, protocol, session, webContents } from 'electron';
import { configureNimiElectronAppHostProfile } from '@nimiplatform/kit/shell/electron/host-profile';

declare const __NIMI_ELECTRON_PRODUCTION__: boolean;

configureNimiElectronAppHostProfile(app);
const {
  createNimiElectronAppChromeHost,
  createNimiElectronAppChromeWindowOptions,
  isAllowedElectronRendererUrl,
  registerNimiElectronAppAssetProtocolScheme,
  registerNimiElectronAppBridge,
} = await import('@nimiplatform/kit/shell/electron/main');

const production = typeof __NIMI_ELECTRON_PRODUCTION__ !== 'undefined' && __NIMI_ELECTRON_PRODUCTION__;
const developmentArg = '--nimi-dev-renderer-url=';
const developmentUrls = production ? [] : process.argv.filter(arg => arg.startsWith(developmentArg));
const developmentUrl = developmentUrls[0]?.slice(developmentArg.length);
if (developmentUrls.length > 1 || (developmentUrls.length === 1 && developmentUrl !== 'http://127.0.0.1:1455')) {
  throw new Error('NimiUtopia renderer origin must match its development manifest.');
}
const rendererUrl = developmentUrl || new URL('../dist/renderer/index.html', import.meta.url).href;
const allowedRendererUrls = [rendererUrl];
const appPackage = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
const chromeHost = createNimiElectronAppChromeHost({
  metadata: { name: 'NimiUtopia', version: appPackage.version },
  allowedRendererUrls,
  app,
  menu: Menu,
});
let window: BrowserWindow | undefined;
let quitting = false;
let resettingRenderer = false;
app.setName('NimiUtopia');
if (process.platform === 'win32') {
  app.setAppUserModelId(production ? 'ai.nimi.apps.nimi.utopia' : 'ai.nimi.dev.apps.nimi.utopia');
}
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => {
  if (!resettingRenderer && BrowserWindow.getAllWindows().length === 0) app.quit();
});
app.on('will-quit', () => chromeHost.dispose());
registerNimiElectronAppAssetProtocolScheme(protocol);

function openWindow() {
  if (window || quitting) return;
  const next = new BrowserWindow({
    ...createNimiElectronAppChromeWindowOptions(),
    title: 'NimiUtopia', width: 1200, height: 780, minWidth: 440, minHeight: 520,
    webPreferences: { preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  window = next;
  chromeHost.bindWindow(next);
  next.on('closed', () => { if (window === next) window = undefined; });
  next.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  next.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedElectronRendererUrl(url, allowedRendererUrls)) event.preventDefault();
  });
  void next.loadURL(rendererUrl).catch(error => { if (!next.isDestroyed()) console.error(error); });
}

void app.whenReady().then(() => {
  registerNimiElectronAppBridge({
    chromeHost,
    appId: 'nimi.utopia', allowedRendererUrls, ipcMain,
    assetMediaPlatform: { protocol, webRequest: session.defaultSession.webRequest, webContents },
    onSessionInvalidated: () => {
      if (!window || quitting) return;
      // Destroy account-scoped state without exiting between the two windows.
      resettingRenderer = true;
      try {
        window.destroy();
        window = undefined;
        openWindow();
      } finally {
        resettingRenderer = false;
      }
    },
  });
  openWindow();
  app.on('activate', openWindow);
});
