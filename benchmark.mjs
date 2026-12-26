import assert from 'node:assert/strict'
import {solve,endpoints,assess} from './engine.mjs'
import {specFor,format,under,curves,audit} from './model.mjs'
const seed=623013
let state=seed
const pick=limit=>Math.floor(((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)*limit)
function spec([N,G,B,cap,alpha=500,beta=1000]){return {N,G,B,alpha,beta,cap}}
function stress(){
  const inputs=[[100,1,10,60],[500,5,50,60],[3200,32,320,100],[3201,32,320,160],
    [10000,100,600,160],[10000,2000,3000,160],[10000,4000,5300,160],[10000,1,2,160],
    [10000,0,200,160],[10000,9800,9990,160],[10000,900,2100,160,100,100],[10000,5000,5100,160,4500,4500]]
  const results=[]
  for(const s of inputs.map(spec)){
    const start=performance.now(),result=audit(s),solved=performance.now()
    const series=curves(result),end=performance.now()
    const row={s,plan:result.plans.best?.plan??null,...result.stats,profiles:Object.keys(series).length,
      solveMs:+(solved-start).toFixed(3),totalMs:+(end-start).toFixed(3),peakKiB:process.resourceUsage().maxRSS}
    results.push(row)
    if(row.totalMs>=10000||row.peakKiB>=393216) console.error('Budget exceeded',row)
  }
  console.log(JSON.stringify({env:[process.version,process.platform,process.arch],results},null,2))
  assert(results.every(r=>r.totalMs<10000&&r.peakKiB<393216))
}
const less=(q,r)=>{
  const [a,b]=q.split('/').map(BigInt),[c,d]=r.split('/').map(BigInt)
  return a*d<c*b
}
function trial(){
  const specs=['incoming','edge','narrow','limited'].map(specFor)
  for(let i=0;i<76;i++){
    const N=[80,100,160,240,500,1000][pick(6)],G=pick(Math.floor(.1*N)+1)
    const B=G+1+pick(Math.floor(.27*N))
    specs.push(spec([N,G,B,30+pick(41),[100,500,1000,1500][pick(4)],[200,500,1000,2000][pick(4)]]))
  }
  assert.equal(new Set(specs.map(s=>JSON.stringify(s))).size,specs.length)
  const counts={},panels=[],elapsed={full:[],proxy:[]}
  for(const [i,s] of specs.entries()){
    const out={}
    for(const method of i%2?['full','proxy']:['proxy','full']){
      const start=performance.now()
      out[method]=method==='full'?solve(s):endpoints(s)
      const ms=performance.now()-start
      elapsed[method].push(ms)
      assert(ms<10000)
    }
    const {best,single,equal}=out.full,proxy=out.proxy
    assert.equal(Boolean(proxy),Boolean(best))
    const measures={}
    for(const [key,r] of Object.entries({best,single,equal,proxy})){
      const c=counts[key]??(counts[key]={feasible:0,strictlyWorse:0,tie:0})
      measures[key]=null
      if(!r) continue
      assert(best&&under(r.producer,s.alpha)&&under(r.consumer,s.beta))
      assert(r.plan.n+r.plan.m<=s.cap&&!less(r.peak,best.peak))
      c.feasible++
      if(less(best.peak,r.peak)) c.strictlyWorse++
      else c.tie++
      const atEnds=[s.G,s.B].map(d=>assess(s.N,r.plan,d).asn)
      const ends=less(...atEnds)?atEnds[1]:atEnds[0]
      measures[key]={plan:r.plan,peak:format(r.peak,9),at:r.at,endpoints:format(ends,9)}
    }
    panels.push({s,...measures})
  }
  const timing={}
  for(const [key,v] of Object.entries(elapsed)){
    v.sort((a,b)=>a-b)
    timing[key]={medianMs:(v[39]+v[40])/2,maxMs:v.at(-1)}
  }
  console.log(JSON.stringify({seed,counts,panels},null,2))
  console.error(JSON.stringify({node:process.version,timing},null,2))
}
if(process.argv[2]==='--stress') stress()
else trial()
