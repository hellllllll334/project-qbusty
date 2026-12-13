// Project Qbusty desktop app: runs the panel and the bots inside one app with its own window and a tray icon.
// Closing the window keeps the bots running in the tray; Quit (tray menu) stops them.
process.env.SKY_NO_BROWSER = '1'
const { app, BrowserWindow, Tray, Menu, shell, dialog, Notification } = require('electron')
const path = require('path')

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let win = null
  let tray = null
  let panel = null
  let quitting = false
  let toldAboutTray = false
  const ICON = path.join(__dirname, 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png')

  const api = (p) => fetch(panel.url + p, { method: 'POST', headers: { 'X-Sky-Panel': '1', 'Content-Type': 'application/json' } }).catch(() => {})

  function show () {
    if (!panel) return // still starting up
    // The window can be gone (closed by Windows, a crash...) without us hearing about it: make a new one
    if (!win || win.isDestroyed()) { win = null; return createWindow() }
    try {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    } catch (e) { win = null; createWindow() }
  }

  function createWindow () {
    const w = new BrowserWindow({
      width: 1400,
      height: 900,
      minWidth: 900,
      minHeight: 600,
      title: 'Project Qbusty',
      icon: ICON,
      backgroundColor: '#0b0b0f',
      autoHideMenuBar: true,
      show: false,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
    })
    win = w
    w.removeMenu()
    w.loadURL(panel.url)
    w.once('ready-to-show', () => { if (!w.isDestroyed()) w.show() })
    // Links (verify pages, GitHub...) open in your normal browser, where the verify autofill script lives
    w.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' } })
    w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(panel.url)) { e.preventDefault(); shell.openExternal(url) } })
    w.on('page-title-updated', (e) => e.preventDefault())
    w.on('close', (e) => {
      if (quitting) return
      e.preventDefault()
      if (!w.isDestroyed()) w.hide()
      if (!toldAboutTray && Notification.isSupported()) {
        toldAboutTray = true
        new Notification({ title: 'Project Qbusty is still running', body: 'Your bots keep going. Use the Q icon in the tray to open it again, or Quit to stop them.', icon: ICON }).show()
      }
    })
    w.on('closed', () => { if (win === w) win = null })
  }

  function createTray () {
    tray = new Tray(ICON)
    tray.setToolTip('Project Qbusty')
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open Project Qbusty', click: show },
      { label: 'Open in browser', click: () => shell.openExternal(panel.url) },
      { type: 'separator' },
      { label: 'Start all bots', click: () => api('/api/army/startall') },
      { label: 'Stop all bots', click: () => api('/api/army/stopall') },
      { type: 'separator' },
      { label: 'Quit (stops the bots)', click: () => { quitting = true; app.quit() } }
    ]))
    tray.on('click', show)
    tray.on('double-click', show)
  }

  app.on('second-instance', show) // opening it again just brings the window back

  app.whenReady().then(async () => {
    if (process.platform === 'win32') app.setAppUserModelId('com.tesco334.projectqbusty')
    panel = require(path.join(__dirname, 'src', 'panel.js'))
    const r = await Promise.race([panel.ready.then(() => 'ok'), panel.failed])
    if (r !== 'ok') {
      dialog.showErrorBox('Project Qbusty', `Couldn't start the panel: ${r && r.message}\n\nIs Project Qbusty (or the old panel) already running? Close it and try again.`)
      quitting = true
      app.quit()
      return
    }
    createTray()
    createWindow()
  })

  app.on('window-all-closed', () => { /* stay in the tray */ })
  app.on('before-quit', () => { quitting = true; try { panel && panel.shutdown() } catch (e) {} })
}
