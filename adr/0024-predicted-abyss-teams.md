# ADR-0024: Predict Abyss teams until usage data arrives

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only; `abyss-forecast.test.ts` covers when it shows

## Context

YSHelper publishes a new Abyss one to three days or more after it opens. Until
then the Abyss page shows the previous Abyss's enemies and teams. Blessings and
enemies are known from game data before opening.

Backtest on Abysses 47 to 64, each predicted only from earlier ones, with
random accounts owning half the characters. Score: our pick's usage rate as a
share of the best team that account could build.

| Teams from           | First pick | Best of three |
| -------------------- | ---------- | ------------- |
| Last Abyss, per half | 26–46%     | 43–60%        |
| Last Abyss, combined | 44–51%     | 65–70%        |
| Forecast             | 56–61%     | 73–86%        |

Ranges cover halves with an element, a reaction and any other blessing.

## Decision

- The pipeline's `data/forecast-abyss.ts` writes one `abyss-forecast.json` to
  the CDN. `/api/static` includes it as `abyssForecast` until its Abyss closes or a
  newer version has real data. The browser shows it once that Abyss opens
  (`currentAbyssForecast`).
- Only the Abyss page uses it, labelled "Predicted board" with a visible
  note that there is no usage data yet. It shows no usage
  percentages, because nothing was measured.
- Summary, Pulls, the tier list and character pages keep the latest measured
  teams.
- No Stygian forecast: most bosses are new, and in a backtest it did no better
  than averaging past seasons.

The model uses recent popularity, past halves with similar blessings and
enemies, and character kits. It leaves out enemy resistances: on their own they
miss shields and boss mechanics, and they barely changed the backtest.

## Consequences

- Characters released with an Abyss never appear; no past team includes them.
- Rare blessings are weaker: the one past Anemo half scored 36% / 61%.
- Teams that just had their own blessing stay high. Marking them down made
  past predictions worse, so the model only lifts teams the new blessing suits.
- Shields and boss mechanics are not modelled.
- Someone must run the script and upload its file around each opening.
- A missing or broken file leaves the previous Abyss on screen, as before.
