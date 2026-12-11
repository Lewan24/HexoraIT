'use strict';

// Zachowuje kontrolę zadań, źródeł, istniejących kryteriów i formularzy.
require('./check_pack_v2.cjs');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const context = vm.createContext({window:{},structuredClone});
for (const file of ['audit-data','playbook-data','templates-data','demo-data','intake-data','project-data','showcase-data','resources-data','learning-support']) {
  vm.runInContext(read('assets/'+file+'.js'),context,{filename:file+'.js'});
}
const {AUDIT_DATA:original,AUDIT_GUIDE:guide,AUDIT_TEMPLATES:catalog,AUDIT_DEMO:demo} = context.window;
const {results,newProject,reviewAnswer,latestClosingDecision} = context.window.AUDIT_PROJECT_DATA;
const {templates} = catalog;
const {industries,systems,recommend}=context.window.AUDIT_INTAKE;
const activityIds=industries.flatMap(([,items])=>items.map(([id])=>id));
assert.ok(activityIds.length>=60);
assert.equal(new Set(activityIds).size,activityIds.length,'Powtórzone kategorie rozpoznania');
const proposed=recommend({activities:activityIds,systems:systems.map(([id])=>id),isoGoal:'yes'});
for(const id of proposed.modules)assert.ok(templates.some(template=>template.id===id),'Brak sugerowanego modułu '+id);
const taskIds = new Set(original.stages.flatMap(stage=>stage.tasks.map(task=>task.id)));
const sources = new Set(original.sources.map(item=>item.id));
assert.equal(sources.size,original.sources.length,'Zduplikowane identyfikatory źródeł');
for (const criterion of original.criteria) assert.ok(sources.has(criterion.source), 'Brak źródła dla '+criterion.id);
for (const [group,ids] of Object.entries(guide.standards)) {
  for (const id of ids) assert.ok(taskIds.has(id),group+' wskazuje brakujące zadanie '+id);
}

const text = value => typeof value==='string' && Boolean(value.trim());
const unique = (array, label) => assert.equal(new Set(array).size,array.length,label+' zawiera powtórzone identyfikatory');
assert.equal(templates.length,20);
assert.equal(templates.filter(item=>item.level===1).length,1);
assert.equal(templates.filter(item=>item.level===2).length,8);
const readinessReferences = {
  NIS2: /^NIS2 art\./,
  'NIS2-OPS': /^NIS2 art\./,
  'NIS2-KSC': /^(?:NIS2 art\.|KSC )/,
  ISO27001: /^ISO\/IEC 27001:2022, (pkt |rozdz\. )/,
  'ISO27001-SZBI': /^ISO\/IEC 27001:2022, (pkt |rozdz\. )/,
  'ISO27001-MAT': /^ISO\/IEC 27001:2022, (pkt |rozdz\. )/,
  ISO27002: /^ISO\/IEC 27002:2022, obszar/,
  'ISO27002-OPS': /^ISO\/IEC 27002:2022, obszar/,
  'ISO27002-VERIFY': /^ISO\/IEC 27002:2022, obszar/,
  RODO: /^RODO art\./,
  KRI: /^KRI § (?:19|20)/
};
const topicReferences = {
  CLOUD: /^NIST CSF 2\.0 – /,
  'CLOUD-ADV': /^NIST CSF 2\.0 – /,
  SUPPLY: /^NIST CSF 2\.0 – GV\.SC/
};
assert.deepEqual(Array.from(templates.filter(item=>item.level===3), item=>item.id),Object.keys(readinessReferences));
unique(templates.map(item=>item.id),'Katalog pytań');
const templateFields = ['id','name','description','audience','learning','duration'];
const questionFields = ['id','area','question','why','how','evidence','risk','riskReason','recommendation','reference','permission','target'];
const allQuestions = [];
const allowedRisk = ['niskie','średnie','wysokie'];
for (const template of templates) {
  for (const field of templateFields) assert.ok(text(template[field]),template.id+' — brak '+field);
  assert.ok(Number.isInteger(template.version)&&template.version>=1,'Niepoprawna wersja '+template.id);
  const count = template.questions.length;
  const [min,max]=({1:[40,50],2:[8,30],3:[5,16]})[template.level];
  assert.ok(count>=min&&count<=max,'Niepoprawna liczba pytań w '+template.id);
  const areas = new Set(template.areas.map(area=>area.id));
  unique(template.areas.map(item=>item.id),template.id+' — obszary');
  for (const area of template.areas) {
    assert.ok(text(area.name)&&template.questions.some(question=>question.area===area.id),'Brak pytania lub nazwy dla '+area.id);
  }
  for (const question of template.questions) {
    for (const field of questionFields) assert.ok(text(question[field]),question.id+' — brak '+field);
    assert.ok(question.id.startsWith(template.id+'-'), 'Niepoprawny identyfikator '+question.id);
    assert.ok(areas.has(question.area),'Brak obszaru dla '+question.id);
    assert.ok(allowedRisk.includes(question.risk),'Nieznana waga '+question.id);
    assert.equal(question.permission,'read','Pytanie wykracza poza odczyt '+question.id);
    assert.match(question.reference,readinessReferences[template.id]??topicReferences[template.id]??/^(?:Do weryfikacji|Obszar CIS Controls — [^0-9]+)$/,'Niedozwolone odniesienie '+question.id);
    allQuestions.push(question.id);
  }
}
unique(allQuestions,'Wszystkie pytania');
const starter = templates.find(item=>item.level===1);
const materialIds = demo.materials.map(([id])=>id);
unique(materialIds,'Materiały fikcyjne');
unique(demo.answers.map(item=>item.id),'Klucz odpowiedzi');
assert.equal(demo.answers.length,starter.questions.length);
for (const item of demo.answers) {
  assert.ok(starter.questions.some(question=>question.id===item.id),'Klucz wskazuje brak pytania '+item.id);
  assert.ok(materialIds.includes(item.evidence),'Klucz wskazuje brak materiału '+item.id);
  assert.ok(Object.hasOwn(results,item.status),'Niepoprawna ocena w kluczu '+item.id);
}

