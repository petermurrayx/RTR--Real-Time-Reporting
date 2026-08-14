// Runs in the renderer's context before the page loads, with access to
// both Node and the DOM. Its only job is to expose a narrow, explicit API
// on window.rtr — the renderer itself has no Node access
// (contextIsolation: true, nodeIntegration: false), so this is the entire
// surface it can use to reach the main process / database.

const { contextBridge, ipcRenderer } = require('electron');

function invoke(channel) {
  return (...args) => ipcRenderer.invoke(channel, ...args);
}

contextBridge.exposeInMainWorld('rtr', {
  questions: {
    list: invoke('questions:list'),
    getOptions: invoke('questions:getOptions'),
    create: invoke('questions:create'),
    setOptions: invoke('questions:setOptions'),
    update: invoke('questions:update'),
    delete: invoke('questions:delete'),
  },
  forms: {
    list: invoke('forms:list'),
    get: invoke('forms:get'),
    getQuestions: invoke('forms:getQuestions'),
    create: invoke('forms:create'),
    setQuestions: invoke('forms:setQuestions'),
    setActive: invoke('forms:setActive'),
    rename: invoke('forms:rename'),
    delete: invoke('forms:delete'),
  },
  reports: {
    getFormTracker: invoke('reports:getFormTracker'),
    querySubmissions: invoke('reports:querySubmissions'),
    getAnswers: invoke('reports:getAnswers'),
    exportSubmissionsCsv: invoke('reports:exportSubmissionsCsv'),
  },
  whitelist: {
    list: invoke('whitelist:list'),
    add: invoke('whitelist:add'),
    remove: invoke('whitelist:remove'),
  },
  settings: {
    get: invoke('settings:get'),
    set: invoke('settings:set'),
  },
});
