// Loaded by `npm run deploy`. Before publishing, gh-pages 6 passes every file on the gh-pages branch to a single `git rm`
// with the map tiles that's ~180,000 characters, and Windows stops at ~32,000. 
// 
// Do it in batches instead.
const Git = require('gh-pages/lib/git');

const BATCH_SIZE = 200;
const rm = Git.prototype.rm;

Git.prototype.rm = async function (files) {
  const all = [files].flat();
  for (let i = 0; i < all.length; i += BATCH_SIZE) {
    await rm.call(this, all.slice(i, i + BATCH_SIZE));
  }
  return this;
};
