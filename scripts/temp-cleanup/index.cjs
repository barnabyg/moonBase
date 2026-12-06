const fs = require("node:fs");

// temp passes literal paths and uses both legacy rimraf entry points.
function options({ maxBusyTries }) {
  return { recursive: true, force: true, maxRetries: maxBusyTries };
}
module.exports = (path, opts, done) => fs.rm(path, options(opts), done);
module.exports.sync = (path, opts) => fs.rmSync(path, options(opts));
