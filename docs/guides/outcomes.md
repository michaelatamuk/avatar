# Outcome metrics

Beyond attention analytics, `services/outcomes.py` records and summarizes six
learning/coaching outcome families locally.

## Record kinds

`POST /api/outcomes/records` accepts `persona_id`, `learner_id`, `skill`, `kind`
and the fields required by that kind:

- `pre_assessment` / `post_assessment` - `score` (with optional `max_score`).
- `next_item` - `correct` and/or `score`.
- `time_to_competency` - `minutes`.
- `retention` - `score`.
- `transfer` - `score`, with `aided: false` for unaided transfer and `aided: true`
  for aided transfer.
- `rater` - `score`, `rater_id` and `target_id` (rater reliability groups by
  learner + skill + target).

## Summary

`GET /api/outcomes/summary` (optional `persona_id` / `learner_id`) returns:

- `pre_post`: paired gains per learner + skill (`average_gain`);
- `next_item_correctness`: count and average percent;
- `time_to_competency`: count, average/min/max minutes;
- `retention`: count and average percent;
- `rater_reliability`: rated items, pairwise count, mean absolute difference,
  agreement percent and sufficiency;
- `unaided_transfer`: unaided average, aided average and aided-minus-unaided gap.

`GET /api/outcomes/records` lists raw records with optional filters. Audit logs
store only persona, kind and percent.
