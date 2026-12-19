import { prefs, preferenceChanges } from './settings.js';

const dialogClosers = new Set();
preferenceChanges.addEventListener('enabled', () => {
  if (prefs.enabled) return;
  for (const close of dialogClosers) close();
  clearTimeout(statusTimer);
  status?.remove();
  status = null;
});

function element(tag, text, css) {
  const node = document.createElement(tag);
  node.textContent = text;
  node.style.cssText = css;
  return node;
}

// Scope all modal styles and
// events to this host so YouTube's styles do not affect the controls.
function createDialog(label, width = 440) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label',label);
  dialog.style.width = 'min(' + width + 'px, 94vw)';
  return dialog;
}

// Composed keyboard events are retargeted to the closed shadow host.
// Keep browser defaults (typing, Tab, button activation) while shielding
// our dialogs from later capture listeners on the page.
const dialogs = new WeakMap();
for (const type of ['keydown','keyup','keypress']) {
  window.addEventListener(type, event => {
    const modal = dialogs.get(event.target);
    if (!modal) return;
    event.stopImmediatePropagation();
    if (type === 'keydown') modal.onKeyDown?.(event, modal.root.activeElement);
  }, true);
}

// Window capture stops composed key events before target listeners run.
// Register custom key handling here via onKeyDown(event, focusedElement).
function showDialog(dialog, onClose, onKeyDown) {
  const host = document.createElement('div');
  host.dataset.ytcopyModal = '';
  host.style.cssText = 'all:initial;position:fixed;width:0;height:0';
  const root = host.attachShadow({mode:'closed'});
  const style = document.createElement('style');
  style.textContent = `
    *{box-sizing:border-box}
    dialog{margin:auto;max-height:90vh;max-height:90dvh;overflow:auto;overscroll-behavior:contain;
      border:1px solid #ffffff21;border-radius:18px;padding:22px;background:#202124;color:#f5f7fa;
      color-scheme:dark;box-shadow:0 18px 72px #0009;font:15px/1.55 system-ui;text-align:left}
    dialog::backdrop{background:#080c14a6}
    h2{font-size:19px;line-height:1.4;margin:0 0 6px}
    p{color:#c9ced6;margin:0 0 16px;font-size:14px}
    button{border:1px solid transparent;border-radius:10px;padding:10px 14px;cursor:pointer;
      background:#35383f;color:#f4f7fe;font:inherit;overflow-wrap:anywhere}
    button:hover{background:#414751}
    button.primary{background:#b4d7ff;color:#072d55;padding:10px 24px;font-weight:600}
    button.primary:hover{background:#d0e6ff}
    button.cancel{display:block;margin:16px 0 0 auto;background:transparent;color:#c6dfff;border-color:#626976}
    button.cancel:hover{background:#313842}
    :focus-visible{outline:2px solid #9acbff;outline-offset:2px}
    button.choice{display:flex;align-items:center;gap:14px;width:100%;margin:8px 0;text-align:left}
    button.choice strong{min-width:54px;color:#b4d7ff}
    button.choice span{font-size:14px}
    button[aria-selected="true"]{border-color:#a0cdff;background:#24496c}
    button[hidden]{display:none}
  `;
  root.append(style,dialog);
  dialogs.set(host,{root,onKeyDown});
  // Only a press and release on the backdrop should dismiss the modal.
  const outside = event => {
    if (event.target !== dialog) return false;
    const r = dialog.getBoundingClientRect();
    return event.clientX < r.left || event.clientX >= r.right || event.clientY < r.top || event.clientY >= r.bottom;
  };
  let backdrop = false;
  dialog.onpointerdown = e => { backdrop = e.button === 0 && outside(e); };
  dialog.onclick = e => {
    if (backdrop && e.isTrusted && e.detail && outside(e)) dialog.close();
    backdrop = false;
  };
  const cancel = () => dialog.close();
  dialogClosers.add(cancel);
  window.addEventListener('yt-navigate-start',cancel,{once:true});
  window.addEventListener('pagehide',cancel,{once:true});
  dialog.onclose = () => {
    window.removeEventListener('yt-navigate-start',cancel);
    window.removeEventListener('pagehide',cancel);
    dialogs.delete(host);
    dialogClosers.delete(cancel);
    host.remove();
    onClose?.();
  };
  document.body.append(host);
  dialog.showModal();
}

let status, statusTimer;
function message(text, manualText, label = '選択した動画ID') {
  clearTimeout(statusTimer);
  status?.remove();
  const host = document.createElement('div');
  status = host;
  host.style.cssText = 'all:initial;position:fixed;bottom:96px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:92vw';
  const root = host.attachShadow({mode: 'closed'});
  const panel = document.createElement('div');
  panel.style.cssText = 'background:#202124;color:white;padding:12px 18px;border-radius:12px;font:15px/1.5 system-ui;box-shadow:0 2px 12px #0005';
  panel.setAttribute('role', manualText ? 'alert' : 'status');
  panel.textContent = text;
  root.append(panel);
  document.body.append(host);
  if (!manualText) {
    statusTimer = setTimeout(() => { host.remove(); status = null; }, 4200);
    return;
  }
  host.dataset.ytcopyManual = '';
  const field = document.createElement('textarea');
  field.readOnly = true;
  field.value = manualText;
  field.setAttribute('aria-label', label);
  field.style.cssText = 'display:block;width:min(420px,70vw);height:92px;margin:10px 0';
  const close = document.createElement('button');
  close.textContent = '閉じる';
  close.onclick = () => { host.remove(); if (status === host) status = null; };
  panel.append(field, close);
  field.focus();
  field.select();
}

export { element, createDialog, showDialog, message };
