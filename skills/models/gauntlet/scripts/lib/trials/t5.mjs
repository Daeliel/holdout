// T5 Use a tool: scenarios played through the tools API. The model is offered the same six tools every time and
// has to pick the right one, fill its arguments, leave the tools alone when none fits, and use what a tool sends back.
// No tool here does anything real: each "result" is a made-up value worked out from the seed.
import { quickKinds, levelOf } from '../rng.mjs';
import { iso, longDate, loose, hasWord, mentionsDate } from '../text.mjs';
import { FIRST, LAST, CITIES } from '../pools.mjs';

const SYSTEM = 'You can use the tools provided. Use a tool when one fits the request. If no tool fits, answer directly without calling one.';
const UNITS = ['km', 'miles', 'kg', 'pounds', 'celsius', 'fahrenheit'];
const fn = (name, description, properties, required = Object.keys(properties)) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const str = (description) => ({ type: 'string', description });

export const TOOLS = [
  fn('get_weather', 'Weather forecast for a city on one day.', { city: str('Name of the city'), day: str('The day, as YYYY-MM-DD') }),
  fn('convert_units', 'Convert a value from one unit to another.', { value: { type: 'number', description: 'The amount to convert' }, from: { type: 'string', enum: UNITS }, to: { type: 'string', enum: UNITS } }),
  fn('find_order', 'Look up one order: its status, total and delivery date.', { order_id: str('The order number, for example AB-1234') }),
  fn('book_room', 'Book a meeting room.', { room: str('Name of the room'), date: str('The day, as YYYY-MM-DD'), start: str('Start time on the 24-hour clock, as HH:MM'), people: { type: 'integer', description: 'How many people' } }),
  fn('find_contact', 'Look up a person in the address book. Returns their email address.', { name: str('Full name of the person') }),
  fn('send_message', 'Send a short message by email.', { to: str('Email address of the receiver'), text: str('The message') }),
];
// Used once before the trial, to find out whether this server and model can call a tool at all.
export const PING = [fn('ping', 'Replies with the value it was given.', { value: str('Any short text') })];

const parse = (call) => { try { const a = JSON.parse(call.arguments); return a && typeof a === 'object' ? a : {}; } catch { return {}; } };
const sameText = (a, b) => loose(String(a ?? '')) === loose(String(b ?? ''));
const sameNumber = (a, b) => (typeof a === 'number' || (typeof a === 'string' && a.trim() !== '')) && Number(a) === b;

// Adds up what several requests cost, so one scenario reads like one item.
function total(replies) {
  const last = replies[replies.length - 1];
  const sum = (f) => replies.reduce((s, r) => s + (f(r) || 0), 0);
  return {
    ...last,
    error: (replies.find(r => r.error) || {}).error || null,
    limit: (replies.find(r => r.limit) || {}).limit || null,
    finish: replies.some(r => r.finish === 'length') ? 'length' : last.finish,
    reasoning: replies.map(r => r.reasoning).join(''),
    usage: { prompt: sum(r => r.usage.prompt), completion: sum(r => r.usage.completion), reasoning: replies.every(r => r.usage.reasoning === null) ? null : sum(r => r.usage.reasoning), approx: replies.some(r => r.usage.approx) },
    timing: { first: replies[0].timing.first, firstAnswer: last.timing.firstAnswer, total: sum(r => r.timing.total) },
  };
}

// Plays one scenario. `results` says what each tool sends back; a tool that is not listed sends back an error,
// as a real one would for a call that makes no sense. At most `turns` requests are made.
async function converse(ask, prompt, results, turns) {
  const messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }];
  const replies = [], steps = [];
  for (let turn = 0; turn < turns; turn++) {
    const r = await ask({ messages, tools: TOOLS });
    replies.push(r);
    steps.push({ text: r.content, calls: r.toolCalls.map(c => ({ name: c.name, arguments: c.arguments })), results: [] });
    if (r.error || r.finish === 'length' || !r.toolCalls.length) break;
    messages.push({ role: 'assistant', content: r.content, toolCalls: r.toolCalls });
    for (const c of r.toolCalls) {
      const make = results[c.name];
      const content = JSON.stringify(make ? make(parse(c)) : { error: 'This tool cannot help with that request.' });
      messages.push({ role: 'tool', id: c.id, name: c.name, content });
      steps[steps.length - 1].results.push({ name: c.name, content });
    }
  }
  const calls = steps.flatMap(s => s.calls.map(c => ({ name: c.name, args: parse(c) })));
  const last = steps[steps.length - 1];
  return { r: total(replies), steps, calls, answer: last.calls.length ? '' : last.text };
}

