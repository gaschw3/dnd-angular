// JSON with // and /* */ comments and trailing commas, as hand-written data files (.jsonc) are written.
// One pass: comments and dropped commas become spaces (newlines kept) so JSON.parse errors still point
// at the right line and column.
export function parseJsonc(text: string): unknown {
  const out: string[] = [];
  // where in `out` the last comma went, until something other than whitespace or a comment follows it
  let pendingComma = -1;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"') {
      const start = i;
      i++;
      while (i < text.length && text[i] !== '"') {
        i += text[i] === '\\' ? 2 : 1;
      }
      i++;
      out.push(text.slice(start, i));
      pendingComma = -1;
    } else if (ch === '/' && text[i + 1] === '/') {
      const end = text.indexOf('\n', i);
      const stop = end < 0 ? text.length : end;
      out.push(blankOut(text.slice(i, stop)));
      i = stop;
    } else if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end < 0 ? text.length : end + 2;
      out.push(blankOut(text.slice(i, stop)));
      i = stop;
    } else {
      if (ch === ']' || ch === '}') {
        if (pendingComma >= 0) {
          out[pendingComma] = ' ';
        }
        pendingComma = -1;
      } else if (ch === ',') {
        pendingComma = out.length;
      } else if (!/\s/.test(ch)) {
        pendingComma = -1;
      }
      out.push(ch);
      i++;
    }
  }
  return JSON.parse(out.join(''));
}

// spaces in place of a comment, keeping its line breaks
function blankOut(comment: string): string {
  return comment.replace(/[^\r\n]/g, ' ');
}
