const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("hermesDesktop", {
  isDesktop: true,
  openFloating: () => ipcRenderer.invoke("floating:open"),
  closeFloating: () => ipcRenderer.invoke("floating:close"),
  focusMain: () => ipcRenderer.invoke("floating:focus-main"),
  resizeFloating: (height) => ipcRenderer.invoke("floating:resize", height),
  dragFloatingStart: (x, y) => ipcRenderer.send("floating:drag-start", { x, y }),
  dragFloatingMove: () => ipcRenderer.send("floating:drag-move"),
  dragFloatingEnd: () => ipcRenderer.send("floating:drag-end"),
});
