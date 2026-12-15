// T7 Build an app: a small single-file HTML app with given element ids.
// The automatic part is static only: the answer is read, never run. Whether the app works is judged by a person,
// who sees it inside a sandboxed frame in the judge page.
import { checkHtml, grade } from '../static.mjs';

const RULES = [
  'Rules: one complete HTML file with the CSS and JavaScript inside it. No outside files, fonts, images, scripts or links: it must work with the network off.',
  'It must not use browser storage (localStorage, sessionStorage, cookies): it will be shown in a sandboxed frame where storage is not available.',
  'Reply with the whole file in one html code block.',
].join('\n');

const APPS = {
  'tip-calculator'(r) {
    const tip = r.pick([10, 12, 15, 18, 20]);
    return {
      level: 'easy', title: r.pick(['Tip Splitter', 'Fair Tip', 'Tip Helper']),
      ask: `Build a tip calculator. The person types a bill amount, a tip percentage (starting at ${tip}) and the number of people. The page shows the tip amount and the total each person pays, and updates as they type.`,
      ids: { bill: 'the bill amount input', 'tip-percent': 'the tip percentage input', people: 'the number of people input', 'tip-amount': 'where the tip amount is shown', 'per-person': 'where the total per person is shown' },
      eyes: ['Does the page show up, with nothing obviously broken?', 'Type a bill of 80 and 4 people: do the tip and the amount per person look right?', 'Do the numbers update when you change the tip percentage?', 'Is it tidy and easy to use?'],
    };
  },
  'unit-converter'(r) {
    const [a, b] = r.pick([['kilometres', 'miles'], ['kilograms', 'pounds'], ['Celsius', 'Fahrenheit'], ['litres', 'pints']]);
    return {
      level: 'easy', title: r.pick(['Quick Convert', 'Unit Switch', 'Converter']),
      ask: `Build a unit converter between ${a} and ${b}. The person types a value and picks the direction (${a} to ${b}, or ${b} to ${a}); the result is shown and updates as they type.`,
      ids: { value: 'the value input', direction: 'the control that picks the direction', result: 'where the result is shown' },
      eyes: ['Does the page show up, with nothing obviously broken?', `Type 10: is the result right for ${a} to ${b}?`, 'Does switching the direction change the result correctly?', 'Is it tidy and easy to use?'],
    };
  },
  'todo-list'(r) {
    return {
      level: 'medium', title: r.pick(['Today', 'Task List', 'To Do']),
      ask: 'Build a to-do list. The person can add an item, tick an item as done, delete an item, and always sees a count of the items that are not yet done. The list starts empty and does not need to survive a reload.',
      ids: { 'new-item': 'the text input for a new item', add: 'the button that adds it', list: 'the element that holds the items', count: 'where the number of items left is shown' },
      eyes: ['Does the page show up, with nothing obviously broken?', 'Can you add three items?', 'Does ticking one lower the count of items left?', 'Can you delete an item?', 'Is it tidy and easy to use?'],
    };
  },
  'countdown-timer'(r) {
    const start = r.pick([1, 2, 3, 5]);
    return {
      level: 'hard', title: r.pick(['Countdown', 'Focus Timer', 'Timer']),
      ask: `Build a countdown timer. The person sets a number of minutes (starting at ${start}), then can start, pause and reset. The time left is shown as minutes and seconds (for example 04:59) and counts down once a second. At zero it stops and shows clearly that the time is up.`,
      ids: { minutes: 'the minutes input', start: 'the start button', pause: 'the pause button', reset: 'the reset button', display: 'where the time left is shown' },
      eyes: ['Does the page show up, with nothing obviously broken?', 'Does it count down once a second after you press start?', 'Does pause hold the time, and start carry on from there?', 'Does reset go back to the minutes you set?', 'Is it tidy and easy to use?'],
    };
  },
};

function build(kind, r) {
  const app = APPS[kind](r);
  const ids = Object.keys(app.ids);
  const prompt = [
    app.ask,
    `The page title (in the <title> tag) must be: ${app.title}`,
    'Use exactly these element ids, so the app can be checked:',
    ...Object.entries(app.ids).map(([id, what]) => `  ${id}: ${what}`),
    RULES,
  ].join('\n');
  const options = { ids, extra: [{ what: 'the title asked for', test: (html) => new RegExp(`<title>\\s*${app.title}\\s*</title>`, 'i').test(html), why: `the <title> is not "${app.title}"` }] };
  return {
    id: `t7.${kind}`, kind, level: app.level, prompt, eyes: app.eyes,
    // A page that passes every static check, for the tests. It is not a working app, and it is never sent to a model.
    ideal: '```html\n<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>' + app.title + '</title><style>body{font-family:sans-serif}</style></head><body>\n' + ids.map(id => `<div id="${id}"></div>`).join('\n') + '\n<script>\nconst ready = true;\n</script>\n</body></html>\n```',
    check(answer) {
      const c = checkHtml(answer, options);
      return { ...grade(c), page: { html: c.html, outside: c.outside } };
    },
  };
}

export const LEVELS = { easy: ['tip-calculator', 'unit-converter'], medium: ['todo-list'], hard: ['countdown-timer'] };

export default {
  id: 't7',
  generate(rng, { quick = false } = {}) {
    // The quick run builds one app, chosen by the seed. The full run builds all four.
    const kinds = quick ? [rng.sub('quick').pick(Object.keys(APPS))] : Object.keys(APPS);
    return kinds.map(kind => build(kind, rng.sub(kind)));
  },
};
