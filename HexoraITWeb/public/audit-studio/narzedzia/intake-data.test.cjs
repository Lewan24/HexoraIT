'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const sandbox={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../assets/intake-data.js'),'utf8'),sandbox);
const {recommend,assessAuditor}=sandbox.window.AUDIT_INTAKE;
const firm={entity:'enterprise',jurisdiction:'pl',group:'standalone',period:'stable',specialReviewed:'yes'};
const check=input=>recommend({...firm,...input});

test('progi wielkości z alternatywą finansową i brakujące dane',()=>{
  const sizes=[
    [{awu:9,turnover:2,balance:60},'micro'],
    [{awu:10,turnover:2,balance:60},'small'],
    [{awu:49.9,turnover:10,balance:60},'small'],
    [{awu:50,turnover:51,balance:43},'medium'],
    [{awu:249.9,turnover:50,balance:100},'medium'],
    [{awu:250},'large'],
    [{awu:200,turnover:50.1,balance:43.1},'large'],
    [{awu:200,turnover:51},'']
  ];
  for(const [input,size] of sizes)assert.equal(check(input).size,size);
});

test('załączniki rozróżniają średnie i duże firmy, a sugestia wynika z wybranych działalności',()=>{
  assert.equal(check({activities:['food-industrial'],awu:300}).status,'important');
  const inferred=check({activities:['electricity'],awu:300});
  assert.equal(inferred.status,'key');
  assert.equal(inferred.assumedAnnex,true);
  assert.equal(check({annex:'one',awu:50,turnover:25}).status,'important');
  assert.equal(check({annex:'both',awu:300}).status,'key');
  assert.equal(check({annex:'none',activities:['accounting']}).status,'none');
  assert.equal(check({activities:['accounting','it-internal']}).status,'review');
});

test('odrębne progi i pierwszeństwo statusu kluczowego',()=>{
  const micro={awu:5,turnover:1};
  assert.equal(check({activities:['telecom'],...micro}).status,'important');
  assert.equal(check({activities:['telecom'],awu:70,turnover:20}).status,'key');
  assert.equal(check({activities:['dns']}).status,'key');
  assert.equal(check({activities:['registrar']}).status,'key');
  assert.equal(check({activities:['mssp'],...micro}).status,'none');
  assert.equal(check({activities:['telecom','mssp'],awu:18,turnover:4}).status,'key');
  assert.equal(check({activities:['trust'],...micro}).status,'important');
  assert.equal(check({entity:'healthcare',headcount:50}).status,'important');
  assert.equal(check({entity:'healthcare',headcount:250}).status,'key');
  assert.equal(check({entity:'healthcare',headcount:15}).status,'none');
  assert.equal(check({entity:'public',jurisdiction:'',special:['public-key']}).status,'key');
  assert.equal(check({entity:'defence'}).status,'review');
});

test('niepełne dane o jurysdykcji, grupie, dwóch okresach i decyzji wymagają sprawdzenia',()=>{
  assert.equal(check({jurisdiction:'other',activities:['dns']}).status,'foreign');
  assert.equal(check({jurisdiction:'',activities:['mssp']}).status,'review');
  assert.equal(check({annex:'one',awu:300,period:'changed'}).status,'review');
  assert.equal(check({annex:'one',awu:300,group:'separate',ownSize:'medium'}).status,'review');
  assert.equal(check({annex:'one',awu:300,group:'separate',ownSize:'large'}).status,'key');
  assert.equal(check({annex:'one',awu:300,special:['important-decision']}).status,'review');
  assert.equal(check({annex:'none',special:['designation-risk']}).status,'review');
});

test('wynik dobiera tematy z systemów i rozróżnia przepisy sektorowe od norm',()=>{
  const result=check({activities:['bank'],awu:80,turnover:15,systems:['identity','mail','ot','personal','products'],isoGoal:'yes'});
  assert.ok(result.references.some(item=>item[1]==='DORA'));
  assert.ok(result.references.some(item=>item[1]==='IEC 62443'));
  assert.ok(result.references.some(item=>item[1]==='RODO'));
  assert.ok(result.references.some(item=>item[1]==='Cyber Resilience Act'));
  assert.ok(result.references.some(item=>item[1]==='ISO/IEC 27001'&&item[0]==='Norma wspierająca'));
  assert.deepEqual(Array.from(result.modules),['BAZ','NIS2','ISO27001','ISO27002','KON','POC','SIEC','RODO']);
  assert.equal(check({annex:'none',activities:['it-internal'],systems:['cloud']}).references.some(item=>item[3]==='digital'),false);
});

test('art. 15 ust. 2a, ścieżka ustawowa, nakaz organu i przegląd wstępny',()=>{
  const auditor={auditType:'ksc',dutiesNow:'no',dutiesRecent:'no',priorWork:'no',authority:'yes',auditRoute:'team',credentials:'yes'};
  const assess=input=>assessAuditor({...auditor,...input})[0];
  assert.equal(assess({}), 'pass');
  assert.equal(assess({dutiesNow:'yes'}), 'blocked');
  assert.equal(assess({dutiesRecent:'yes'}), 'blocked');
  assert.equal(assess({dutiesRecent:''}), 'review');
  assert.equal(assess({credentials:'no'}), 'unqualified');
  assert.equal(assess({auditType:'ordered',orderRoute:'no'}), 'unqualified');
  assert.equal(assess({auditType:'ordered',orderRoute:'yes'}), 'pass');
  assert.equal(assess({auditType:'internal',dutiesRecent:'yes'}), 'review');
  assert.equal(assess({auditType:'cer',cerDuties:'yes'}), 'blocked');
  assert.equal(assess({auditType:'cer',cerDuties:'no'}), 'review');
});
