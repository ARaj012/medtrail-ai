# Issues found while developing the AI summaries (error analysis)

Every row comes from a real run on the three synthetic patients, Gemini model `gemini-3.5-flash-lite`,
27 Nov 2026. Each fix has an automated regression test in `tests/test_grounding.py` or `tests/test_trends.py`.
None of these mistakes reached the user: each one either failed the grounding check (and the summary was
retried or replaced by the template) or was found by reading the output and closed with a new check.

## Found in the template summaries by the first version of the grounding check

| Problem | Fix |
|---|---|
| "HbA1c (average blood sugar over about **3** months)": a number not in any fact | Plain name changed to "over the last few months" |
| "Your other **13** test results were within the usual range": a count not in any fact | Count removed |
| "(see section **6**)": a section number read as an unsupported number | Changed to "(see the ML section)" |

## Found in real Gemini runs

| Run | Summary | What went wrong | Caught by | Fix |
|---|---|---|---|---|
| 1 | A doctor | Put the note "Synthea gives no reference ranges" in the lab section; failed twice | Layout check (too strict) | Data notes allowed in sections 2, 3 and 7; prompt lists which fact kinds each section may cite |
| 1 | A patient | "Total Cholesterol, Triglycerides, Creatinine ... many results were within their reference ranges": all three were above range | Not caught (no number) | New check: "within range"/"normal" may not describe out-of-range results |
| 1 | A patient | Four sentences about BUN, which was not a concern; the trend fact said "falling, worsening" | Not caught | One-sided tests now say "not usually a concern"; code chooses the important results, Gemini only words them |
| 2 | B, C doctor | SHAP and model-note sentences cited the ML fact without the word "estimate" | ML rule (too strict) | Only the sentence giving the risk level or probability must say "screening estimate"; the "not meaningful" caveat is now required when the condition is documented |
| 2 | B patient (Hindi) | "पिछले 3 वर्षों" (last 3 years) for 3 reports taken over 2 months | Not caught (3 was in the fact) | New check: time spans must appear in the cited facts |
| 2 | B patient (Hindi) | "सामान्य सीमा के भीतर", "किडनी रोग", "रीनल" not recognised | Gap in Hindi word lists | Word lists widened |
| 3 | C patient (Hindi) | Values given but never compared with the usual range; 4 of 9 conditions and 2 of 3 medicines; copied "(active, recorded since ...)" | Not caught | New checks: each important result must say above/below range; all ongoing conditions and medicines required; prompt asks for Hindi wording |
| 4 | B patient (Hindi) | "ज़्यादा" written as one Unicode letter (U+095B), which the check did not recognise | Bug in our check | All text normalised to Unicode NFC before checking |
| 4 | B patient (Hindi) | Urdu letters "می" instead of "में" | Not caught | New check: only Devanagari and English letters allowed |
| 4 | C patient (Hindi) | "below 100 mg/dL से कम" (English word inside Hindi, "below below 100") | Not caught | New check: no English "below"/"above" in Hindi sentences |
| 5 | B patient (Hindi) | Date 19-08-1995 instead of 13-08-1995 | Date check | Retry produced the correct date (check working as designed) |
| 5 | A patient | Answer was broken / cut-off JSON | JSON parser | A broken answer now counts as a failed attempt and gets one retry |

## Found by the evaluation (human checklist and AI review, 29 Nov 2026)

| Summary | What went wrong | Caught by | Fix |
|---|---|---|---|
| C patient (English) | "LDL went up from 128.5 to 126.3", "triglycerides went up from 187.6 to 131.4": both values fell | Not caught: every number was correct, only the direction word was wrong | New **trend-wording check**: "went up/down from A to B" must match B compared with A |
| C patient (Hindi) | "105.7 से 100.2 के बीच" (between 105.7 and 100.2) although 109.1 was in between; same for LDL, total cholesterol, triglycerides | Not caught | "Between X and Y" must contain every value of the cited trend |
| A, C patient (English) | "went up from 108.5 to 197.8 and then 193.8": the last step went down | Not caught | "... and then C" without a new direction word must continue the same direction |
| C doctor (version 2) | "No allergies are recorded inईद the supplied records": Hindi letters inside an English word | Not caught: Hindi letters were allowed in every summary | Hindi (Devanagari) letters are now rejected in English summaries |

These summaries scored 0 (patient C) and 1 (patient A) for correctness in the evaluation of version 1
(`docs/evaluation/v1/`). The summaries were then generated again with the new check (version 2).

## What this shows

- The grounding check reliably catches wrong numbers, dates, report ids, misplaced ML results and missing
  required facts, and the single retry usually fixes them.
- Several mistakes changed the **meaning** without adding a new number (rows marked "Not caught"). Each was
  found by a person reading the output. This is why the human checklist is part of the evaluation, and why
  the summaries are presented as aids that a doctor still reviews.
- Hindi needed most of the extra rules: script mixing, two Unicode forms of the same letter, and wording.
