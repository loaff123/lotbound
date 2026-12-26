"""Verify published count rules by splitting a hypothetical combined sample."""
from fractions import Fraction
from functools import cache
import json
from math import comb
from pathlib import Path
import subprocess

# Annex II, section 2.2.1. Columns give stage size, accept, reject.
# The second row uses cumulative counts. See DATA.md for attribution.
RULES = {
    100: ((30, 1, 3), (30, 4, 5)),
    501: ((50, 2, 5), (50, 6, 7)),
    3201: ((80, 3, 7), (80, 8, 9)),
}
SIZES = (100, 500, 501, 3200, 3201, 10000)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def rule_for(size):
    return RULES[max(start for start in RULES if size >= start)]


def preset(size):
    if size < 100:
        return None
    (n, a, r), (m, c, reject) = rule_for(size)
    require(reject == c + 1, 'No unique second decision')
    return dict(n=n, m=m, l=a + 1, u=r - 1, c=c)


@cache
def splits(rule):
    """For each possible pooled count k, count the first-stage subsets."""
    (n, a, r), (m, c, _) = rule
    span = n + m
    result = []
    for k in range(span + 1):
        accept = more = reject = 0
        for i in range(max(0, k - m), min(k, n) + 1):
            ways = comb(k, i) * comb(span - k, n - i)
            if a < i < r:
                more += ways
            if i <= a or (a < i < r and k <= c):
                accept += ways
            else:
                reject += ways
        require(accept + reject == comb(span, n), 'Missing first-stage subset')
        result.append((accept, more))
    return result


def fractions(size, defects):
    rule = rule_for(size)
    (n, _, _), (m, _, _) = rule
    table = splits(rule)
    span = n + m
    denominator = comb(size, span) * comb(span, n)
    passed = second = mass = 0
    for k in range(max(0, span + defects - size), min(span, defects) + 1):
        ways = comb(defects, k) * comb(size - defects, span - k)
        ok, more = table[k]
        mass += ways
        passed += ways * ok
        second += ways * more
    require(mass == comb(size, span), 'Missing combined sample')
    return (Fraction(passed, denominator), Fraction(second, denominator),
            Fraction(n * denominator + m * second, denominator))


def counts(size):
    if size <= 501:
        return range(size + 1)
    # Include both tails, rule thresholds, intermediate and high counts.
    return sorted(set(range(21)) | {size - i for i in range(21)} |
                  {size * i // 100 for i in range(101)})


def audit_recognized(sizes, rows):
    for size, actual in zip(sizes, rows, strict=True):
        require(actual == preset(size), f'Wrong table rule at N={size}')


def audit_case(size, defects, actual):
    expected = fractions(size, defects)
    for key, value in zip(('accept', 'continue', 'asn'), expected, strict=True):
        require(actual[key] == f'{value.numerator}/{value.denominator}',
                f'Wrong {key} at N={size}, D={defects}')


def decisions():
    for size, ((n, a, r), (m, c, _)) in RULES.items():
        for i in range(n + 1):
            if i <= a:
                yield [size, i], 'accept'
            elif i >= r:
                yield [size, i], 'reject'
            else:
                yield [size, i], 'continue'
                for j in range(m + 1):
                    yield [size, i, j], 'accept' if i + j <= c else 'reject'


def main():
    # Keep the application side free of any lookup tables from this check.
    code = """
      import {readFileSync} from 'node:fs'
      import {reference,assess,decide} from './engine.mjs'
      const {samples,paths}=JSON.parse(readFileSync(0,'utf8'))
      const rules=Array.from({length:9999}, (_,i)=>reference(i+2))
      const answers=samples.map(([N,D])=>assess(N,reference(N),D))
      const actions=paths.map(([N,...counts])=>decide(N,reference(N),...counts))
      console.log(JSON.stringify({rules,answers,actions}))
    """
    samples = [(size, d) for size in SIZES for d in counts(size)]
    paths, expected = zip(*decisions())
    run = subprocess.run(['node', '--input-type=module', '-e', code],
                         input=json.dumps(dict(samples=samples, paths=paths)),
                         cwd=Path(__file__).resolve().parent,
                         text=True, check=True, stdout=subprocess.PIPE, timeout=60)
    data = json.loads(run.stdout)
    audit_recognized(range(2, 10001), data['rules'])
    for path, action, got in zip(paths, expected, data['actions'], strict=True):
        require(action == got, f'Wrong decision at {path}')
    for (size, d), answer in zip(samples, data['answers'], strict=True):
        audit_case(size, d, answer)

    # Swapping adjacent classes must fail at both breakpoints. Also check
    # that an altered probability is detected even when the rule is intact.
    controls = [(audit_recognized, ([n], [preset(n-1)])) for n in (501, 3201)]
    controls.append((audit_case, (100, 5, {**data['answers'][5], 'accept': '1/1'})))
    for check, args in controls:
        try:
            check(*args)
        except ValueError:
            continue
        raise AssertionError('Damaged control escaped detection')

    examples = []
    for size in SIZES:
        d = size // 20
        a, b, avg = fractions(size, d)
        examples.append(dict(N=size, D=d, accept=f'{float(a):.9f}',
                             continuation=f'{float(b):.9f}', asn=f'{float(avg):.9f}'))
    print(json.dumps(dict(source='01976L0211-20190726 Annex II 2.2.1', rules=len(RULES),
                          sizes_checked=len(data['rules']), cases=len(samples),
                          decisions=len(paths), corrupted_controls=len(controls),
                          hypothetical_counts=examples),
                     indent=2))


if __name__ == '__main__':
    main()
