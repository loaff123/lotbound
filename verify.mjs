import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {
  validate, validatePlan, assess, evaluator, reference, decide, describe, solve, endpoints, trace
} from './engine.mjs'
import {
  parse, csv, presets, specFor, fixed, format, under, fits, audit, profile, curves, summary, files
} from './model.mjs'

const incoming = specFor('incoming')
const single = {n:1,m:0,l:1,u:0,c:0}
const double = {n:26,m:14,l:1,u:1,c:1}
const exact = {N:4,G:1,B:3,alpha:2500,beta:2500,cap:1}
const read = name => readFileSync(new URL('./examples/'+name+'.csv',import.meta.url),'utf8')
const parts = q => q.split('/').map(BigInt)
function compare(q,r){
  const [a,b] = parts(q), [c,d] = parts(r)
  return a*d-b*c
}

test('contract includes extreme counts, caps and risk limits',()=>{
  validate({N:2,G:0,B:2,alpha:0,beta:0,cap:2})
  validate({N:10000,G:9999,B:10000,alpha:4999,beta:4999,cap:160})
  for(const patch of [
    {N:1},{N:10001},{G:-1},{B:501},{G:50},{B:1},{alpha:5000},{beta:-1},
    {cap:0},{cap:161},{N:50,cap:51},{G:1.5},{B:'50'},{cap:Infinity},
    {alpha:NaN},{beta:null},{cap:true},{extra:1}
  ]) assert.throws(()=>solve({...incoming,...patch}))
  for(const s of [null,[],{},'']) assert.throws(()=>validate(s))
})

test('canonical CSV, optional BOM and CRLF, strict column and integer grammar',()=>{
  const text=csv(incoming)
  assert.deepEqual(parse('\uFEFF'+text.replaceAll('\n','\r\n')),incoming)
  assert.deepEqual(parse(text.trimEnd()),incoming)
  for(const broken of [
    '', text+'\n', text+text, text.replace('G,B','B,G'),
    text.replace(',60\n','\n'), text.replace('60\n','60,1\n'),
    ...['-5','+5','05',' 5','5 ','5.0','5e0','0x5','"5"','=5','５','5\0','']
      .map(x=>text.replace(',5,',','+x+','))
  ]) assert.throws(()=>parse(broken))
})

test('sample sizes, continuation window and cumulative thresholds must agree',()=>{
  validatePlan(40,double)
  for(const patch of [
    {n:0},{m:-1},{n:150},{l:-1},{l:2},{u:27},{c:0},{c:15},{u:1.5},{m:'14'},{extra:0}
  ]) assert.throws(()=>validatePlan(500,{...double,...patch}))
  assert.throws(()=>validatePlan(39,double))
  for(const patch of [{c:1},{l:0},{u:1},{c:-1}])
    assert.throws(()=>validatePlan(2,{...single,...patch}))
  for(const d of [-1,41,0.3,NaN,'0',null]) assert.throws(()=>assess(40,double,d))
})

test('cumulative second-stage decision and no follow-up after an early stop',()=>{
  const p=reference(501)
  assert.deepEqual(p,{n:50,m:50,l:3,u:4,c:6})
  for(const [x,action] of [[2,'accept'],[3,'continue'],[4,'continue'],[5,'reject']])
    assert.equal(decide(501,p,x),action)
  assert.equal(decide(501,p,4,2),'accept')
  assert.equal(decide(501,p,4,3),'reject')
  for(const values of [[2,0],[5,0],[-1],[51],[3,-1],[3,51],[3,0.1],[3,null]])
    assert.throws(()=>decide(501,p,...values))
  assert.equal(decide(4,single,0),'accept')
  assert.equal(decide(4,single,1),'reject')
  assert.throws(()=>decide(4,single,1,0))
})

test('without replacement, a second draw from a pair can be certain',()=>{
  const p={n:1,m:1,l:0,u:0,c:0}
  assert.deepEqual(assess(2,p,1),{accept:'0/1',continue:'1/2',asn:'3/2'})
  assert.deepEqual(assess(2,p,0),{accept:'1/1',continue:'1/1',asn:'2/1'})
  assert.deepEqual(assess(2,p,2),{accept:'0/1',continue:'0/1',asn:'1/1'})
})

