const fs = require('node:fs');

// The published bundle deliberately uses CRLF while source modules may use LF.
// Compare JavaScript content, not the checkout platform's line endings.
module.exports = {
  ...fs,
  readFileSync(...args) {
    const content = fs.readFileSync(...args);
    return typeof content === 'string' ? content.replace(/\r\n/g, '\n') : content;
  },
};
