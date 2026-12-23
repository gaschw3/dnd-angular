import { exitsOf } from './state';
import { DIRECTIONS, Direction, Exit, Ids, State, WayOut, World } from './types';

const STEP_X = 6; // '[ ]' and then '---'
const STEP_Y = 2;
// the end of the delve, whichever way it goes
const WAY_OUT = '*';
// on the page, where rows count downward, so north is the row above
const FLAT: Partial<Record<Direction, readonly [dx: number, dy: number]>> = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };

export interface CaveMap {
  title: string; // which floor it is
  text: string;
  key: string[]; // what the marks on it mean
  alt: string; // the way on from here in words, since ASCII art can't be read aloud
}

export function exitRoom<I extends Ids>(exit: Exit<I>): I['room'] | undefined {
  if (typeof exit !== 'object') {
    return exit;
  }
  return 'to' in exit ? exit.to : undefined;
}

function isWayOut<I extends Ids>(exit: Exit<I>): exit is WayOut<I> {
  return typeof exit === 'object' && 'out' in exit;
}

// the level you're on, as far as you've seen it; undefined until you've seen anything
export function drawMap<I extends Ids>(world: World<I>, state: State<I>): CaveMap | undefined {
  if (!state.seen.includes(state.room)) {
    return undefined;
  }
  const level = world.rooms[state.room].at[2];
  const seen = state.seen.filter(room => world.rooms[room].at[2] === level);
  const grid = new Grid();
  const used = new Set<string>();
  const mark = (x: number, y: number, char: string) => {
    if (grid.put(x, y, char)) {
      used.add(char);
    }
  };

  const corner = (room: I['room']): [number, number] => [world.rooms[room].at[0] * STEP_X, -world.rooms[room].at[1] * STEP_Y];
  // every room goes down before any '?', so a guess never covers a room
  for (const room of seen) {
    const [x, y] = corner(room);
    grid.write(x, y, `[${room === state.room ? '@' : world.rooms[room].mark}]`);
  }
  for (const room of seen) {
    const [x, y] = corner(room);
    const exits = exitsOf(world, state, room);
    for (const direction of DIRECTIONS) {
      const exit = exits[direction];
      if (!exit) {
        continue;
      }
      if (direction === 'up') {
        mark(x + 2, y - 1, isWayOut(exit) ? WAY_OUT : '^');
        continue;
      }
      if (direction === 'down') {
        mark(x, y + 1, isWayOut(exit) ? WAY_OUT : 'v');
        continue;
      }
      const [dx, dy] = FLAT[direction]!;
      const target = exitRoom(exit);
      const known = target !== undefined && seen.includes(target);
      // passages can be longer than one step; only draw the whole length once both ends are known
      const [tx, ty] = known ? corner(target) : [x + dx * STEP_X, y + dy * STEP_Y];
      if (dx) {
        const from = Math.min(x, tx) + 3;
        const to = Math.max(x, tx);
        for (let column = from; column < to; column++) {
          grid.put(column, y, '-');
        }
      } else {
        for (let row = Math.min(y, ty) + 1; row < Math.max(y, ty); row++) {
          grid.put(x + 1, row, '|');
        }
      }
      if (!known) {
        // right at the end of the passage, not in the middle of where a room might be
        mark(dx > 0 ? tx : dx < 0 ? tx + 2 : tx + 1, ty, isWayOut(exit) ? WAY_OUT : '?');
      }
    }
  }

  const rooms = seen.filter(room => room !== state.room).map(room => `${world.rooms[room].mark} ${world.rooms[room].name}`);
  const signs = [
    ['?', 'not tried yet'],
    [WAY_OUT, 'way out'],
    ['^', 'way up'],
    ['v', 'way down']
  ].filter(([char]) => used.has(char));
  return {
    title: `Level ${level} · ${world.levels[level]}`,
    text: grid.toString(),
    key: [`@ ${world.rooms[state.room].name}`, ...rooms, ...signs.map(([char, meaning]) => `${char} ${meaning}`)],
    alt: `Map. You are in: ${world.rooms[state.room].name}. Ways on: ${waysOn(world, state)}.`
  };
}

// "north to Long Hall, east not tried yet"
export function waysOn<I extends Ids>(world: World<I>, state: State<I>): string {
  const ways = exitsOf(world, state, state.room);
  return DIRECTIONS.filter(direction => ways[direction]).map(direction => {
    const exit = ways[direction]!;
    if (isWayOut(exit)) {
      return `${direction} to the way out`;
    }
    const target = exitRoom(exit);
    return `${direction} ${target !== undefined && state.seen.includes(target) ? `to ${world.rooms[target].name}` : 'not tried yet'}`;
  }).join(', ');
}

// characters placed at any coordinates, negative ones included, and trimmed to fit when written out
class Grid {
  private readonly cells = new Map<string, string>();
  private minX = Infinity;
  private minY = Infinity;
  private maxX = -Infinity;
  private maxY = -Infinity;

  // false when something's already there
  put(x: number, y: number, char: string): boolean {
    const key = `${x},${y}`;
    if (this.cells.has(key)) {
      return false;
    }
    this.cells.set(key, char);
    this.minX = Math.min(this.minX, x);
    this.minY = Math.min(this.minY, y);
    this.maxX = Math.max(this.maxX, x);
    this.maxY = Math.max(this.maxY, y);
    return true;
  }

  write(x: number, y: number, text: string): void {
    [...text].forEach((char, index) => this.put(x + index, y, char));
  }

  toString(): string {
    const rows: string[] = [];
    for (let y = this.minY; y <= this.maxY; y++) {
      let row = '';
      for (let x = this.minX; x <= this.maxX; x++) {
        row += this.cells.get(`${x},${y}`) ?? ' ';
      }
      rows.push(row.trimEnd());
    }
    return rows.join('\n');
  }
}
