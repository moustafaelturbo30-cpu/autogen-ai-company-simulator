// server/utils/polyfill.js
// 🛠️ Polyfill for Node.js 18 compatibility with newer webidl-conversions

if (typeof ArrayBuffer !== 'undefined' && !Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "resizable")) {
  Object.defineProperty(ArrayBuffer.prototype, "resizable", {
    get: function() { return false; },
    configurable: true
  });
}

if (typeof SharedArrayBuffer !== 'undefined' && !Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, "growable")) {
  Object.defineProperty(SharedArrayBuffer.prototype, "growable", {
    get: function() { return false; },
    configurable: true
  });
}
