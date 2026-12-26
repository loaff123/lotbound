// All probabilities used in design and comparison are ratios of integers.
function integer(x,name,a,b){
  if(!Number.isSafeInteger(x)||x<a||x>b) throw Error(name+' ∈ ['+a+', '+b+']')
}
function fields(v,keys){
  if(!v||typeof v!=='object'||Array.isArray(v)||
    Object.keys(v).sort().join(' ')!==keys) throw Error('Expected fields / 字段 '+keys)
}
const lot=N=>integer(N,'N',2,10000)
export function validate(s){
  fields(s,'B G N alpha beta cap')
  const {N,G,B,alpha,beta,cap}=s
  lot(N);integer(G,'G',0,N-1);integer(B,'B',G+1,N)
  integer(alpha,'α',0,4999);integer(beta,'β',0,4999)
  integer(cap,'cap',1,Math.min(N,160))
}
export function validatePlan(N,p){
  lot(N);fields(p,'c l m n u')
  const {n,m,l,u,c}=p
  integer(n,'n',1,Math.min(160,N))
  integer(m,'m',0,Math.min(160,N)-n)
  if(m===0){
    integer(c,'c',0,n-1)
    integer(l,'l',c+1,c+1);integer(u,'u',c,c)
  }else{
    integer(l,'l',0,n);integer(u,'u',l,n)
    integer(c,'c',u,l+m-1)
  }
}
export function reference(N){
  lot(N)
  if(N<100) return null
  if(N<=500) return {n:30,m:30,l:2,u:2,c:4}
  if(N<=3200) return {n:50,m:50,l:3,u:4,c:6}
  return {n:80,m:80,l:4,u:6,c:8}
}
export function decide(N,p,x,y){
  validatePlan(N,p)
  const {n,m,l,u,c}=p
  integer(x,'x',0,n)
  if(x<l||x>u){
    if(y!==undefined) throw Error('Already decided / 首检已结束')
    return x<l?'accept':'reject'
  }
  if(y===undefined) return 'continue'
  integer(y,'y',0,m)
  return x+y<=c?'accept':'reject'
}
function ratio(n,d){
  if(d<=0n||n<0n) throw Error('Ratio')
  let a=n,b=d
  while(b) [a,b]=[b,a%b]
  return n/a+'/'+d/a
}
function chooseCache(){
  const rows=new Map()
  return (t,k)=>{
    if(k<0||k>t) return 0n
    k=Math.min(k,t-k)
    let v=rows.get(t)
    if(!v){v=[1n];rows.set(t,v)}
    for(let j=v.length;j<=k;j++) v.push(v[j-1]*BigInt(t-j+1)/BigInt(j))
    return v[k]
  }
}
function mass(C,N,D,n,x){
  return C(D,x)*C(N-D,n-x)
}
function sum(C,N,D,n,a,b){
  let w=0n
  for(let i=Math.max(a,n+D-N);i<=Math.min(b,n,D);i++) w+=mass(C,N,D,n,i)
  return w
}
// Compute both stages conditional on the observed first count. No replacement.
function counts(C,N,{n,m,l,u,c},D){
  const a=C(N,n),b=C(N-n,m)
  let accept=sum(C,N,D,n,0,l-1)*b,again=0n
  for(let x=Math.max(l,n+D-N);x<=Math.min(u,D);x++){
    const w=mass(C,N,D,n,x)
    again+=w
    accept+=w*sum(C,N-n,D-x,m,0,c-x)
  }
  return {accept,again,a,b}
}
function point(C,N,p,D){
  const {n,m}=p,{accept,again,a,b}=counts(C,N,p,D)
  return {accept:ratio(accept,a*b),continue:ratio(again,a),asn:ratio(BigInt(n)*a+BigInt(m)*again,a)}
}
export function evaluator(N,p){
  validatePlan(N,p)
  const plan={...p},C=chooseCache()
  return D=>{integer(D,'D',0,N);return point(C,N,plan,D)}
}
export const assess=(N,p,D)=>evaluator(N,p)(D)

