import {assess,decide} from './engine.mjs'
import {fields,header,presets,specFor,format,files,under} from './model.mjs'
import {draw} from './plot.mjs'
const $=id=>document.getElementById(id)
const put=(id,text)=>$(id).textContent=text
function el(tag,text='',cls=''){
  const item=document.createElement(tag)
  item.textContent=text
  item.className=cls
  return item
}
let generation=0,zh=false,active=null,worker,mode=2,stage='busy',problem='',saved=specFor('incoming')
let id='incoming',marked=new Set()
const t=(en,cn)=>zh?cn:en
const words=Array.from(document.querySelectorAll('[data-zh]'),v=>[v,v.textContent])
const labels=()=>({best:t('Optimised','最优方案'),single:t('One draw','单次抽检'),equal:t('Equal draws','两次等量'),reference:t('EU count rule','欧盟计数规则')})
const presetLabels=()=>[t('Incoming lot · 500','来料抽检 · 500'),t('Rule change · 501','规则切换 · 501'),t('No single plan','单次不可行'),t('Tight cap','上限不足'),t('Large lot · 10000','大批量 · 10000')]
function options(){
  $('case').replaceChildren(...Object.keys(presets).map((k,i)=>new Option(presetLabels()[i],k)))
  if(id==='file') $('case').add(new Option(t('Imported','已导入'),'file'))
  $('case').value=id
}
function display(s){
  for(const key of fields) $(key).value=['alpha','beta'].includes(key)?s[key]/100:s[key]
}
function text(){
  const nums=fields.map(k=>{
    const v=$(k).value
    if(k!=='alpha'&&k!=='beta') return v
    if(!/^(0|[1-9]\d?)(\.\d{1,2})?$/.test(v)) throw Error(t('Enter percentages with up to two decimals.','百分比最多两位小数。'))
    const [whole,frac='']=v.split('.')
    const risk=Number(whole)*100+Number(frac.padEnd(2,'0'))
    if(risk>4999) throw Error(t('Enter 0–49.99% (0–4999 basis points).','请输入 0 至 49.99%（0 至 4999 基点）。'))
    return String(risk)
  })
  return header+'\n'+nums.join(',')
}
function state(s,error=''){
  stage=s;problem=error
  const best=active?.result.plans.best
  $('feedback').hidden=Boolean(best)
  $('feedback').classList.toggle('warn',s==='error'||s==='ready'&&!best)
  put('feedback',s==='error'?error:s==='busy'?t('Searching feasible plans…','正在搜索可行方案…'):
    s==='edit'?t('Limits changed. Optimise again to recalculate.','条件已变更，请重新优化。'):
    t('No feasible plan within this cap. Increase the cap or review the two risk limits. The historical rule is for comparison only.',
      '在当前上限下没有可行方案。可提高上限或重新评估风险。历史规则仅作对照。'))
  $('apply').disabled=s==='busy'
  $('analysis').hidden=!active
  $('plan').hidden=!best
  put('sheet',best?t('Worksheet TXT','工作单 TXT'):t('Refusal TXT','不可行说明 TXT'))
}
function cancel(){
  generation++;active=null
}
function start(file){
  cancel()
  state('busy')
  try{
    const payload=file?{file}:{text:text()}
    const job=worker??=new Worker('./worker.mjs',{type:'module'})
    job.onmessage=({data})=>{
      if(worker!==job||data.job!==generation) return
      cancel()
      if(data.error){state('error',data.error);return}
      active=data
      if(file){saved=data.result.spec;id='file';options();display(saved)}
      const p=active.result.plans.best
      $('full').checked=false;mode=2
      $('D').value=0
      $('D').max=active.result.spec.N
      $('D').value=p?.at??active.result.plans.reference?.at??0
      marked=new Set(p?.plan.m?Array.from({length:p.plan.l},(_,i)=>i):[])
      $('x').value=marked.size;$('y').value=''
      state('ready');render()
    }
    job.onerror=()=>{if(worker===job){worker=null;cancel();state('error',t('Worker failed. Reload.','计算失败，请刷新页面。'))}}
    job.postMessage({...payload,job:generation})
  }catch(e){cancel();state('error',e.message)}
}
function rule(p){
  const {n,m,l,u,c}=p
  if(!m) return t('Accept at most '+c+' defectives. Otherwise reject.','不合格数不超过 '+c+' 则接收，否则拒收。')
  const s=[]
  if(l) s.push(t('Accept ≤ '+(l-1),'接收 ≤ '+(l-1)))
  s.push(t('Draw '+m+' more at ','追加 '+m+' 件，当首检为 ')+(l===u?l:l+'–'+u))
  if(u<n) s.push(t('Reject ≥ ','拒收 ≥ ')+(u+1))
  s.push(t('After both draws accept ≤ '+c+' total, else reject.','两次合计 ≤ '+c+' 则接收，否则拒收。'))
  return s.join(' · ')
}
function percent(value,digits){
  const label=format(value,digits,100)
  if(value!=='0/1'&&Number(label)===0) return '<'+(1/10**digits).toFixed(digits)+'%'
  if(value!=='1/1'&&Number(label)===100) return '>'+(100-1/10**digits).toFixed(digits)+'%'
  return label+'%'
}
function render(){
  const {spec:s,plans}=active.result,r=plans.best
  if(r){
    const {n,m,l,u}=r.plan
    put('serial','N = '+s.N+'  ·  G = '+s.G+'  ·  B = '+s.B)
    const trigger=l===u?l:l+'–'+u
    put('hero',m?t('Inspect '+n+'. Add '+m+' only for '+trigger+' defective'+(trigger===1?' unit.':' units.'),
      '先抽 '+n+' 件。发现 '+trigger+' 件不合格时，再抽 '+m+' 件。'):t('Inspect '+n+' units once.','一次抽检 '+n+' 件。'))
    const details=[[t('Peak mean','最坏平均值'),format(r.peak,2)],[t('Hard maximum','单批最多'),n+m],
      [t('Reject good','误拒风险'),percent(r.producer,2)],[t('Accept bad','误收风险'),percent(r.consumer,2)]]
    $('metrics').replaceChildren(...details.map(([name,value])=>{
      const d=el('div');d.append(el('span',name),el('b',value));return d
    }))
    const one=plans.single?.plan.n
    const pct=one?(100*(1-Number(format(r.peak,9))/one)).toFixed(1):0
    put('trade',!one?t('No single draw meets these limits.','没有满足条件的单次方案。'):!m?t('One draw minimises peak average workload.','单次方案使最坏平均抽检量最小。'):
      t('Peak mean reduction vs checking '+one+' once: '+pct+'%. Keep capacity for '+(n+m)+' units.',
        '与单次抽 '+one+' 件相比，最坏平均抽检量降低 '+pct+'%。单批仍须为 '+(n+m)+' 件预留能力。'))
    $('x').max=n;$('y').max=m
    put('instruction',rule(r.plan))
    put('secondLabel',t('Additional defectives in '+m+' more','追加 '+m+' 件中的不合格数'))
    tray();judge()
  }
  compare();plot()
}
function tray(){
  const {n}=active.result.plans.best.plan
  const boxes=[]
  for(let i=0;i<n;i++){
    const b=el('button',marked.has(i)?'×':'✓')
    b.setAttribute('aria-label',t('Defective unit ','不合格件 ')+(i+1))
    b.setAttribute('aria-pressed',marked.has(i))
    b.tabIndex=i===0?0:-1
    b.onclick=()=>{
      if(marked.has(i)) marked.delete(i)
      else marked.add(i)
      b.textContent=marked.has(i)?'×':'✓'
      b.setAttribute('aria-pressed',marked.has(i))
      $('x').value=marked.size;$('y').value='';judge()
    }
    b.onkeydown=e=>{
      const delta={ArrowRight:1,ArrowLeft:-1,Home:-i,End:n-i-1}[e.key]
      if(delta===undefined) return
      e.preventDefault()
      const next=boxes[(i+delta+n)%n]
      b.tabIndex=-1;next.tabIndex=0;next.focus()
    }
    boxes.push(b)
  }
  $('tray').replaceChildren(...boxes)
}
function count(id){
  const e=$(id)
  if(!/^(0|[1-9]\d{0,2})$/.test(e.value)||Number(e.value)>Number(e.max)) throw Error(t('Enter a count from 0 to ','件数范围为 0 至 ')+e.max)
  return Number(e.value)
}
function judge(){
  const {spec,plans}=active.result,p=plans.best.plan
  let output,cls=''
  $('second').hidden=true
  try{
    const x=count('x'),first=decide(spec.N,p,x)
    let action=first
    if(first==='continue'){
      $('second').hidden=false
      if($('y').value!=='') action=decide(spec.N,p,x,count('y'))
    }
    cls=action
    output=action==='continue'?t('Continue · Draw '+p.m+' more. Enter the second count.','追加抽检 '+p.m+' 件，填写第二次不合格件数。'):
      (action==='accept'?t('Accept','接收'):t('Reject','拒收'))+t(' · Units checked: ',' · 已检查件数 ')+(p.n+(first==='continue'?p.m:0))
  }catch(e){output=e.message;cls='reject';if($('y').value!=='') $('second').hidden=false}
  put('decision',output);$('decision').className=cls
}
function compare(){
  const {spec:s,plans}=active.result
  const titles=[t('Plan','方案'),t('Draws','抽检件数'),t('Peak mean','最坏平均值'),t('Reject good','误拒'),t('Accept bad','误收'),t('Within limits','符合条件')]
  const rows=[el('div','','matrixhead')]
  rows[0].append(...titles.map(v=>el('span',v)))
  $('fractions').replaceChildren()
  for(const [id,r] of Object.entries(plans)){
    const name=labels()[id]
    const row=el('div','',id==='best'?'best':'')
    row.append(el('strong',name))
    if(r){
      const p=r.plan
      const vals=[p.n+(p.m?' + '+p.m:''),format(r.peak),percent(r.producer,4),percent(r.consumer,4),r.meets?t('Yes','是'):t('No','否')]
      const red=[p.n+p.m>s.cap,false,!under(r.producer,s.alpha),!under(r.consumer,s.beta),!r.meets]
      vals.forEach((v,i)=>{
        const d=el('span',v,red[i]?'red':'')
        d.prepend(el('small',titles[i+1]));row.append(d)
      })
      $('fractions').append(el('h3',name+' · '+p.n),el('p',rule(p)),el('p',titles[2]+' (D = '+r.at+') '+r.peak),el('p',titles[3]+' '+r.producer),el('p',titles[4]+' '+r.consumer))
    }else row.append(el('span',id==='reference'?t('Outside scope','范围外'):t('Infeasible','不可行'),'missing'))
    rows.push(row)
  }
  $('matrix').replaceChildren(...rows)
}
function plot(){
  if(!active) return
  const {spec:s,plans}=active.result,points=active.points
  $('chartBox').hidden=!Object.keys(points).length
  if($('chartBox').hidden) return
  put('plotTitle',mode?t('Expected units inspected','平均抽检量'):t('Probability of acceptance','接收概率'))
  $('work').setAttribute('aria-pressed',mode===2);$('oc').setAttribute('aria-pressed',mode===0)
  const r=plans.best
  const extent=Math.min(s.N,Math.max(10,Math.ceil(1.6*s.B),...Object.values(plans).filter(Boolean).map(v=>v.at+1)))
  $('D').max=$('full').checked?s.N:extent
  if(Number($('D').value)>Number($('D').max)) $('D').value=r?.at??0
  const d=Number($('D').value)
  put('cursor',d+' / '+s.N)
  put('peak',(r?t('Peak mean at '+r.at+' defectives. ','最坏平均抽检量出现在 '+r.at+' 件不合格时。'):'')+
    t('Horizontal axis shows defectives in the whole lot.','横轴表示整批不合格件数。'))
  const names=labels(),keys=Object.keys(points)
  $('legend').replaceChildren(...keys.map(k=>el('span',names[k],k)))
  $('readout').replaceChildren(...keys.map(k=>{
    const card=el('div'),v=assess(s.N,plans[k].plan,d)
    card.append(el('small',names[k]),el('b',mode?format(v.asn,3):percent(v.accept,3)),
      el('small',t('Second draw ','追加概率 ')+percent(v.continue,1)))
    return card
  }))
  draw($('graph'),points,plans,d,Number($('D').max),mode)
}
$('x').oninput=()=>{
  let x=0
  try{x=count('x')}catch{}
  marked=new Set(Array.from({length:x},(_,i)=>i))
  $('y').value='';tray();judge()
}
$('y').oninput=judge
$('clear').onclick=()=>{$('x').value=0;$('x').oninput()}
$('D').oninput=plot;$('full').onchange=plot
$('work').onclick=()=>{mode=2;plot()}
$('oc').onclick=()=>{mode=0;plot()}
new ResizeObserver(()=>plot()).observe($('graph'))
$('case').onchange=()=>{
  if($('case').value==='file') return
  id=$('case').value;saved=specFor(id);options();display(saved);start()
}
$('reset').onclick=()=>{display(saved);start()}
$('import').onclick=()=>$('file').click()
$('file').onchange=()=>{const f=$('file').files[0];$('file').value='';if(f)start(f)}
$('apply').onclick=()=>start()
for(const k of fields){
  $(k).inputMode=['alpha','beta'].includes(k)?'decimal':'numeric'
  $(k).maxLength=8
  $(k).oninput=()=>{cancel();state('edit')}
  $(k).onkeydown=e=>{if(e.key==='Enter') start()}
}
$('lang').onclick=()=>{
  zh=!zh
  document.documentElement.lang=t('en','zh-CN')
  document.title=t('LotBound · Inspection planner','LotBound · 抽检计划')
  $('lang').lang=t('zh-CN','en');put('lang',t('简体中文','English'))
  for(const [e,en] of words) e.textContent=t(en,e.dataset.zh)
  options();state(stage,problem)
  if(active)render()
}
for(const [k,name] of Object.entries({spec:'spec.csv',audit:'audit.json',profiles:'profiles.csv',sheet:'worksheet.txt'})){
  $(k).onclick=()=>{
    const link=el('a')
    link.href=URL.createObjectURL(new Blob([files(active.result,active.points)[name]],{type:'text/plain;charset=utf-8'}))
    link.download=name;link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),15000)
  }
}
options();display(saved);start()
