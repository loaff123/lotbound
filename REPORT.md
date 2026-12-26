# Designing for the busiest mix of good and bad units

A lot just between the agreed quality levels can keep triggering a second draw. For the [worked example](examples/incoming.csv), budgeting only at the two specified counts predicts at most 28.96 inspections on average for the selected plan. Over all possible compositions, the mean reaches 31.39. The hard capacity requirement is 40. The three numbers answer different questions.

[NIST's handbook](https://www.itl.nist.gov/div898/handbook/pmc/section2/pmc251.htm) describes two-stage acceptance decisions. The [AcceptanceSampling package](https://search.r-project.org/CRAN/refmans/AcceptanceSampling/help/OC2c-class.html) supports evaluation of hypergeometric plans. [Published prepackage count rules](DATA.md) supply a practical example of the second draw. LotBound combines finite-lot design under a hard cap, exact peak workload, an executable decision rule and a replayable export. No claim of method novelty or field adoption is made.

## Decision model

Fix N units and D defective units in a uniformly random order. Sample the first n units. Accept below l defects, reject above u, and inspect the next m units otherwise. In the last case accept when the **combined** count is at most c. Every first-stage count in the continuation interval must permit both outcomes for some order, hence u ≤ c < l+m. A single draw has m=0 and an empty continuation interval. See the complete [domain and tie order](ACCEPTANCE.md).

Write H(N,D,n,i) = C(D,i) C(N−D,n−i) / C(N,n) with impossible terms zero. If X has this mass, the continuation probability is q(D) = P(l ≤ X ≤ u). Then

* P(accept) = P(X < l) + Σ over i from l to u of H(N,D,n,i) × P(Y ≤ c−i), with Y distributed as H(N−n,D−i,m,·) for each supported i.
* E[units inspected] = n + m q(D). Both stages are drawn in full. The objective minimises the maximum of this expectation over D=0,…,N. Peak position is the first maximiser.
* Replacing a conforming unit by a defective one in a fixed random order cannot change a rejection into acceptance. Therefore the producer and consumer risk bounds at G and B hold throughout D ≤ G and D ≥ B, respectively. No distribution over batches is needed.

## How exact search stays tractable

**First peak.** When a random conforming unit becomes defective, it belongs to the first draw with probability n/N. The change in q is n/N times the difference between the masses at l−1 and u on N−1 units, D defectives and n−1 draws. The ratio of the lower mass to the upper mass decreases with D, by cancellation of adjacent binomial coefficients. For l>0 the lower mass is positive from D=l−1 through N−n+l−1. Searching this support and one point beyond avoids the initial flat zero region and locates the first nonpositive difference, including exact ties. For l=0 the first maximum occurs at zero. Constant single draws also peak first at zero.

**Lower bound.** Consider a proposed total sample size t. Pre-draw all t outcomes, even if a plan might stop. Given the total defect count, the ordering is uniform under either quality level. The ratio of good-lot to bad-lot mass decreases with that count. To attain the required good-lot acceptance with least bad-lot acceptance, take the lowest counts first and randomise at the boundary. This follows by exchanging accepted probability from a lower likelihood ratio to a higher one. The first t for which this relaxation works is a lower bound on total capacity. It need not yield a deterministic feasible plan.

**Search and pruning.** The engine checks the least demanding acceptance cutoff for each single draw. It searches equal-size doubles next and then unequal doubles. An unavoidable early error already exceeding a risk limit rules out a window. For larger searches a further bound observes every available unit up to the cap inside that window. At the full-sample crossover count k, let g and h be the good and bad masses. The largest attainable h × good acceptance − g × bad acceptance uses a cutoff at k wherever a decision is still free, by the same likelihood ordering. Early decisions remain fixed. A bound below h(1−α)−gβ excludes all shorter continuations. Zero h skips this optimisation.

For fixed n, l, u and m, both acceptance probabilities are nondecreasing in c. Find the smallest c meeting the producer constraint, then check the consumer constraint. Cache conditional cumulative counts and repeated column sums. Increasing m within this window raises the peak mean, so the first feasible m suffices. Expanding the continuation interval cannot lower its peak probability. The engine prunes against incumbents and uses integer cross-products through the final tie break.

**Curves and audit.** In engine.mjs each joint count is a product of binomial polynomials in D with degree at most n+m and a denominator independent of D. The full curve therefore follows by exact forward differences from n+m+1 evaluations. model.mjs checks the first peak against that sweep before exporting. Browser rendering uses rounded values only for drawing. The selected point uses a fresh exact evaluation. worker.mjs isolates the search from the UI thread. Generation numbers discard stale replies. Import and export stay in the browser. cli.mjs uses the same evaluation and export routines.

## Evidence

| Test | Observed result |
|---|---|
| [Unpruned Python proof](evidence/proof.json) | 1,830 singles and 3,964,186 doubles for the worked case. 13 and 3,331 feasible. All three optima reproduced. |
| [Independent small cases](evidence/oracle.json) | 972 specifications, 701,890 candidate evaluations, 832 feasible cases and 140 infeasible. Exact ratios and first peak positions agree. |
| [Public rule reconstruction](evidence/reference.json) | All 9,999 supported lot sizes checked, 539 count decisions and 1,527 exact evaluations. Three deliberately damaged results rejected. |
| Product checks | 22 Node test groups, CLI tamper and overwrite checks, Chromium at 1366, 768, 390 and 320 pixels. |

The proof counts placements via C(n,i) C(m,j) C(N−n−m,D−i−j). It scans all 501 compositions for each of 171 distinct feasible first-stage windows. The Python oracle uses 1,824,084 bit patterns for tiny lots and exact ordered-draw weights for other cases. It checks 30,020 tiny-lot and 3,805 reference probability rows against Node. Seed 237461 covers additional designs at N=17, 37 and 211. Eleven deliberate oracle corruptions were rejected. The check command separately caught alterations to each of its four files.

### Comparison

[Inputs and results](evidence/comparison.json) · [Timings](evidence/timing.json) · [Stress cases](evidence/stress.json)

Four illustrations and 76 seeded inputs (623013) use identical risk limits, draw caps, integer arithmetic and a ten-second budget per solve on one logical CPU. The single and equal-stage optima are restricted searches inside the full solver. The ablation repeats the search with the workload scored only at G and B. It still has to meet both risks. Scoring uses the actual whole-domain peak for every returned plan.

| Plan family or objective | Feasible out of 80 | Higher peak than full optimum | Same peak |
|---|---:|---:|---:|
| Single draw | 46 | 40 | 6 |
| Equal-size double | 47 | 39 | 8 |
| Two endpoints only | 48 | 20 | 28 |
| Full minimax | 48 | 0 | 48 |

The 32 infeasible cases are retained. At N=240, G=9, B=59, α=1%, β=2% and cap 66, endpoint scoring favours 21+29 with peak mean 36.008. The full search picks 23+16 with peak mean 31.272. On the default input the best equal-size double has a higher peak than a single draw. The fixed published rule is outside the default consumer limit, so its workload is excluded from savings claims.

Linux x64, AMD EPYC 9V74, Node 24.22.3. Alternating the order of the full and endpoint runs gave median solve times of 0.410 and 0.393 ms, respectively. The full method had no median speed advantage. Timings include feasibility checks and exclude plotting and file output. The mix includes many fast refusals. No timing inference to other machines is intended.

The near-boundary stress input N=10000, G=5000, B=5100, α=β=45%, cap 160 exceeded 35 seconds in an early implementation. Reusing cumulative sums and starting near the full-sample cutoff removed much repeated work. The case is retained as the last stress input. Across 12 runs, the final maximum including curve generation was 2168.164 ms and peak RSS was 285700 KiB. Both are below the specified bounds. These measurements do not guarantee latency for all inputs.

### Review and limits

Review caught rounded zeros at D=200 and 400 in the worked example. Both now show a positive bound at the selected point. Percent input errors display percent limits. Tests exercise stale-result hiding, the no-plan case, keyboard and tile decisions, exact file parity, reload, both languages, offline import, asset hashes and console errors. Browser checks use Chromium viewport emulation. Physical devices, screen readers and other engines remain untested.

These results cover binary inspection and a particular deterministic family. Partial second draws, more stages, asymmetric costs, imperfect classification and nonrandom sampling require other models. An improvement in peak expectation cannot establish savings in a factory. The examples have assumed compositions. Only the comparison rule comes from published practice.

## Reproduce

Use [runtime.lock](runtime.lock). No third-party packages are needed for the CLI, the Python reference solvers or the benchmark. For browser verification install Chromium as `chromium` on PATH and use the pinned [requirements](requirements.txt) in a separate virtual environment. Playwright, greenlet, pyee and typing_extensions are verification tools only. The site and ZIP redistribute none of them.

```sh
set -eu
python3 -m venv ../lot-venv
. ../lot-venv/bin/activate
python -m pip install -r requirements.txt
run=$(mktemp -d)
node --test verify.mjs
node cli.mjs demo "$run/demo" > "$run/demo.json"
cmp "$run/demo.json" evidence/demo.json
node cli.mjs check examples/incoming.csv "$run/demo"
python -I -B check-cli.py
for test in reference proof oracle
do
  python -I -B "$test.py" > "$run/$test.json"
  cmp "$run/$test.json" "evidence/$test.json"
done
taskset -c 0 node benchmark.mjs > "$run/comparison.json" 2> "$run/timing.json"
cmp "$run/comparison.json" evidence/comparison.json
taskset -c 0 node benchmark.mjs --stress
python -B browser.py "$run/shots"
python -I -B release.py "$run/LotBound.zip"
```

If CPU 0 is unavailable, substitute an allowed CPU. Timing files vary. Extract the archive into a fresh directory, enter LotBound, verify `sha256sum -c MANIFEST.sha256` and repeat the commands. With identical Python and zlib, rebuilding should reproduce the ZIP byte for byte.
