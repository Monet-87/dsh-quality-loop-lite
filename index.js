// DSH Quality Loop Lite. No file access, telemetry, provider calls or persistent history.
import {randomUUID} from 'node:crypto'
import {createQualityCheckTool} from './verify.js'
export const inject=['agents']
const toolName='quality_loop_lite_check'
const activeRoute=s=>!!s && typeof s.provider==='string' && typeof s.model==='string' &&
  !!s.provider.trim() && !!s.model.trim() &&
  (s.provider.toLowerCase()==='deepseek-account'||/(?:^|[\/:_.-])deepseek(?:$|[\/:_.-])/i.test(s.model))
function main(a){
  return a.session?.header?.origin!=='subagent' && !(a.session?.header?.delegationDepth>0) && !(a.options?.subagentDepth>0)
}
export function guide(text){
  if(typeof text!=='string'||text.length>16000)return ''
  if(!/核对|验收|质检|检查|限制|不超过|不多于|至少|恰好|不得包含|必须包含|只(?:能)?(?:输出|返回)|\b(?:verify|validate|exactly|at most|no more than)\b/i.test(text))return ''
  return /[\u4e00-\u9fff]/.test(text)
    ? '交付前按当前用户明确规定的字数、行数、必备词、禁用词或 JSON 结构做检查。非敏感草稿可调用 '+toolName+'，只传适用规则。若检查失败，修正并核对一次。不要添加用户没要求的说明，不把格式通过当作事实正确。'
    : 'Before delivery check the requested length, lines, required or forbidden terms and JSON shape. For non-sensitive drafts use '+toolName+' with explicit constraints only. Correct failures once. Preserve the requested format. Structural checks do not verify facts.'
}
export function apply(ctx,config={}){
  if(config?.mode==='off')return
  const agents=new Map()
  let closed=false
  function drop(agent){
    const e=agents.get(agent?.id)
    if(e?.agent!==agent||!e)return
    agents.delete(agent.id);e.stop?.()
  }
  function attach(a){
    if(closed||!a?.id||!a.ctx?.effect||!a.ctx?.tools?.register||!main(a))return
    const previous=agents.get(a.id)
    if(previous?.agent===a)return
    if(previous)drop(previous.agent)
    const e={agent:a}
    agents.set(a.id,e)
    e.stop=a.ctx.effect(()=>{
      let unregister,last,live=true
      function sync(route){
        try{
          if(live&&activeRoute(route)&&main(a)){
            if(!unregister){
              const tool=createQualityCheckTool()
              unregister=a.ctx.tools.register({...tool,name:toolName})
            }
            return true
          }
        }catch{return false}
        if(typeof unregister==='function')unregister()
        unregister=undefined
        return false
      }
      const current=()=>{try{return a.model?.current?.()}catch{return null}}
      sync(current())
      const changed=a.ctx.on('session/event',(s,event)=>{
        if(s===a.session&&event?.type==='model/selection')sync(event.data)
      })
      const step=a.ctx.on('agent/pre-step',async(p,next)=>{
        if(!live||closed||p?.agent!==a||!sync(p.modelSelection))return next()
        const d=await next()
        if(closed||!live||!activeRoute(current())||p.signal?.aborted||d?.kind!=='enter'||!Array.isArray(d.messages))return d
        const m=p.messages?.filter(m=>m?.role==='user'&&m.source?.kind==='user'&&m.id).at(-1)
        if(!m||last===m.id||!Array.isArray(m.content))return d
        const note=guide(m.content.filter(b=>b?.type==='text').map(b=>b.text).join('\n'))
        const i=d.messages.findIndex(x=>x?.id===m.id)
        if(!note||i<0)return d
        const messages=d.messages.slice()
        messages.splice(i,0,{id:randomUUID(),role:'user',source:{kind:'quality-loop-lite'},content:[{type:'text',text:note}]})
        last=m.id
        return {...d,messages}
      })
      return ()=>{if(!live)return;live=false;sync(null);step?.();changed?.();if(agents.get(a.id)===e)agents.delete(a.id)}
    },'quality-loop-lite')
  }
  ctx.effect(()=>{
    const created=ctx.on('agent/created',p=>attach(p?.agent))
    const disposed=ctx.on('agent/disposed',p=>drop(p?.agent))
    for(const a of ctx.agents?.list?.()||[])attach(a)
    return ()=>{closed=true;created?.();disposed?.();for(const {agent} of agents.values())drop(agent)}
  })
}
