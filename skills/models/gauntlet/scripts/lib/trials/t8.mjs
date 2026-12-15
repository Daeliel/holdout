// T8 Build a game: a small single-file HTML canvas game played with the keyboard.
// As with T7, the automatic part only reads the answer. A person plays it in the judge page's sandboxed frame.
import { checkHtml, grade } from '../static.mjs';

const RULES = [
  'Rules: one complete HTML file with the CSS and JavaScript inside it. No outside files, fonts, images, sounds, scripts or links: it must work with the network off.',
  'Draw the game on a <canvas> element with the id "game". Show the score in an element with the id "score".',
  'It must not use browser storage (localStorage, sessionStorage, cookies): it will be shown in a sandboxed frame where storage is not available.',
  'Reply with the whole file in one html code block.',
].join('\n');

const GAMES = {
  'dodge-the-blocks'(r) {
    const key = r.pick(['the left and right arrow keys', 'the A and D keys']);
    return {
      level: 'easy', title: r.pick(['Block Dodger', 'Dodge', 'Falling Blocks']),
      ask: `Build a game where blocks fall from the top and the player dodges them. The player moves along the bottom with ${key}. The score goes up the longer the player survives, and the blocks get faster over time. Touching a block ends the game.`,
      eyes: ['Does the game start, with nothing obviously broken?', 'Do the keys move the player?', 'Does the score go up while you survive?', 'Does touching a block end the game with a clear "game over"?', 'Can you restart without reloading the page?'],
    };
  },
  pong(r) {
    const keys = r.pick(['the up and down arrow keys', 'the W and S keys']);
    const win = r.pick([5, 7, 10]);
    return {
      level: 'medium', title: r.pick(['Paddle Duel', 'Table Rally', 'Rally']),
      ask: `Build a two-paddle ball game against the computer, in the style of pong. The player moves the left paddle with ${keys}; the computer moves the right one and can be beaten. A point is scored when the ball passes a paddle. The first to ${win} points wins and the game ends.`,
      eyes: ['Does the game start, with nothing obviously broken?', 'Do the keys move your paddle?', 'Does the ball bounce off the paddles and the top and bottom?', 'Does the score change when someone misses?', 'Does the game end with a clear result, and can you restart without reloading?'],
    };
  },
  snake(r) {
    const grid = r.pick([20, 24, 30]);
    return {
      level: 'medium', title: r.pick(['Snake', 'Garden Snake', 'Long Snake']),
      ask: `Build snake on a ${grid} by ${grid} grid. The snake moves on its own and is steered with the arrow keys. Eating food makes it longer and adds to the score. Hitting a wall or itself ends the game.`,
      eyes: ['Does the game start, with nothing obviously broken?', 'Do the arrow keys steer the snake?', 'Does eating food make the snake longer and raise the score?', 'Does hitting a wall or itself end the game with a clear "game over"?', 'Can you restart without reloading the page?'],
    };
  },
  breakout(r) {
    const rows = r.pick([4, 5, 6]);
    const lives = r.pick([2, 3]);
    return {
      level: 'hard', title: r.pick(['Brick Breaker', 'Brick Field', 'Wall Buster']),
      ask: `Build a brick-breaking game: a paddle along the bottom moved with the left and right arrow keys, a ball, and ${rows} rows of bricks. A brick disappears when the ball hits it and the score goes up. The player has ${lives} lives and loses one when the ball falls past the paddle. The game ends when the lives run out or every brick is gone.`,
      eyes: ['Does the game start, with nothing obviously broken?', 'Do the keys move the paddle?', 'Do bricks disappear when hit, and does the score go up?', 'Do you lose a life when the ball falls, and does the game end when they run out?', 'Can you restart without reloading the page?'],
    };
  },
};

function build(kind, r) {
  const game = GAMES[kind](r);
  const prompt = [
    game.ask,
    `Show the score while playing, show clearly when the game is over, and let the player restart with the R key without reloading the page.`,
    `The page title (in the <title> tag) must be: ${game.title}`,
    RULES,
  ].join('\n');
  const options = {
    ids: ['game', 'score'],
    extra: [
      { what: 'a canvas with the id "game"', test: (html) => /<canvas\b[^>]*\bid\s*=\s*["']?game\b/i.test(html), why: 'there is no <canvas id="game">' },
      { what: 'it listens for the keyboard', test: (html) => /keydown|keyup|keypress|onkey/i.test(html), why: 'nothing in it listens for a key' },
      { what: 'the title asked for', test: (html) => new RegExp(`<title>\\s*${game.title}\\s*</title>`, 'i').test(html), why: `the <title> is not "${game.title}"` },
    ],
  };
  return {
    id: `t8.${kind}`, kind, level: game.level, prompt, eyes: game.eyes,
    // Passes every static check, for the tests. It is not a game.
    ideal: '```html\n<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>' + game.title + '</title></head><body>\n<div id="score">0</div>\n<canvas id="game" width="400" height="400"></canvas>\n<script>\ndocument.addEventListener("keydown", function (e) {});\n</script>\n</body></html>\n```',
    check(answer) {
      const c = checkHtml(answer, options);
      return { ...grade(c), page: { html: c.html, outside: c.outside } };
    },
  };
}

export const LEVELS = { easy: ['dodge-the-blocks'], medium: ['pong', 'snake'], hard: ['breakout'] };

export default {
  id: 't8',
  generate(rng, { quick = false } = {}) {
    // The quick run builds one game, chosen by the seed. The full run builds all four.
    const kinds = quick ? [rng.sub('quick').pick(Object.keys(GAMES))] : Object.keys(GAMES);
    return kinds.map(kind => build(kind, rng.sub(kind)));
  },
};
