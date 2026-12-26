import {audit,curves,parse} from './model.mjs'
self.onmessage=({data})=>{
  try{
    let text=data.text
    if(data.file){
      if(data.file.size>512) throw Error('CSV limit 512 bytes / 文件上限 512 字节')
      text=new TextDecoder('utf-8',{fatal:true}).decode(new FileReaderSync().readAsArrayBuffer(data.file))
    }
    const result=audit(parse(text))
    postMessage({job:data.job,result,points:curves(result)})
  }catch(e){postMessage({job:data.job,error:e.message})}
}
