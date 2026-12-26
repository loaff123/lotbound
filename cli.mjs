import {mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {decide} from './engine.mjs'
import {specFor,parse,audit,summary,files} from './model.mjs'
function read(path,max){
  const st=statSync(path)
  if(!st.isFile()||st.size>max) throw Error('Invalid file type or size')
  return readFileSync(path)
}
function main([op,...args]){
  const usage='demo [NEW_DIR] | run SPEC [NEW_DIR] | check SPEC DIR | inspect SPEC FIRST [SECOND]'
  if(!['demo','run','check','inspect'].includes(op)||op!=='demo'&&!args.length) throw Error(usage)
  const s=op==='demo'?specFor('incoming'):parse(new TextDecoder('utf8',{fatal:true}).decode(read(args.shift(),512)))
  const result=audit(s)
  if(op==='inspect'){
    if(args.length<1||args.length>2||args.some(x=>!/^(0|[1-9]\d{0,2})$/.test(x))) throw Error(usage)
    const p=result.plans.best?.plan
    if(!p) throw Error('Infeasible')
    const action=decide(s.N,p,...args.map(Number))
    console.log(JSON.stringify({plan:p,action,additional:action==='continue'?p.m:0}));return
  }
  const dir=args.shift(),check=op==='check'
  if(args.length||dir===''||check&&!dir) throw Error(usage)
  if(dir){
    const data=files(result)
    if(!check) mkdirSync(dir)
    for(const [name,body] of Object.entries(data)){
      const path=join(dir,name)
      if(check){
        if(!read(path,5000000).equals(Buffer.from(body))) throw Error('Mismatch '+name)
      }else writeFileSync(path,body,{flag:'wx'})
    }
  }
  console.log(JSON.stringify({...summary(result),...(check?{verified:true}:{})},null,2))
}
try{main(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=2}
