// One vertex per integer composition. Interpolation is a visual guide only.
export function draw(svg,series,plans,d,max,mode){
  const w=svg.clientWidth,h=svg.clientHeight
  if(!w||!h) return
  svg.replaceChildren()
  const left=40,right=w-12,top=15,bottom=h-27
  const keys=Object.keys(series).reverse()
  const roof=mode?Math.ceil(Math.max(...keys.map(k=>Number(series[k][plans[k].at][2])))*1.06):100
  const x=i=>left+(right-left)*i/max,y=v=>bottom-(bottom-top)*Number(v)*(mode?1:100)/roof
  function add(tag,attrs,text=''){
    const item=document.createElementNS('http://www.w3.org/2000/svg',tag)
    for(const [k,v] of Object.entries(attrs)) item.setAttribute(k,v)
    item.textContent=text
    svg.append(item)
  }
  for(let i=0;i<=4;i++){
    const row=bottom-(bottom-top)*i/4
    add('line',{x1:left,x2:right,y1:row,y2:row,class:'grid'})
    add('text',{x:left-7,y:row+4,'text-anchor':'end'},mode?roof*i/4:i*25+'%')
  }
  const n=Math.min(w<480?4:8,max)
  for(let i=0;i<=n;i++){
    const j=Math.round(max*i/n)
    add('text',{x:x(j),y:h-4,'text-anchor':i===n?'end':'middle'},j)
  }
  for(const key of keys){
    const points=[]
    for(let i=0;i<=max;i++) points.push(x(i).toFixed(3)+','+y(series[key][i][mode]).toFixed(3))
    add('polyline',{class:key,points:points.join(' ')})
  }
  add('line',{x1:x(d),x2:x(d),y1:top,y2:bottom,class:'marker'})
  for(const key of keys) add('circle',{cx:x(d),cy:y(series[key][d][mode]),r:key==='best'?5:4,class:key})
}
