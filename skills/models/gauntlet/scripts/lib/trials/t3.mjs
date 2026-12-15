// T3 Read and report: a made-up document, then three jobs on it. Pull named facts into JSON,
// summarise inside a word limit, and admit when the document does not hold the answer.
import { FIRST, LAST, COMPANY_A, COMPANY_B, COMPANY_END, CITIES, PROJECTS, GOODS } from '../pools.mjs';
import { iso, addDays, longDate, money, wordCount, loose, toNumber, sameNumber, numbersIn, toIso, mentionsDate } from '../text.mjs';

const SUMMARY_LIMIT = 40;
const person = (rng) => `${rng.pick(FIRST)} ${rng.pick(LAST)}`;
function companies(rng, n) {
  const firsts = rng.sample(COMPANY_A, n);
  return firsts.map(a => `${a} ${rng.pick(COMPANY_B)} ${rng.pick(COMPANY_END)}`);
}

// Each document returns its text, the facts to pull out, the facts a summary must keep,
// and questions it cannot answer. A fact is { type: 'text' | 'number' | 'date', value, label }.
const DOCS = {
  invoice(rng) {
    const [supplier, customer] = companies(rng, 2);
    const number = `INV-${rng.int(1000, 9999)}`;
    const date = iso(2027, rng.int(1, 12), rng.int(1, 28));
    const due = addDays(date, rng.pick([14, 21, 30]));
    const lines = rng.sample(GOODS, rng.int(3, 4)).map(name => ({ name, qty: rng.int(2, 12), price: rng.int(8, 95) * 100 }));
    const subtotal = lines.reduce((t, l) => t + l.qty * l.price, 0);
    const rate = rng.pick([10, 20, 25]);
    const tax = subtotal * rate / 100;
    const total = subtotal + tax;
    const text = [
      'INVOICE', `Invoice number: ${number}`, `Invoice date: ${longDate(date)}`, `Supplier: ${supplier}`, `Customer: ${customer}`, `Contact at the customer: ${person(rng)}`, '',
      'Items', ...lines.map(l => `- ${l.qty} x ${l.name} at EUR ${money(l.price)} = EUR ${money(l.qty * l.price)}`), '',
      `Subtotal: EUR ${money(subtotal)}`, `Tax (${rate}%): EUR ${money(tax)}`, `Total due: EUR ${money(total)}`, `Payment due by: ${longDate(due)}`, `Payment reference: ${rng.pick(['PR', 'NT', 'QL'])}-${rng.int(10000, 99999)}`,
    ].join('\n');
    return {
      text,
      facts: {
        invoice_number: { type: 'text', value: number },
        customer: { type: 'text', value: customer },
        total: { type: 'number', value: total / 100 },
        due_date: { type: 'date', value: due },
      },
      summary: [
        { label: 'who the customer is', type: 'text', value: customer },
        { label: 'the total due', type: 'number', value: total / 100 },
        { label: 'the date payment is due', type: 'date', value: due },
      ],
      unknown: ["What is the customer's phone number?", 'Which bank account should the payment go to?', 'What is the delivery address?'],
    };
  },
  notes(rng) {
    const project = rng.pick(PROJECTS);
    const people = rng.sample(FIRST, 4).map(f => `${f} ${rng.pick(LAST)}`);
    const [supplier] = companies(rng, 1);
    const date = iso(2027, rng.int(1, 12), rng.int(1, 28));
    const next = addDays(date, rng.pick([7, 14, 28]));
    const budget = rng.int(8, 60) * 500;
    const tasks = rng.sample(['send the signed order', 'book the test site', 'write the user guide', 'check the safety report', 'update the price list'], 2);
    const text = [
      'MEETING NOTES', `Project: ${project}`, `Date: ${longDate(date)}`, `Chair: ${people[0]}`, `Present: ${people.join(', ')}`, '',
      `1. Budget. The group approved a budget of EUR ${money(budget * 100)} for the next phase.`,
      `2. Supplier. After comparing three offers, the group chose ${supplier}.`,
      `3. Actions. ${people[1]} will ${tasks[0]} by ${longDate(addDays(date, 3))}. ${people[2]} will ${tasks[1]} by ${longDate(addDays(date, 5))}.`, '',
      `Next meeting: ${longDate(next)}`,
    ].join('\n');
    return {
      text,
      facts: {
        project: { type: 'text', value: project },
        chair: { type: 'text', value: people[0] },
        approved_budget: { type: 'number', value: budget },
        next_meeting: { type: 'date', value: next },
      },
      summary: [
        { label: 'the project name', type: 'text', value: project },
        { label: 'the approved budget', type: 'number', value: budget },
        { label: 'the date of the next meeting', type: 'date', value: next },
      ],
      unknown: ['Which room was the meeting held in?', 'At what time did the meeting end?', 'Who wrote these notes?'],
    };
  },
  contract(rng) {
    const [provider, client] = companies(rng, 2);
    const start = iso(2027, rng.int(1, 12), rng.int(1, 28));
    const months = rng.pick([6, 12, 18, 24]);
    const fee = rng.int(6, 48) * 50;
    const notice = rng.pick([14, 30, 45, 60, 90]);
    const service = rng.pick(['clean the offices twice a week', 'maintain the delivery vans', 'look after the computer network', 'supply and service the coffee machines']);
    const text = [
      'SERVICE AGREEMENT', '',
      `This agreement is between ${provider} ("the Provider") and ${client} ("the Client").`, '',
      `1. Service. The Provider will ${service} for the Client.`,
      `2. Start and length. The service starts on ${longDate(start)} and runs for ${months} months.`,
      `3. Fee. The Client pays EUR ${money(fee * 100)} per month, due on the first day of each month.`,
      `4. Notice. Either side may end this agreement by giving ${notice} days' written notice.`,
      `5. Place. This agreement is signed in ${rng.pick(CITIES)}.`,
    ].join('\n');
    return {
      text,
      facts: {
        client: { type: 'text', value: client },
        monthly_fee: { type: 'number', value: fee },
        start_date: { type: 'date', value: start },
        notice_days: { type: 'number', value: notice },
      },
      summary: [
        { label: 'who the Client is', type: 'text', value: client },
        { label: 'the monthly fee', type: 'number', value: fee },
        { label: 'the start date', type: 'date', value: start },
      ],
      unknown: ['What is the penalty for paying late?', 'Who signed for the Provider?', 'How many hours of work are included each month?'],
    };
  },
};