// Turn one random good unit into a defective one. The change in continuation
// probability has the sign of mass(l-1) minus mass(u) on the other n-1 draws.
// The ratio is monotone. Restrict the left support to avoid a leading plateau.
function peak(C,N,n,l,u){
  if(l>u) return {at:0,w:0n}
  let lo=0
  if(l){
    let hi=N-n+l
    lo=l-1
    while(lo<hi){
      const d=(lo+hi)>>1
      if(mass(C,N-1,d,n-1,l-1)>mass(C,N-1,d,n-1,u)) lo=d+1
      else hi=d
    }
  }
  return {at:lo,w:sum(C,N,lo,n,l,u)}
}
export function describe(s,p){
  validate(s);validatePlan(s.N,p)
  const {N,G,B}=s,{n,m,l,u}=p,C=chooseCache(),a=C(N,n)
  const {at,w}=peak(C,N,n,l,u)
  const [x,y]=point(C,N,p,G).accept.split('/').map(BigInt)
  return {plan:{...p},producer:ratio(y-x,y),consumer:point(C,N,p,B).accept,
    peak:ratio(BigInt(n)*a+BigInt(m)*w,a),at}
}
function prefix(C,N,D,n){
  const cdf=[0n]
  for(let x=0;x<=n;x++) cdf.push(cdf[x]+mass(C,N,D,n,x))
  return cdf
}
const scale=10000n
function stages(C,s){
  const {N,G,B,cap}=s
  const rows=[null]
  let lower=null,single=null
  for(let n=1;n<=cap;n++){
    const den=C(N,n),a=prefix(C,N,G,n),b=prefix(C,N,B,n)
    const min=(scale-BigInt(s.alpha))*den,max=BigInt(s.beta)*den
    let u=0,l=n
    while(a[u+1]*scale<min) u++
    while(b[l]*scale>max) l--
    // A randomized boundary test on the complete sample gives a lower bound
    // even if a deterministic fixed test cannot attain these two risks.
    if(lower===null && b[u]*scale<=max &&
       (b[u+1]-b[u])*(min-scale*a[u])<=(max-scale*b[u])*(a[u+1]-a[u])) lower=n
    if(single===null&&b[u+1]*scale<=max) single={n,m:0,l:u+1,u,c:u}
    rows.push({n,den,a,b,min,max,u,l})
  }
  return {rows,lower,single}
}
function candidate(p,den,w){
  return {p,num:BigInt(p.n)*den+BigInt(p.m)*w,den}
}
function better(t,r){
  if(!r) return true
  const diff=t.num*r.den-r.num*t.den
  if(diff) return diff<0n
  const a=t.p,b=r.p
  return (a.n+a.m-b.n-b.m||a.n-b.n||a.l-b.l||a.u-b.u||a.c-b.c)<0
}
// Cache conditional CDFs by first count. Rows grow only through the threshold
// queried. An impossible first count contributes zero, even with empty support.
function joint(C,N,n,m,D,f){
  const b=C(N-n,m),cache=[]
  return (l,u,c)=>{
    let score=f[l]*b
    for(let i=Math.max(l,n+D-N);i<=Math.min(u,D);i++){
      const row=cache[i]??(cache[i]=[0n])
      const top=Math.min(c-i,m,D-i)
      for(let j=row.length-1;j<=top;j++)
        row.push(row[j]+mass(C,N-n,D-i,m,j))
      score+=(f[i+1]-f[i])*row[top+1]
    }
    return scale*score
  }
}
// A given total cutoff often recurs in thousands of windows. Cache sums
// in both directions from the first-stage crossover for wide searches.
function indexed(C,N,n,m,D,f,anchor){
  const direct=joint(C,N,n,m,D,f),cols=[],base=scale*C(N-n,m)
  let calls=0
  return (l,u,c)=>{
    if(++calls<9||u-l<3) return direct(l,u,c)
    const v=cols[c]??(cols[c]={lo:anchor,hi:anchor,row:[]})
    const r=v.row
    r[anchor]=0n
    const term=i=>i>c?0n:direct(i,i,c)-base*f[i]
    while(v.lo>l){const i=--v.lo;r[i]=r[i+1]-term(i)}
    while(v.hi<=u){const i=v.hi++;r[i+1]=r[i]+term(i)}
    return base*f[l]+r[u+1]-r[l]
  }
}
function threshold(C,s,row,m,pivot){
  const {N,G,B}=s,{n,a,b,min,max}=row
  const den=C(N-n,m),needs=min*den,allows=max*den
  const good=indexed(C,N,n,m,G,a,row.l),bad=indexed(C,N,n,m,B,b,row.l)
  return (l,u)=>{
    let left=u,right=Math.min(l+m-1,Math.max(G,u))
    // Start near the unconstrained cutoff, expand only on the relevant side.
    let x=Math.min(right,Math.max(left,pivot))
    if(good(l,u,x)>=needs){
      right=x
      if(x>left&&good(l,u,x-1)<needs) left=x
    }else{
      if(x===right||bad(l,u,x+1)>allows) return -1
      left=x+1
      if(good(l,u,left)>=needs) return left
      if(left===right||good(l,u,right)<needs) return -1
    }
    while(left<right){
      const mid=(left+right)>>1
      if(good(l,u,mid)<needs) left=mid+1
      else right=mid
    }
    return bad(l,u,left)<=allows?left:-1
  }
}
// Likelihood bound. Even a plan allowed to observe all remaining draws in
// its continuation window must meet the weighted difference of the two risks.
// The most favourable rule there accepts through the full-sample cutoff k.
// Conditional on the total defect count, the first count has the same law
// under G and B. Contributions outside the window are fixed by early stops.
function possible(C,s,row,full){
  const {N,G,B}=s,{n,a,b,min,max}=row,m=full.n-n,k=full.u
  const g=full.a[k+1]-full.a[k],h=full.b[k+1]-full.b[k]
  if(!h) return ()=>true
  const den=C(N-n,m),target=(h*min-g*max)*den
  const good=joint(C,N,n,m,G,a),bad=joint(C,N,n,m,B,b)
  const corrections=[0n]
  for(let i=0;i<=n;i++){
    const x=i>k?scale*a[i]*den:good(i,i,k)
    const y=i>k?scale*b[i]*den:bad(i,i,k)
    corrections.push(corrections[i]+h*(x-scale*a[i]*den)-g*(y-scale*b[i]*den))
  }
  return (l,u)=>scale*den*(h*a[l]-g*b[l])+corrections[u+1]-corrections[l]>=target
}
export function solve(s){return search(s,false)}
// Ablation for the benchmark only. Score the two endpoints and ignore the middle.
export function endpoints(s){return search(s,true).best}
function search(s,proxy){
  validate(s)
  const {N,cap}=s,C=chooseCache(),{rows,lower,single}=stages(C,s)
  let best=single?candidate(single,1n,0n):null,equal=null
  const stats={windows:0,thresholds:0}
  if(lower!==null){
    // Search the equal-size comparator first. Its winner provides an incumbent.
    for(const symmetric of [true,false]){
      let win=symmetric?null:best
      for(let n=symmetric?Math.ceil(lower/2):1;n<cap;n++){
        if(symmetric&&n*2>cap||win&&BigInt(n)*win.den>win.num) break
        const row=rows[n],{den,a,b}=row,checks=[]
        let possibleWindow
        const floor=symmetric?n:Math.max(1,lower-n),limit=symmetric?n:cap-n
        for(let l=row.l;l>=0;l--){
          for(let u=Math.max(l,row.u);u<=n;u++){
            const first=Math.max(floor,u-l+1)
            if(first>limit) break
            const bound=x=>win&&(BigInt(n)*den+BigInt(first)*x)*win.den>win.num*den
            if(bound(a[u+1]-a[l])||bound(b[u+1]-b[l])) break
            if(n>10&&row.l>3){
              possibleWindow??=possible(C,s,row,rows[n+limit])
              if(!possibleWindow(l,n)) break
              if(!possibleWindow(l,u)) continue
            }
            const endpoints=[a[u+1]-a[l],b[u+1]-b[l]].reduce((x,y)=>x>y?x:y)
            const w=proxy||!win?endpoints:peak(C,N,n,l,u).w
            stats.windows++
            if(bound(w)) break
            for(let m=first;m<=limit;m++){
              if(!symmetric&&m===n) continue
              const p={n,m,l,u,c:u},t=candidate(p,den,w)
              if(!better(t,win)) break
              const test=checks[m]??(checks[m]=threshold(C,s,row,m,rows[n+m].u))
              stats.thresholds++
              p.c=test(l,u)
              if(p.c===-1) continue
              win=proxy||win?t:candidate(p,den,peak(C,N,n,l,u).w)
              break
            }
          }
        }
      }
      if(symmetric){
        equal=win
        if(win&&better(win,best)) best=win
      }else best=win
    }
  }
  const report=p=>p?describe(s,p):null
  return {best:report(best?.p),single:report(single),equal:report(equal?.p),lower,stats}
}

// The numerator at fixed sample size t is a polynomial of degree at most t
// in D. Initialize its forward differences exactly, then advance by addition.
function differences(v){
  const out=[]
  while(v.length){
    out.push(v[0])
    for(let j=1;j<v.length;j++) v[j-1]=v[j]-v[j-1]
    v.pop()
  }
  return out
}
function advance(v){
  for(let j=1;j<v.length;j++) v[j-1]+=v[j]
}
export function* trace(N,p){
  validatePlan(N,p)
  const C=chooseCache(),{n,m}=p,a=C(N,n),den=a*C(N-n,m)
  const init=Array.from({length:n+m+1},(_,D)=>counts(C,N,p,D))
  const accept=differences(init.map(v=>v.accept))
  const again=differences(init.slice(0,n+1).map(v=>v.again))
  let last=den
  for(let D=0;D<=N;D++){
    if(accept[0]>last||accept[0]<0n||again[0]<0n||again[0]>a) throw Error('Curve invariant')
    last=accept[0]
    yield {D,pass:accept[0],total:den,again:again[0],first:a,work:BigInt(n)*a+BigInt(m)*again[0]}
    advance(accept);advance(again)
  }
}
