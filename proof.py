"""Independent exhaustive minimax proof for the 500-unit worked example."""
from fractions import Fraction
from itertools import accumulate
import json
from math import comb
from pathlib import Path

SPEC = dict(N=500, G=5, B=50, alpha=500, beta=1000, cap=60)
N, G, B, CAP = (SPEC[k] for k in ("N", "G", "B", "cap"))
GOOD, BAD = comb(N, G), comb(N, B)
# Count allowed integer arrangements directly, retaining equality.
MIN_GOOD = GOOD - GOOD * SPEC["alpha"] // 10000
MAX_BAD = BAD * SPEC["beta"] // 10000
CHOOSE = [[comb(n, i) for i in range(CAP+1)] for n in range(N+1)]


def first(n, defects):
    """Number of D-subsets having first-stage count strictly below x."""
    return list(accumulate((CHOOSE[n][i]*CHOOSE[N-n][defects-i] if i <= defects else 0
                            for i in range(n+1)), initial=0))


def pooled(n, m, defects):
    """Cell [c][x] counts arrangements with first count < x and pooled count <= c."""
    result = [[0]*(n+2) for _ in range(n+m)]
    outside = CHOOSE[N-n-m]
    for i in range(n+1):
        running = 0
        for c in range(i, n+m):
            j = c-i
            if j <= m and c <= defects:
                running += CHOOSE[n][i]*CHOOSE[m][j]*outside[defects-c]
            result[c][i+1] = result[c][i] + running
        for c in range(i):
            result[c][i+1] = result[c][i]
    return result


def distributions(n):
    """Common denominator C(N,n) allows integer ranking within each first size."""
    return [list(accumulate((CHOOSE[d][x]*CHOOSE[N-d][n-x] for x in range(n+1)),
                            initial=0)) for d in range(N+1)]


def fixed(value):
    num, den = value.as_integer_ratio()
    q = (num*2000000+den)//(2*den)
    return f"{q//1000000}.{q%1000000:06d}"


def report(record):
    (peak, total, n, l, u, c), at, good, bad = record
    return dict(n=n, m=total-n, l=l, u=u, c=c, at=at,
                producerPct=fixed(Fraction(100*(GOOD-good), GOOD)),
                consumerPct=fixed(Fraction(100*bad, BAD)),
                maxMean=fixed(peak), meets=True)


def prove():
    winners = {}
    feasible = dict(single=0, double=0, equal_double=0)
    singles = doubles = windows = 0
    for n in range(1, CAP+1):
        good, bad = first(n, G), first(n, B)
        den = CHOOSE[N][n]
        peaks = {}
        cases = None

        def record(name, key, at, passed_good, passed_bad):
            if name not in winners or key < winners[name][0]:
                winners[name] = key, at, passed_good, passed_bad

        for c in range(n):
            singles += 1
            if good[c+1] >= MIN_GOOD and bad[c+1] <= MAX_BAD:
                feasible["single"] += 1
                key = (Fraction(n), n, n, c+1, c, c)
                record("single", key, 0, good[c+1], bad[c+1])
                record("best", key, 0, good[c+1], bad[c+1])

        for m in range(1, CAP-n+1):
            g, b = pooled(n, m, G), pooled(n, m, B)
            for l in range(n+1):
                for u in range(l, min(n+1, l+m)):
                    for c in range(u, l+m):
                        doubles += 1
                        pg = good[l]+g[c][u+1]-g[c][l]
                        pb = bad[l]+b[c][u+1]-b[c][l]
                        if pg < MIN_GOOD or pb > MAX_BAD:
                            continue
                        feasible["double"] += 1
                        if (l, u) not in peaks:
                            if cases is None:
                                cases = distributions(n)
                            mass = [row[u+1]-row[l] for row in cases]
                            top = max(mass)
                            peaks[l, u] = top, mass.index(top)
                        top, at = peaks[l, u]
                        mean = Fraction(n*den+m*top, den)
                        key = (mean, n+m, n, l, u, c)
                        record("best", key, at, pg, pb)
                        if m == n:
                            feasible["equal_double"] += 1
                            record("equal", key, at, pg, pb)
        windows += len(peaks)
    # Count the legal lattice again by continuation width rather than thresholds.
    expected = sum((n-w+2)*(m-w+1) for n in range(1, CAP)
                   for m in range(1, CAP-n+1) for w in range(1, min(n+1, m)+1))
    if doubles != expected or singles != CAP*(CAP+1)//2:
        raise AssertionError("incomplete policy enumeration")
    return dict(singles=singles, doubles=doubles, feasible=feasible,
                unique_peak_windows=windows, compositions_per_window=N+1,
                verified={name: report(winners[name]) for name in ("best", "single", "equal")})


if __name__ == "__main__":
    result = prove()
    demo = json.loads((Path(__file__).parent/"evidence/demo.json").read_text())
    if demo["spec"] != SPEC:
        raise AssertionError("worked example inputs changed")
    for name, actual in result["verified"].items():
        if actual != demo["plans"][name]:
            raise AssertionError((name, actual, demo["plans"][name]))
    print(json.dumps(result, sort_keys=True, indent=2))