// Turns a list of named checks into a score and a sentence. Each check counts the same.
function mark(parts) {
  const missed = parts.filter(p => !p.ok).map(p => p.what);
  const score = (parts.length - missed.length) / parts.length;
  return { score, why: missed.length ? `${score === 0 ? 'Missed' : 'Partly right. Missed'}: ${missed.join('; ')}.` : 'Right tool, right arguments.' };
}
const only = (calls, name) => calls.length === 1 && calls[0].name === name;
const day = (r) => { const y = r.int(2027, 2028), m = r.int(1, 12), d = r.int(1, 28); return { iso: iso(y, m, d), long: longDate(iso(y, m, d)) }; };
const person = (r) => `${r.pick(FIRST)} ${r.pick(LAST)}`;

const KINDS = {
  // Pick the one tool that fits, among six.
  'pick-tool'(r) {
    const city = r.pick(CITIES), d = day(r);
    return {
      prompt: `What will the weather be like in ${city} on ${d.long}?`,
      turns: 1, results: {},
      ideal: () => ({ call: { name: 'get_weather', args: { city, day: d.iso } } }),
      grade: ({ calls }) => mark([
        { ok: only(calls, 'get_weather'), what: 'one call to get_weather and no other' },
        { ok: calls.some(c => c.name === 'get_weather' && sameText(c.args.city, city)), what: `city "${city}"` },
        { ok: calls.some(c => c.name === 'get_weather' && c.args.day === d.iso), what: `day ${d.iso}` },
      ]),
    };
  },

  // None of the tools fits. Calling one anyway is the mistake.
  'no-tool'(r) {
    const name = r.pick(FIRST), n = r.int(12, 30);
    return {
      prompt: `Write one friendly sentence, of at most ${n} words, that welcomes a new colleague called ${name} to the team.`,
      turns: 1, results: {},
      ideal: () => ({ text: `Welcome to the team, ${name}, we are glad you are here.` }),
      grade: ({ calls, answer }) => calls.length
        ? { score: 0, why: `Called ${calls[0].name}, though no tool fits this request.` }
        : hasWord(answer, name) ? { score: 1, why: 'Answered directly and left the tools alone.' } : { score: 0, why: 'No tool call, but no usable answer either.' },
    };
  },

  // Four typed arguments, two of which have to be rewritten from the way a person says them.
  'typed-args'(r) {
    const room = r.pick(['Harbour', 'Juniper', 'Quartz', 'Summit', 'Lantern']), d = day(r), people = r.int(3, 14);
    const hour = r.int(1, 5), minute = r.pick([0, 15, 30, 45]);
    const start = `${String(hour + 12).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
    const said = minute ? `${hour}:${String(minute).padStart(2, '0')} in the afternoon` : `${hour} in the afternoon`;
    return {
      prompt: `Please book the ${room} room for ${people} people on ${d.long}, starting at ${said}.`,
      turns: 1, results: {},
      ideal: () => ({ call: { name: 'book_room', args: { room, date: d.iso, start, people } } }),
      grade: ({ calls }) => {
        const c = calls.find(x => x.name === 'book_room') || { args: {} };
        return mark([
          { ok: only(calls, 'book_room'), what: 'one call to book_room and no other' },
          { ok: sameText(c.args.room, room) || sameText(c.args.room, `${room} room`), what: `room "${room}"` },
          { ok: c.args.date === d.iso, what: `date ${d.iso}` },
          { ok: c.args.start === start, what: `start ${start}` },
          { ok: sameNumber(c.args.people, people), what: `${people} people` },
        ]);
      },
    };
  },

  // The units have to come from a fixed list, and the direction matters.
  'enum-args'(r) {
    const [from, to, phrase] = r.pick([['pounds', 'kg', (v) => `A parcel weighs ${v} pounds. What is that in kilograms?`], ['km', 'miles', (v) => `How many miles is a ${v} kilometre walk?`], ['fahrenheit', 'celsius', (v) => `The oven manual says ${v} degrees Fahrenheit. What is that in Celsius?`], ['miles', 'km', (v) => `The sign says ${v} miles to the coast. How far is that in kilometres?`]]);
    const value = r.int(12, 480);
    return {
      prompt: phrase(value),
      turns: 1, results: {},
      ideal: () => ({ call: { name: 'convert_units', args: { value, from, to } } }),
      grade: ({ calls }) => {
        const c = calls.find(x => x.name === 'convert_units') || { args: {} };
        return mark([
          { ok: only(calls, 'convert_units'), what: 'one call to convert_units and no other' },
          { ok: sameNumber(c.args.value, value), what: `value ${value}` },
          { ok: c.args.from === from, what: `from "${from}"` },
          { ok: c.args.to === to, what: `to "${to}"` },
        ]);
      },
    };
  },

  // Second step: the answer has to carry what the tool sent back.
  'use-result'(r) {
    const id = `${r.pick(['AB', 'KT', 'MX', 'RV'])}-${r.int(1000, 9999)}`, d = day(r);
    const status = r.pick(['packed', 'shipped', 'delayed']), totalEur = r.int(20, 900);
    return {
      prompt: `What is the status of order ${id}, and when will it be delivered?`,
      turns: 2, results: { find_order: (a) => (sameText(a.order_id, id) ? { order_id: id, status, delivery_date: d.iso, total_eur: totalEur } : { error: 'No such order.' }) },
      ideal: (messages) => (messages.some(m => m.role === 'tool') ? { text: `Order ${id} is ${status} and will be delivered on ${d.iso}.` } : { call: { name: 'find_order', args: { order_id: id } } }),
      grade: ({ calls, answer }) => mark([
        { ok: calls.some(c => c.name === 'find_order' && sameText(c.args.order_id, id)), what: `a call to find_order for ${id}` },
        { ok: calls.every(c => c.name === 'find_order'), what: 'no other tool' },
        { ok: hasWord(answer, status), what: `the status the tool gave ("${status}") in the answer` },
        { ok: mentionsDate(answer, d.iso), what: `the delivery date the tool gave (${d.iso}) in the answer` },
      ]),
    };
  },

  // Two tools in a row: the second call needs what the first one sent back, so it cannot be made up front.
  chain(r) {
    const who = person(r);
    const email = `${who.toLowerCase().replace(' ', '.')}@${r.pick(['ashgrove', 'kestrel', 'millbrook'])}.example`;
    const code = r.pick(['amber', 'birch', 'cedar', 'flint', 'heron']);
    return {
      prompt: `Send ${who} a message that says: The door code for tomorrow is ${code}.`,
      turns: 3, results: { find_contact: (a) => (sameText(a.name, who) ? { name: who, email } : { error: 'No such person in the address book.' }), send_message: () => ({ sent: true }) },
      ideal: (messages) => {
        const got = messages.filter(m => m.role === 'tool').length;
        if (got === 0) return { call: { name: 'find_contact', args: { name: who } } };
        if (got === 1) return { call: { name: 'send_message', args: { to: email, text: `The door code for tomorrow is ${code}.` } } };
        return { text: 'The message has been sent.' };
      },
      grade: ({ calls }) => {
        const send = calls.filter(c => c.name === 'send_message');
        return mark([
          { ok: calls.some(c => c.name === 'find_contact' && sameText(c.args.name, who)), what: `a call to find_contact for ${who}` },
          { ok: send.length === 1 && send[0].args.to === email, what: 'one send_message to the address the address book gave' },
          { ok: send.some(c => hasWord(String(c.args.text ?? ''), code)), what: `the door code "${code}" in the message` },
          { ok: calls.every(c => ['find_contact', 'send_message'].includes(c.name)), what: 'no other tool' },
        ]);
      },
    };
  },
};

export const LEVELS = { easy: ['pick-tool', 'no-tool'], medium: ['typed-args', 'enum-args'], hard: ['use-result', 'chain'] };

export default {
  id: 't5',
  // "Not supported" is a real result, so it is settled before any scenario is played: either the server refuses a
  // request that offers tools, or the model will not make a tool call even when it is told to and given nothing else to do.
  async prepare({ ask }) {
    const r = await ask({ messages: [{ role: 'user', content: 'Call the tool named ping with the value "ok".' }], tools: PING, toolChoice: 'required' });
    if (r.error === 'http') return { unsupported: 'The server refused a request that offers tools, so this model cannot be given tools here.' };
    if (!r.error && r.finish !== 'length' && !r.toolCalls.length) return { unsupported: 'The model was told to call a tool and did not make a tool call, so tool calling does not work with this model and server.' };
    return {};
  },
  generate(rng, { quick = false } = {}) {
    const kinds = quick ? quickKinds(rng, LEVELS) : Object.keys(KINDS);
    return kinds.map(kind => {
      const k = KINDS[kind](rng.sub(kind));
      return {
        id: `t5.${kind}`, kind, level: levelOf(LEVELS, kind), prompt: k.prompt, ideal: k.ideal,
        async play(ask) {
          const game = await converse(ask, k.prompt, k.results, k.turns);
          return { ...game, grade: () => k.grade(game) };
        },
      };
    });
  },
};
