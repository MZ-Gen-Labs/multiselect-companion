// All inputs are data. The worker has no access to YouTube's DOM.
self.onmessage = ({data:{pattern, sensitive, texts}}) => {
  try {
    const expression = new RegExp(pattern, sensitive ? '' : 'i');
    self.postMessage(texts.map(text => expression.test(text)));
  } catch {
    self.postMessage(null);
  }
};
