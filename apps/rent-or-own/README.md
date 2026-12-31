# Rent or own?

One web page that shows what your AI costs you a month, three ways side by side:

1. on a closed model, paid by the token,
2. on an open-weights model, paid by the token,
3. on a machine you own, electricity included.

If you pay for a monthly plan, you enter its price and your plan becomes the fourth number.

It tells you which is cheapest for the amount you use, and it says so when the answer is "keep renting".

The story behind it is in the newsletter: [read.juricadujmovic.com](https://read.juricadujmovic.com).

## How to use it

Open the page: **[daeliel.github.io/holdout/apps/rent-or-own](https://daeliel.github.io/holdout/apps/rent-or-own/)**. There is nothing to install.

You can also keep your own copy. Open [index.html](index.html) on GitHub, press the download button, then double-click the file you got. It opens in your browser and works the same way.

1. Say how much you use AI in a month, or press one of the three examples. If you pay for a subscription, enter its price, or press Free, $20, $100 or $200.
2. Pick the closed model and the open-weights model you want to compare.
3. Put in what a machine would cost you, or tick the box if you already own one.

You get your month on each of the three, your plan next to them if you entered one, the totals for one year and three years, how long a machine takes to pay for itself, and a switch that shows what happens if the token prices double.

## Where the prices come from

The page fetches today's prices from [OpenRouter's public price list](https://openrouter.ai/api/v1/models). OpenRouter is a marketplace that sells access to several hundred AI models. You need no account and no key. For the open-weights model you pick, the page also lists every company that sells it there and what each one charges.

If you tick "Stay offline and use the saved price list", or the price list can't be reached, the page uses a list saved inside the file and shows you the date of that list. Saved prices go out of date.

## What leaves your computer

Nothing you type. The page only reads the public price list from openrouter.ai, so OpenRouter sees that somebody fetched the list, the way any website sees a visit. The hosted copy of the page is served by GitHub, which sees that visit in the same way, and a copy you downloaded asks GitHub for nothing. The page loads no scripts, fonts or pictures from anywhere else, sets no cookies and saves nothing. Its security rule (the Content-Security-Policy line at the top of the file) lets it connect to openrouter.ai and nowhere else.

## How it counts

- **By the token:** the tokens the model reads times the price for reading, plus the tokens it writes times the price for writing. Text the model has read before costs less, so the page asks how much of the reading is re-reading and counts that part at the lower price from the list, or at a tenth of the normal price where the list gives none. Some companies charge a little extra the first time they store text for re-reading, and the page leaves that out.
- **Your plan:** the price you enter and nothing more. The page can't know how much use a plan covers, because the companies don't publish it, so every sentence about a plan that comes out cheaper carries the words "for as long as its limits cover this much use".
- **Owning:** the price of the machine spread over the years you'll use it, plus electricity for the hours it works. The hours come from your tokens and from the speed you enter. The page assumes that a machine reads about 15 times faster than it writes and that re-read text costs it no time.
- **Paying for itself:** the price of the machine divided by what you save each month against the price by the token, or against your plan.

The sums sit in one marked block of the script in `index.html`, and [tests/rent-or-own.test.mjs](../../tests/rent-or-own.test.mjs) checks them. Run `npm test` in the repository to run the checks yourself.

## What the numbers leave out

- Privacy and control. Whatever you send to a rented model, closed or open-weights, goes to somebody else's computer. On a machine you own, your chats, your files and your results stay with you, and nobody can switch the model off. The page can't put a price on that, and for many people it is the main reason to own.
- Quality. A closed model may do a job that an open-weights model can't, and the other way round. The file you run at home is often a smaller, compressed copy of the model, and it can answer a little worse than the full one. Test your own model before you trust any of this. The [gauntlet](../../skills/models/gauntlet/SKILL.md) in this repository does that.
- Your time. A machine you own has to be set up and looked after.
- Subscriptions. The two rented numbers are prices by the token. A token price is what you pay through an API, and what several plans charge once you pass their limits. A monthly plan can carry far more use than its price would buy by the token, and the companies don't publish how much, so the page can't work it out for you. Enter what your plan costs and it shows up as a fourth number, which only counts while the plan's limits cover your use.
- Power. The page counts the watts you enter for every hour the machine works. What a machine really draws depends on the machine and on the model, and a Mac draws a fraction of what a PC with a big graphics card draws, so put in your own numbers.
- The rest of the machine. The page charges the whole machine to AI, although the same computer does everything else you use it for, and you can keep doing everyday work on it while a model runs. It also leaves out what the machine is worth when you sell it, and the electricity it uses while it waits.
- Discounts for work that can wait, fees a marketplace adds when you buy through it, and price changes after today.

The three example buttons and the numbers the page starts with are examples and nothing more. Put in your own.

## Something wrong?

[Tell me](https://github.com/Daeliel/holdout/issues) and say which browser you used.
