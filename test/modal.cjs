// Keep production roots closed. Only fixtures can inspect their contents.
const roots = new WeakMap();
function capture(w) {
  const attach = w.Element.prototype.attachShadow;
  w.Element.prototype.attachShadow = function(options) {
    const root = attach.call(this,options);
    roots.set(this,root);
    return root;
  };
}
function modal(doc) {
  return roots.get(doc.querySelector('[data-ytcopy-modal]')) || doc.createDocumentFragment();
}
function manual(doc) {
  return roots.get(doc.querySelector('[data-ytcopy-manual]'));
}
function notification(doc) {
  for(const host of doc.body.children){
    const panel=roots.get(host)?.querySelector('[role=status]');
    if(panel)return panel.textContent;
  }
}
module.exports={capture,modal,manual,notification};