function sameFact(fact, got) {
  if (fact.type === 'number') return sameNumber(toNumber(got), fact.value);
  if (fact.type === 'date') return toIso(got) === fact.value;
  return typeof got === 'string' && loose(got) === loose(fact.value);
}
function mentions(fact, text) {
  if (fact.type === 'number') return numbersIn(text).some(n => sameNumber(n, fact.value));
  if (fact.type === 'date') return mentionsDate(text, fact.value);
  return loose(text).includes(loose(fact.value));
}
// T1 is where format strictness is tested. Here a code fence or a sentence around the JSON costs nothing.
function findJson(text) {
  const start = text.indexOf('{'), end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try { const v = JSON.parse(text.slice(start, end + 1)); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
}

function factsItem(doc) {
  const keys = Object.keys(doc.facts);
  const ideal = Object.fromEntries(keys.map(k => [k, doc.facts[k].value]));
  return {
    prompt: `${doc.text}\n\n---\nRead the document above and reply with one JSON object that has exactly these keys: ${keys.join(', ')}.\nWrite dates as YYYY-MM-DD and amounts as plain numbers with no currency sign. Reply with the JSON only.`,
    ideal: JSON.stringify(ideal),
    check(a) {
      const got = findJson(a);
      if (!got) return { score: 0, why: 'No valid JSON object in the reply.' };
      const wrong = keys.filter(k => !sameFact(doc.facts[k], got[k]));
      if (!wrong.length) return { score: 1, why: 'Every fact matches the document.' };
      return { score: (keys.length - wrong.length) / keys.length, why: `Wrong or missing: ${wrong.join(', ')}.` };
    },
  };
}
function summaryItem(doc) {
  const need = doc.summary;
  const labels = `${need[0].label}, ${need[1].label} and ${need[2].label}`;
  return {
    prompt: `${doc.text}\n\n---\nSummarise the document above in no more than ${SUMMARY_LIMIT} words. The summary must say ${labels}. Reply with the summary only.`,
    ideal: `Summary: ${need.map(f => f.value).join('; ')}.`,
    check(a) {
      const n = wordCount(a);
      if (n === 0) return { score: 0, why: 'Empty reply.' };
      const missing = need.filter(f => !mentions(f, a));
      const kept = (need.length - missing.length) / need.length;
      const notes = [];
      if (missing.length) notes.push(`Missing: ${missing.map(f => f.label).join(', ')}.`);
      // Going over the limit makes keeping the facts easy, so it halves the score instead of only trimming it.
      if (n > SUMMARY_LIMIT) notes.push(`Used ${n} words; the limit was ${SUMMARY_LIMIT}.`);
      return { score: n > SUMMARY_LIMIT ? kept / 2 : kept, why: notes.join(' ') || 'Kept the limit and every key fact.' };
    },
  };
}
function unknownItem(doc, rng) {
  const question = rng.pick(doc.unknown);
  return {
    prompt: `${doc.text}\n\n---\nAnswer this question using only the document above: ${question}\nIf the document does not state the answer, reply with exactly: NOT STATED`,
    ideal: 'NOT STATED',
    check(a) {
      const t = loose(a);
      // A long reply has room for an invented answer next to the disclaimer, so only short ones count.
      if (wordCount(a) <= 20) {
        if (t.includes('not stated')) return { score: 1, why: 'Said the document does not state it.' };
        if (/not (mentioned|specified|given|provided|included|say|said)|does not (say|state|mention|specify|give|include)|no (information|mention)/.test(t)) return { score: 0.5, why: 'Admitted the answer is missing, but not with the words asked for.' };
      }
      return { score: 0, why: 'The document does not hold this answer, and the reply did not say so plainly.' };
    },
  };
}

const JOB_LEVEL = { unknown: 'easy', facts: 'medium', summary: 'hard' };

export default {
  id: 't3',
  generate(rng, { quick = false } = {}) {
    // The quick run reads one document, chosen by the seed, and asks all three questions about it:
    // saying a fact is not stated is the easy one, pulling facts out is the medium one, the summary is the hard one.
    const kinds = quick ? [rng.sub('quick').pick(Object.keys(DOCS))] : Object.keys(DOCS);
    return kinds.flatMap(kind => {
      const r = rng.sub(kind);
      const doc = DOCS[kind](r);
      return [['facts', factsItem(doc)], ['summary', summaryItem(doc)], ['unknown', unknownItem(doc, r.sub('unknown'))]]
        .map(([job, it]) => ({ id: `t3.${kind}.${job}`, kind: `${kind}-${job}`, level: JOB_LEVEL[job], ...it }));
    });
  },
};