const example = newProject({config:{},report:{},evidence:[],findings:[]},'example');
context.window.populateAuditShowcase(example);
assert.equal(example.demoKind,'showcase');
const program = example.learning.programs[example.learning.selected];
const evidence = example.evidence.map(item=>item.id);
unique(evidence,'Dowody wypełnionego przykładu');
assert.equal(Object.keys(program.answers).length,13);
for(const [id,answer] of Object.entries(program.answers)){
  const question=program.template.questions.find(item=>item.id===id);
  assert.ok(question,'Brak pytania '+id);
  assert.equal(example.evidence.find(item=>item.id===answer.evidence)?.task,id);
  assert.equal(reviewAnswer(question,answer,evidence).issues.length,0);
}
assert.equal(example.findings.length,4);
for(const finding of example.findings){
  assert.equal(finding.programKey,example.learning.selected);
  assert.equal(program.answers[finding.questionId].evidence,finding.evidence);
}
const closing=latestClosingDecision(example.findings[0]);
assert.ok(closing&&evidence.includes(closing.evidence)&&closing.evidence!==example.findings[0].evidence);
for(const [id] of context.window.AUDIT_SHOWCASE_EXCERPTS)assert.ok(evidence.includes(id));

const {inline,terms}=context.window.AUDIT_SUPPORT;
unique(terms.map(([id])=>id),'Hasła słowniczka');
const marked=inline('<tag> MFA, RTO/RPO i dane o SaaS. mfa',value=>value.replaceAll('<','&lt;').replaceAll('>','&gt;'));
assert.ok(marked.startsWith('&lt;tag&gt;'));
assert.deepEqual([...marked.matchAll(/data-help-key="([^"]+)"/g)].map(item=>item[1]),['mfa','rto','rpo','saas']);
const resources=context.window.AUDIT_RESOURCES.flatMap(([,items])=>items);
unique(resources.map(([, , ,url])=>url),'Materiały pomocnicze');
for(const [source,title,description,url] of resources){
  assert.ok([source,title,description,url].every(text));
  assert.ok(url.startsWith('https://')||fs.existsSync(path.resolve(root,url)),'Brak materiału '+title);
}

const html = read('index.html');
assert.ok(html.includes("connect-src 'none'"));
const includes = [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map(match=>match[1]);
for (const file of includes) assert.ok(file.startsWith('assets/')&&fs.existsSync(path.join(root,file)),'Brak lokalnego skryptu '+file);
for (const name of ['intake-data','intake-ui','project-data','audit-estimate','templates-data','demo-data','showcase-data','resources-data','learning-support','learning-ui','followup-ui']) {
  assert.ok(includes.indexOf('assets/'+name+'.js')>=0&&includes.indexOf('assets/'+name+'.js')<includes.indexOf('assets/app-v2.js'),
    'Niewłaściwa kolejność załadowania '+name);
}
assert.ok(includes.indexOf('assets/intake-data.js')<includes.indexOf('assets/project-data.js'));
assert.ok(includes.indexOf('assets/audit-estimate.js')<includes.indexOf('assets/learning-ui.js'));
assert.ok(includes.indexOf('assets/learning-support.js')<includes.indexOf('assets/learning-ui.js'));
assert.ok(includes.indexOf('assets/templates-data.js')<includes.indexOf('assets/intake-ui.js'));
console.log('OK: '+activityIds.length+' kategorii działalności.');
console.log('OK: '+templates.length+' szablonów, '+allQuestions.length+' pytań do odczytu, '+demo.answers.length+' odpowiedzi ćwiczenia.');
