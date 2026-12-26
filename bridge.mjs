// Process boundary for the independent Python verifier.
import {readFileSync} from 'node:fs'
import {solve,assess,evaluator} from './engine.mjs'

const {specs,curves}=JSON.parse(readFileSync(0,'utf8'))
const solutions=specs.map(spec=>{
  const {best,single,equal}=solve(spec)
  return {best,single,equal}
})
const points=curves.map(({N,plan,counts})=>{
  const evaluate=N>10?evaluator(N,plan):D=>assess(N,plan,D)
  return counts.map(D=>{
    const {accept,continue:again,asn}=evaluate(D)
    return [accept,again,asn]
  })
})
process.stdout.write(JSON.stringify({solutions,points}))
