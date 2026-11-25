# Vertex model benchmark, 2026-11-19

Blind-solve of 60 bank MCQs (15 per course, `random.seed(7)`) with the key and rationales withheld.
The prompt includes the question's stimulus (table or figure) when it has one: 10 of the 60 do.
Agreement is with the bank key. Prices are third-party listings, not verified against Google's page.
Cost counts thinking tokens as output. Project `claude-code-507316`, global endpoint, temperature 0.

| Model                  | Agree | Out+think tok/item | $/1k items | Note                                     |
| ---------------------- | ----- | ------------------ | ---------- | ---------------------------------------- |
| gemini-3.8-flash       | 100%  | 236                | 1.00       | $0.75/$3.75 intro price until 2026-12-31 |
| gemini-3.5-flash       | 100%  | 376                | 3.62       | $1.50/$9.00                              |
| gemini-3.1-pro-preview | 100%  | 336                | 4.33       | $2/$12                                   |
| gemini-3.6-flash       | 100%  | 322                | not found  | price not published where searched       |
| gemini-3.7-flash       | 100%  | 236                | not found  | price not published where searched       |
| gemini-3.1-flash-lite  | 95.0% | 6 (no thinking)    | 0.05       |                                          |
| gemini-3.5-flash-lite  | 88.3% | 7 (no thinking)    | 0.06       |                                          |

Every thinking model matches the key on all 60, so this sample cannot rank them. Cheapest thinking
model wins on price: gemini-3.8-flash. The lite models do not think and miss items.

## Correction

A first run (since replaced) left the stimulus out of the prompt. It scored the thinking models 96.7% to
98.3% and appeared to show two stems with missing data (`biology-1.7-q14`, `physics-1-1.3-q05`). Both items
carry a stimulus; they were not defective. Do not use the first run's numbers. The Grok run in
`results-grok.json` came from that first harness (no stimuli): 73% to 75%, with 8 to 14 unparseable
replies out of 60. Grok is not competitive on this evidence, but its numbers are understated for the
10 stimulus items.

## Not usable on this project

Claude Haiku, Sonnet and Opus 5.5 on Vertex return 429 (online-prediction quota for the base model is
effectively zero; needs a quota increase request). Claude Fable 5.2 returns 403 (publisher data sharing
must be enabled). Mistral and Grok 4.7 return 404.
