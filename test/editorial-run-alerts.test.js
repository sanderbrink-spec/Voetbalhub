'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
// Extract only the indented github-script block. Trailing YAML comments or
// subsequent workflow steps must never be executed as JavaScript by this test.
function workflowScript(yaml){
 const after=yaml.split('script: |\n')[1];
 assert.ok(after,'The publication workflow must contain its monitoring script.');
 const body=[];
 for(const line of after.split('\n')){
  if(line.trim()&&!line.startsWith('            '))break;
  body.push(line.startsWith('            ')?line.slice(12):'');
 }
 return body.join('\n');
}
const text=workflowScript(fs.readFileSync('.github/workflows/automatic-publication.yml','utf8'));
test('YAML comments following the script block are not parsed as JavaScript',()=>{
 const snippet='script: |\n            const ok = 1;\n# Documentation comment in YAML, not JS\n';
 assert.equal(workflowScript(snippet).trim(),'const ok = 1;');
});
const createRunner=outcome=>new (Object.getPrototypeOf(async function(){}).constructor)('require','github','context','core',text.replace('${{ steps.production.outcome }}',outcome));
const execute=createRunner('success');
for(const scenario of ['quiet','rejected','technical','published','skipped'])test('publication monitoring distinguishes '+scenario,async()=>{
 const report={outcome:scenario==='technical'?'error':scenario==='published'?'success':'no_suitable_news',counts:{selected:scenario==='rejected'?2:0,generated:scenario==='rejected'?2:0,published:scenario==='published'?1:0},skipped:scenario==='rejected'?[{topic:'Test',reason:'Score 73 is lager dan 85'}]:[],signals:[],processingErrors:scenario==='technical'?[{reason:'Opslagfout'}]:[]};
 const mutations=[],failures=[],warnings=[];
 const existing=scenario==='published'?[{number:7,title:'[Veldio] Redactie: geen publiceerbare artikelen'}]:[];
 const github={rest:{issues:{listForRepo:async()=>({data:existing}),create:async args=>mutations.push(args),update:async args=>mutations.push(args)}}};
 await createRunner(scenario==='skipped'?'skipped':'success')(()=>({existsSync:()=>true,readFileSync:()=>JSON.stringify(report)}),github,{repo:{owner:'owner',repo:'repo'},serverUrl:'https://github.com',runId:1},{setFailed:x=>failures.push(x),warning:x=>warnings.push(x)});
 assert.equal(failures.length,['technical','skipped'].includes(scenario)?1:0);
 assert.equal(warnings.length,scenario==='rejected'?1:0);
 assert.equal(mutations.length,scenario==='quiet'?0:1);
 if(scenario==='rejected')assert.match(mutations[0].body,/Score 73/);
 if(scenario==='published')assert.equal(mutations[0].state,'closed');
});

test('partial success records the verified publication and warns about deferred AI work without false total failure',async()=>{
 const report={outcome:'partial_success',counts:{selected:2,generated:2,published:1},
  skipped:[],signals:[{outcome:'deferred_provider_capacity'}],
  processingErrors:[{stage:'quality',reason:'provider capacity'}]};
 const mutations=[],failures=[],warnings=[];
 const github={rest:{issues:{listForRepo:async()=>({data:[]}),create:async a=>mutations.push(a),update:async a=>mutations.push(a)}}};
 await execute(()=>({existsSync:()=>true,readFileSync:()=>JSON.stringify(report)}),
  github,{repo:{owner:'owner',repo:'repo'},serverUrl:'https://github.com',runId:1},
  {setFailed:x=>failures.push(x),warning:x=>warnings.push(x)});
 assert.equal(failures.length,0);
 assert.equal(warnings.length,1);
 assert.match(warnings[0],/Artikel gepubliceerd/);
 assert.equal(mutations.length,0);
});
