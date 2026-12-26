import {validate,solve,describe,reference,trace,assess} from './engine.mjs'
export const header='N,G,B,alpha,beta,cap'
export const fields=header.split(',')
export const presets={
  incoming:[500,5,50,500,1000,60],
  edge:[501,5,50,500,1000,100],
  narrow:[500,5,40,500,1000,60],
  limited:[500,5,50,500,1000,35],
  large:[10000,100,600,500,1000,160]
}
export function parse(text){
  const lines=text.replace(/^\uFEFF/,'').replaceAll('\r\n','\n').split('\n')
  if(lines.at(-1)==='') lines.pop()
  if(lines.length!==2||lines[0]!==header) throw Error('Two rows / 两行 CSV · '+header)
  const values=lines[1].split(',')
  if(values.length!==6||values.some(s=>! /^(0|[1-9][0-9]{0,4})$/.test(s))) throw Error('Six whole numbers / 请填写六个非负整数')
  const s=Object.fromEntries(fields.map((k,i)=>[k,Number(values[i])]))
  validate(s)
  return s
}
export const specFor=id=>parse(header+'\n'+presets[id].join(','))
export const csv=s=>header+'\n'+fields.map(k=>s[k]).join(',')+'\n'
export function fixed(num,den,places){
  const k=(num*2n*10n**BigInt(places)+den)/(den*2n)
  const s=k.toString().padStart(places+1,'0')
  return places?s.slice(0,-places)+'.'+s.slice(-places):s
}
export function format(q,places=3,factor=1){
  const [a,b]=q.split('/').map(BigInt)
  return fixed(a*BigInt(factor),b,places)
}
export function under(q,limit){
  const [a,b]=q.split('/').map(BigInt)
  return a*10000n<=b*BigInt(limit)
}
export function fits(s,r){
  return r.plan.n+r.plan.m<=s.cap&&under(r.producer,s.alpha)&&under(r.consumer,s.beta)
}
export function audit(s){
  const {best,single,equal,lower,stats}=solve(s)
  const ref=reference(s.N)
  const plans={best,single,equal,reference:ref?describe(s,ref):null}
  for(const [k,r] of Object.entries(plans)) if(r){
    r.meets= fits(s,r)
    if(k!=='reference'&&!r.meets) throw Error('Risk or cap violated')
    r.peakPoint=assess(s.N,r.plan,r.at)
  }
  return {version:1,spec:s,plans,lower,stats}
}
export const summary=({spec,plans,lower})=>({spec,lower,plans:Object.fromEntries(Object.entries(plans).map(([k,r])=>[k,r&&{
  ...r.plan,producerPct:format(r.producer,6,100),consumerPct:format(r.consumer,6,100),
  maxMean:format(r.peak,6),at:r.at,meets:r.meets
}]))})
export function profile(N,r){
  if(!r) return []
  const points=[]
  let max=-1n,at=0
  for(const {D,pass,total,again,first,work} of trace(N,r.plan)){
    points.push([fixed(pass,total,12),fixed(again,first,12),fixed(work,first,9)])
    if(work>max){max=work;at=D}
  }
  if(at!==r.at||points[at][2]!==format(r.peak,9)) throw Error('Peak mismatch')
  return points
}
export function curves({spec,plans}){
  const out={},seen=new Map()
  for(const [id,r] of Object.entries(plans)){
    if(!r) continue
    const key=JSON.stringify(r.plan)
    if(!seen.has(key)) seen.set(key,profile(spec.N,r))
    out[id]=seen.get(key)
  }
  return out
}
function card({spec:s,plans:{best:r}}){
  const lines=['LotBound | Internal inspection worksheet',
    'Not a compliance determination. Use only with agreed risk limits and a uniform random order.',
    'Count nonconforming units once each. Inspect full stages without replacement.',
    csv(s).trim(),'alpha and beta are basis points.']
  if(!r) lines.push('No feasible plan in this family. Do not use the reference as a fallback.')
  else{
    const {n,m,l,u,c}=r.plan
    lines.push('Draw '+n+' units. Record first count x = ______')
    if(l>0) lines.push('x <= '+(l-1)+' : accept')
    if(u<n) lines.push('x >= '+(u+1)+' : reject')
    if(m) lines.push(l+' <= x <= '+u+' : draw '+m+' more from the remainder. Record y = ______',
      'Accept if x + y <= '+c+'. Otherwise reject.')
    lines.push('Maximum units '+(n+m)+'. Peak mean '+format(r.peak)+' at '+r.at+' nonconforming units.',
      'Decision ____________  Lot ____________  Date ____________')
  }
  return lines.join('\n')+'\n'
}
export function files(result,points=curves(result)){
  const rows=['plan,D,accept_probability,continue_probability,mean_units']
  for(const [id,series] of Object.entries(points)) series.forEach((v,i)=>rows.push([id,i,...v].join(',')))
  return {'spec.csv':csv(result.spec),'audit.json':JSON.stringify(result,null,2)+'\n',
    'profiles.csv':rows.join('\n')+'\n','worksheet.txt':card(result)}
}
