// The nearest of the options to a mistyped word, or undefined when nothing is close.
export function closest(typed: string, options: Iterable<string>): string | undefined {
  // one slip in a short word, two in a longer one; anything under three letters could be anything
  const allowed = typed.length < 3 ? 0 : typed.length < 6 ? 1 : 2;
  let best: string | undefined;
  let bestDistance = allowed + 1;
  for (const option of options) {
    if (Math.abs(option.length - typed.length) >= bestDistance) {
      continue;
    }
    const distance = editDistance(typed, option);
    if (distance < bestDistance) {
      best = option;
      bestDistance = distance;
    }
  }
  return best;
}

// letters added, dropped, changed, or swapped with their neighbour
function editDistance(left: string, right: string): number {
  let beforeLast: number[] = [];
  let last = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row++) {
    const current = [row];
    for (let column = 1; column <= right.length; column++) {
      const same = left[row - 1] === right[column - 1];
      current[column] = Math.min(last[column] + 1, current[column - 1] + 1, last[column - 1] + (same ? 0 : 1));
      if (row > 1 && column > 1 && left[row - 1] === right[column - 2] && left[row - 2] === right[column - 1]) {
        current[column] = Math.min(current[column], beforeLast[column - 2] + 1);
      }
    }
    beforeLast = last;
    last = current;
  }
  return last[right.length];
}
