import {test} from 'node:test'
import assert from 'node:assert/strict'
import {apply,guide} from '../index.js'
function target(){
 const listeners={}
 return {listeners,on(k,f){listeners[k]=f;return ()=>delete listeners[k]},effect(f){this.stop=f();return this.stop}}
}
test('Lite registers a local tool once, handles scope and unload',async()=>{
 const root=target(),ctx=target(),reg=new Map()
 ctx.tools={register(t){assert(!reg.has(t.name));reg.set(t.name,t);return ()=>reg.delete(t.name)}}
 const route={provider:'deepseek-account',model:'flash'}
 const a={id:'m',ctx,session:{header:{}},model:{current:()=>route}}
 root.agents={list:()=>[a]}
 apply(root)
 assert.equal(reg.size,1)
 const tool=reg.get('quality_loop_lite_check')
 const check=text=>tool.execute({text,rules:[{type:'json',requiredKeys:['title','next']}]})
 assert((await check('{"title":"销售","next":"核对"}')).ok)
 assert(!(await check('{"title":"销售"}')).ok)
 const task={role:'user',source:{kind:'user'},id:'a',content:[{type:'text',text:'只输出JSON，必须包含title和next'}]}
 const d={kind:'enter',messages:[task]},payload={agent:a,modelSelection:route,messages:[task]}
 const run=()=>ctx.listeners['agent/pre-step'](payload,()=>d)
 assert.equal((await run()).messages.length,2)
 assert.equal((await run()).messages.length,1)
 assert.equal(d.messages.length,1)
 ctx.listeners['session/event'](a.session,{type:'model/selection',data:{provider:'other',model:'x'}})
 assert.equal(reg.size,0)
 ctx.listeners['session/event'](a.session,{type:'model/selection',data:route})
 assert.equal(reg.size,1)
 root.stop();assert.equal(reg.size,0)
 assert.equal(guide('你好'),'')
})
test('disabled or subagent is inactive',()=>{
 for(const mode of ['off','auto']){
 const root=target(),ctx=target()
 ctx.tools={register:()=>assert.fail()}
 root.agents={list:()=>[{id:'s',ctx,session:{header:{origin:'subagent'}}}]}
 apply(root,{mode});assert.equal(Object.keys(ctx.listeners).length,0)
 }
})
