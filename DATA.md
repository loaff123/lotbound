# A published example of double sampling

With 25 defective packs in a batch of 500, the reference count rule would inspect **38.037** packs on average. Add one conforming pack and the expected count rises to **68.613**. The prescribed first sample changes at 501. These figures are model calculations for hypothetical batches, with no factory measurements or observed savings.

## Source and scope

The dated reference is [Council Directive 76/211/EEC, consolidated on 26 July 2019](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX%3A01976L0211-20190726), Annex II §2.2.1. It describes a non-destructive check that counts prepackages below the applicable minimum contents. Each row below gives the two sample sizes and decisions for this check alone.

| Batch size | First + additional | Pass immediately | Take second sample | Fail immediately | Pass after both |
|---|---:|---:|---:|---:|---:|
| 100–500 | 30 + 30 | 0–1 | 2 | ≥3 | ≤4 total |
| 501–3,200 | 50 + 50 | 0–2 | 3–4 | ≥5 | ≤6 total |
| ≥3,201 | 80 + 80 | 0–3 | 4–6 | ≥7 | ≤8 total |

Decisions in the first three decision columns use the first sample only. After a second sample the threshold applies to the sum across both. LotBound returns no double-sampling reference below 100, where §2.1.3 describes full inspection. LotBound caps input at 10,000. Section 2.1.2 includes a separate end-of-line provision.

The model assumes a uniform random order without replacement and a fixed number of defective units. Its workload measures units checked for this count rule only. The source also describes batch formation, drawing and marking samples, measurement and a separate test of the mean in §2.3. A count-rule pass cannot establish overall compliance. The optimiser explores hypothetical alternatives under user-supplied risks. It makes no legal or regulatory determination.

## Independent reconstruction

Run `python3 -I -B reference.py` with Node.js available. The script checks class selection across all 9,999 supported batch sizes. It checks all 539 first-stage and reachable second-stage count decisions across the three rules. It compares 1,527 pairs of batch size and defect count, including every count for sizes 100, 500 and 501 and selected counts for 3,200, 3,201 and 10,000. It deliberately substitutes the wrong rules at the two class transitions and alters a pass probability to test detection.

First imagine a pooled sample of size t = n + m, even when only n packs will be inspected. Given k defects in the pool, the number of first-stage subsets with i defects is C(k,i) C(t−k,n−i). Apply the published decisions to each split, then weight each pool by C(D,k) C(N−D,t−k) out of C(N,t) possible pools. Here C denotes a binomial coefficient. Each comparison uses exact fractions. Printed examples use D = floor(N/20) and rounded decimals.

For N = 100 and D = 5 the pass probability is 183499/224070. The probability of the second sample is 56695/179256. The average sample number is therefore 30 + 30 × 56695/179256 = 1179755/29876, about 39.488 packs.

## Attribution

Source of rule values and context © European Union, EUR-Lex, CELEX 01976L0211-20190726. The consolidated text is available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) per the [EUR-Lex legal notice](https://eur-lex.europa.eu/content/legal-notice/legal-notice.html?locale=en). The table regroups numerical cutoffs as continuation ranges. Explanations, hypothetical counts and calculations were added here. No endorsement is implied. This notice covers the source material only.
