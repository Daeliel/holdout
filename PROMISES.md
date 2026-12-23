# Promises

Every promise I make in the newsletter goes here, with the date, the piece it came from and when I check it next. If I keep one, it says so. If I break one, it says that too, and why.

Last reviewed: 2026-12-21

## Open promises

| Made | Piece | Promise | How I keep it | Next check | Status |
| --- | --- | --- | --- | --- | --- |
| 2026-12 | About page and welcome email | A full piece every week: one real shift in tech, read for the money, ending with your move | One piece published each week; any missed week is noted here with the reason | Every week | On track |
| 2026-12 | About page and welcome email | From the Vault every week: what's new in open-weight models, what's worth downloading, what to skip | One Vault note published each week; any missed week is noted here with the reason | Every week | On track |
| 2026-12 | [Nvidia is buying Hugging Face](https://read.juricadujmovic.com/p/nvidia-hugging-face-own-your-ai) | Every article adds something to your holdout: a model, a skill, an app, or a way to get more out of hardware you own | Each issue lists what it adds; the addition lands in this repo or in [picks/PICKS.md](picks/PICKS.md) before the issue goes out | Every issue | On track |
| 2026-12 | [Nvidia is buying Hugging Face](https://read.juricadujmovic.com/p/nvidia-hugging-face-own-your-ai) | I'll keep score on the Hugging Face risk and report back, and say so if all four signals stay quiet through 2027 | Quarterly check of the four signals below, reported in the newsletter | 2027-03 | On track |
| 2026-12 | [Nvidia is buying Hugging Face](https://read.juricadujmovic.com/p/nvidia-hugging-face-own-your-ai) | The AI you own grows beyond chat models: models that draw, talk or make music | Future issues cover image, video, voice and music models, and the holdout skill learns to fetch them (today it handles chat models in GGUF and MLX only) | 2027-03 | Planned |
| 2026-12 | [Nvidia is buying Hugging Face](https://read.juricadujmovic.com/p/nvidia-hugging-face-own-your-ai) | Tell me on GitHub when something breaks and I'll fix it | I watch [issues](https://github.com/Daeliel/holdout/issues) and answer every report | Ongoing | On track |

## Watch list: the Hugging Face deal

Four signals decide whether the worry in the December piece was right. Each line shows where things stood when the promise was made.

| Signal | Where it stood in December 2026 | What would count as bad news |
| --- | --- | --- |
| Regulators attach conditions to the deal | Deal announced September 3, not yet approved; expected to close in the first half of 2027 | Approval with conditions that limit openness, or Nvidia walking back its openness pledge |
| Getting or running models starts to depend on specific hardware | Open models run on Nvidia, AMD and Apple chips and on plain CPUs; no major model needs one maker's hardware | A major model or hub that works only on one maker's hardware or in one company's cloud |
| The public license tracker keeps ticking the restrictive way | [37 license changes on open models, 9 more restrictive](https://aiwiki.ai/tools/open_models/license_changes). **Note, December 21:** the count is unchanged, but the tracker was last reviewed on November 19 and has no December entries yet. Since then, [a December 11 report](https://cryptobriefing.com/chinese-ai-labs-delay-open-weights-licenses/) says several Chinese labs now release their biggest models through their own services first and publish the weights days or weeks later, some under stricter licenses. DeepSeek also published a policy saying a frontier model's open-weight release "may not proceed" unless its safety review leaves a documented margin ([report on the policy](https://www.pymnts.com/news/artificial-intelligence/2026/deepseek-may-halt-open-weight-release-of-frontier-models-over-cyber-risks/)). DeepSeek says it still stands behind open weights, so this is a condition and not a stop. None of this is in the tracker's count yet, and I'm watching whether it shows up there | The restrictive count growing faster than the permissive one |
| A new AI law ties renting compute or downloading models to a verified identity | Microsoft asked Congress on December 8 for a 2027 AI safety law, including [know-your-customer checks at cloud providers](https://www.techtimes.com/articles/332383/20261209/microsofts-brad-smith-asks-congress-ai-safety-law-making-cloud-providers-screen-compute-buyers.htm); open-weight models spared from pre-release review. **Warning:** on December 9, Reps. Gottheimer and Moolenaar introduced the [TRACE Act](https://gottheimer.house.gov/posts/release-gottheimer-moolenaar-introduce-bipartisan-legislation-to-stop-cybercriminals-from-using-open-source-ai-hacking-tools), which would make Hugging Face and GitHub register downloaders (name, country, employer, verified email and phone) and require a government ID from individual uploaders of covered models: models from countries of concern above a Commerce size threshold, plus fine-tunes, merges and quantized copies ([bill text](https://d12t4t5x3vyizu.cloudfront.net/gottheimer.house.gov/uploads/2026/12/TRACE_Act_xml.pdf)). Introduced, not passed. **Note, December 21:** the bill now has a number, H.R. 11301. As of December 18 it had no committee hearing and no vote | Identity checks spreading from frontier models to open-weight downloads or ordinary compute, or any registry of who runs which model; the TRACE Act passing would count |

## Kept or broken

Nothing here yet. Promises move to this section when they are settled, with a link to the issue where I reported it.
