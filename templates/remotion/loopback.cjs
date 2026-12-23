// Remotion 4 binds the preview server to all interfaces. Limit this child only.
const http = require('node:http');
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (...args) {
  const opts = args[0];
  if (
    opts &&
    typeof opts === 'object' &&
    'port' in opts &&
    [undefined, '::', '0.0.0.0'].includes(opts.host)
  ) {
    args[0] = { ...opts, host: '127.0.0.1' };
  }
  return listen.apply(this, args);
};