test('reusable evaluator keeps a snapshot of the plan',()=>{
  const plan={...double}
  const at=evaluator(500,plan)
  plan.l=0
  plan.m=2
  assert.deepEqual(at(18),assess(500,double,18))
  assert.deepEqual(at(0),assess(500,double,0))
})

test('round half up for display, compare risks with unrounded integers',()=>{
  assert.equal(fixed(9995n,10000n,3),'1.000')
  assert.equal(fixed(1n,2n,0),'1')
  assert.equal(format('1/40',3,100),'2.500')
  const q='500000000000000001/10000000000000000000'
  assert.equal(format(q,6,100),'5.000000')
  assert(!under(q,500))
  assert(under('1/20',500))
  assert(under('0/1',0))
})

test('a single draw can hit both risk constraints exactly',()=>{
  const {best,equal}=solve(exact)
  assert.deepEqual(best,{plan:single,producer:'1/4',consumer:'1/4',peak:'1/1',at:0})
  assert.equal(equal,null)
  for(const name of ['alpha','beta']){
    const tighter={...exact,[name]:2499}
    assert(!fits(tighter,best))
    assert.equal(solve(tighter).best,null)
  }
})

test('a feasible randomized boundary does not guarantee a deterministic plan',()=>{
  const s={...exact,N:3,G:0,B:1,cap:2}
  // At two draws accept a clean pair with probability 3/4. This randomized
  // test hits both limits, but no binary decision on the pair can do so.
  const r=solve(s)
  assert.equal(r.lower,2)
  assert.equal(r.best,null)
  assert.equal(r.single,null)
  assert.equal(r.equal,null)
})

test('equal peaks and totals prefer the smaller first stage',()=>{
  const s={N:2,G:0,B:1,alpha:0,beta:0,cap:2}
  const r=solve(s)
  assert.deepEqual(r.best.plan,{n:1,m:1,l:0,u:0,c:0})
  assert.equal(r.best.peak,r.single.peak)
  assert.equal(r.best.peak,'2/1')
  assert.deepEqual(r.equal,r.best)
})

test('first peak on flat maxima, including interior and one-sided windows',()=>{
  const s={N:3,G:1,B:2,alpha:0,beta:0,cap:3}
  const w=solve(s).best
  assert.equal(w.peak,'8/3')
  assert.equal(w.at,1)
  assert.equal(assess(s.N,w.plan,2).asn,w.peak)
  const t={...s,N:13}
  assert.equal(describe(t,{n:3,m:4,l:0,u:3,c:3}).at,0)
  assert.equal(describe(t,{n:3,m:3,l:2,u:3,c:4}).at,12)
  assert.equal(describe(t,single).at,0)
})

test('incoming minimax winner, workload comparators and out-of-contract reference',()=>{
  const result=audit(incoming)
  const {best,single,equal,reference:ref}=result.plans
  assert.deepEqual(best.plan,double)
  assert.equal(best.at,19)
  assert.equal(best.peak,best.peakPoint.asn)
  assert.equal(format(best.peak,6),'31.393726')
  assert.equal(single.plan.n,37)
  assert.equal(equal.plan.n,equal.plan.m)
  assert(compare(best.peak,single.peak)<0n && compare(single.peak,equal.peak)<0n)
  assert.equal(ref.meets,false)
  assert(!under(ref.consumer,incoming.beta))
  assert(!fits({...incoming,cap:39},best))
  assert.equal(summary(result).plans.best.consumerPct,'9.885661')
})

test('endpoint optimisation saves at the anchors but loses in the interior',()=>{
  const s=incoming, full=solve(s).best, proxy=endpoints(s)
  function anchorMax(r){
    const a=assess(s.N,r.plan,s.G).asn, b=assess(s.N,r.plan,s.B).asn
    return compare(a,b)>0n?a:b
  }
  assert(fits(s,proxy))
  assert(compare(anchorMax(proxy),anchorMax(full))<0n)
  assert(compare(proxy.peak,full.peak)>0n)
  assert(s.G<proxy.at && proxy.at<s.B)
  assert.equal(assess(s.N,proxy.plan,proxy.at).asn,proxy.peak)
})

test('all bundled inputs agree with the presets and audited risk bounds',()=>{
  for(const name of Object.keys(presets)){
    const s=specFor(name)
    assert.equal(read(name),csv(s))
    const {plans,lower}=audit(s)
    for(const [id,r] of Object.entries(plans)){
      if(!r||id==='reference') continue
      assert(fits(s,r))
      assert(lower!==null && r.plan.n+r.plan.m>=lower)
      assert(compare(plans.best.peak,r.peak)<=0n)
      assert.equal(r.peakPoint.asn,r.peak)
    }
    if(name==='limited'){
      assert.equal(plans.best,null)
      assert.equal(plans.reference.meets,false)
    }else assert(plans.best)
    if(name==='narrow') assert.equal(plans.single,null)
  }
})

function matchRatio(num,den,q){
  const [a,b]=parts(q)
  assert(b>0n && den>0n)
  assert.equal(num*b,den*a)
}
for(const [N,p] of [
  [7,single],[43,{n:5,m:9,l:0,u:3,c:6}],[57,{n:4,m:5,l:2,u:4,c:5}],
  [100,reference(100)],[240,{n:73,m:87,l:22,u:43,c:58}],[10000,reference(10000)]
]){
  test('exact forward differences equal direct probabilities at N='+N,()=>{
    const r=describe({...incoming,N,G:0,B:N,cap:Math.min(N,160)},p)
    const direct=evaluator(N,p)
    let count=0, largest=-1n, firstPeak=0, last=null
    for(const {D,pass,total,again,first,work} of trace(N,p)){
      assert.equal(count++,D)
      assert(pass>=0n && pass<=total && (last===null||pass<=last))
      assert.equal(work,BigInt(p.n)*first+BigInt(p.m)*again)
      last=pass
      if(work>largest){largest=work;firstPeak=D}
      if(N>500 && D%173 && ![1,p.n+p.m,r.at,N-1,N].includes(D)) continue
      const q=direct(D)
      matchRatio(pass,total,q.accept)
      matchRatio(again,first,q.continue)
      matchRatio(work,first,q.asn)
    }
    assert.equal(count,N+1)
    assert.equal(firstPeak,r.at)
    assert.equal(direct(firstPeak).asn,r.peak)
  })
}

test('profiles include every composition and flag corrupted peak witnesses',()=>{
  const r=audit(incoming), p=r.plans.best
  const series=curves(r)
  for(const [id,v] of Object.entries(series)){
    assert.equal(v.length,501)
    const plan=r.plans[id]
    for(const d of [0,5,plan.at,50,499,500]){
      const q=assess(500,plan.plan,d)
      assert.deepEqual(v[d],[format(q.accept,12),format(q.continue,12),format(q.asn,9)])
    }
  }
  assert.deepEqual(profile(500,null),[])
  assert.throws(()=>profile(500,{...p,at:p.at+1}),/Peak/)
  assert.throws(()=>profile(500,{...p,peak:'1/1'}),/Peak/)
})

test('exports handle a missing reference and infeasibility without fallback',()=>{
  const out=files(audit(exact))
  assert.equal(JSON.parse(out['audit.json']).plans.reference,null)
  assert.equal(out['profiles.csv'].trimEnd().split('\n').length,1+2*(exact.N+1))
  assert.doesNotMatch(out['worksheet.txt'],/more from the remainder/)
  const blocked=files(audit(specFor('limited')))
  assert.match(blocked['worksheet.txt'],/No feasible/)
  assert.doesNotMatch(blocked['worksheet.txt'],/Record first count/)
  assert.doesNotMatch(blocked['profiles.csv'],/^best,/m)
})
