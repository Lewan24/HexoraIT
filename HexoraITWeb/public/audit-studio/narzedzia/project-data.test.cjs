'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/intake-data.js'), 'utf8'), sandbox);
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/project-data.js'), 'utf8'), sandbox);
const { normalizeProject, dateOnly, risk } = sandbox.window.AUDIT_PROJECT_DATA;
const defaults = () => ({
  schema: 2, config: { name: '', manual: {}, criterionManual: {}, tech: { cloud: false } },
  tasks: {}, requirements: {}, report: { appendix: true }
});
const normalize = value => normalizeProject(value, defaults, new Set(['P01']), new Set(['C-01']), () => ({}));

test('przyjmuje schemat 2 i zachowuje tekst oraz odwołania w poprawnym projekcie', () => {
  const longText = 'a'.repeat(33000);
  const input = {
    schema: 2, config: { name: 'Przegląd', scope: longText, manual: { P01: 'exclude' } },
    tasks: { P01: { status: 'done', assessment: 'partial', notes: '<img src=x>' } },
    requirements: { 'C-01': { status: 'conform', applicability: 'yes', evidence: 'E-001' } },
    evidence: [{ id: 'E-001', date: '2024-02-29' }],
    findings: [{ id: 'U-001', status: 'closed', due: '2026-11-26', evidence: 'E-001' }],
    report: { appendix: false, summary: longText, conclusion: 'limited' },
    updated: '2026-11-26T10:00:00.000Z', changesSinceExport: 4
  };
  const value = normalize(input);
  assert.equal(value.config.scope, longText);
  assert.equal(value.config.manual.P01, 'exclude');
  assert.equal(value.tasks.P01.notes, '<img src=x>');
  assert.equal(value.tasks.P01.assessment, 'partial');
  assert.equal(value.requirements['C-01'].evidence, 'E-001');
  assert.equal(value.evidence[0].date, '2024-02-29');
  assert.equal(value.findings[0].due, '2026-11-26');
  assert.equal(value.report.summary, longText);
  assert.equal(value.report.appendix, false);
  assert.equal(value.updated, input.updated);
  assert.equal(value.changesSinceExport, 4);
});

test('sprawdza statusy w kontekście ich pól, zastosowanie, skalę ryzyka i kalendarz', () => {
  const value = normalize({
    schema: 2, tasks: { P01: { status: 'conform', assessment: 'done', verified: 'false', checks: [true, 'false'] } },
    requirements: { 'C-01': { status: 'accepted', applicability: 'maybe' } },
    evidence: [{ date: '2025-02-29' }],
    findings: [{ likelihood: -3, impact: '9', due: '2026-04-31', status: 'partial' }],
    report: { conclusion: 'corrupt' }, updated: '2025-02-29T10:00:00Z', changesSinceExport: -40
  });
  assert.equal(value.tasks.P01.status, 'new');
  assert.equal(value.tasks.P01.assessment, 'unassessed');
  assert.equal(value.tasks.P01.verified, false);
  assert.deepEqual([...value.tasks.P01.checks], [true, false, false]);
  assert.equal(value.requirements['C-01'].status, 'unassessed');
  assert.equal(value.requirements['C-01'].applicability, 'pending');
  assert.equal(value.evidence[0].date, '');
  assert.equal(value.findings[0].status, 'open');
  assert.equal(value.findings[0].likelihood, 1);
  assert.equal(value.findings[0].impact, 5);
  assert.equal(value.findings[0].due, '');
  assert.equal(value.updated, null);
  assert.equal(value.changesSinceExport, 0);
  assert.equal(value.report.conclusion, 'none');
  assert.equal(dateOnly('0000-01-01'), '');
  assert.equal(risk('x'), 3);
  assert.equal(risk(null), 3);
});

test('zachowuje wszystkie rekordy i nadaje wolne identyfikatory przy duplikatach i brakach', () => {
  const value = normalize({
    schema: 2, evidence: [{ id: 'e-002', title: 'A' }, { id: 'E-002', title: 'B' }, { id: 'E-001' }, {}],
    findings: [{ id: 'U-001' }, { id: 'u-001', evidence: 'e-002' }]
  });
  assert.deepEqual(Array.from(value.evidence, item => item.id), ['e-002', 'E-003', 'E-001', 'E-004']);
  assert.equal(value.evidence[1].title, 'B');
  assert.deepEqual(Array.from(value.findings, item => item.id), ['U-001', 'U-002']);
  assert.equal(value.findings[1].evidence, 'e-002');
});

test('odrzuca zły schemat i uszkodzone sekcje, ignoruje klucze spoza katalogu', () => {
  for (const value of [null, [], { schema: 1 }, { schema: 2, report: [] },
    { schema: 2, tasks: { P01: null } }, { schema: 2, findings: [null] }])
    assert.throws(() => normalize(value));

  const value = normalize(JSON.parse('{"schema":2,"tasks":{"constructor":{"status":"done"},"__proto__":{"intrusion":true}},"config":{"manual":{"__proto__":"include"}}}'));
  assert.deepEqual(Object.keys(value.tasks), []);
  assert.deepEqual(Object.keys(value.config.manual), []);
  assert.equal({}.intrusion, undefined);
});

const {
  reviewAnswer, targetProgress, findingFromQuestion, newProject, migrateProject, normalizeV3, normalizeWorkspace, learningProgram,
  scoreStatus,evidenceReferences,questionSource,reportPrograms,recordDecision,latestClosingDecision,actionRows,addOwnQuestion,ownQuestionKey,
  activeProgramKeys,auditProfiles,auditProfileLevel,setAuditProfile,profileModules
} = sandbox.window.AUDIT_PROJECT_DATA;
sandbox.structuredClone = structuredClone;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/templates-data.js'), 'utf8'), sandbox);
const starter = sandbox.window.AUDIT_TEMPLATES.templates[0];

test('poziomy NIS2 rozszerzają zakres bez utraty migawki, ocen ani ustaleń', () => {
  const {templates}=sandbox.window.AUDIT_TEMPLATES;
  const project=newProject({...defaults(),evidence:[{id:'E-001'}],findings:[]},'nis2-projekt');
  const original=learningProgram(templates.find(template=>template.id==='NIS2'));
  original.template.name='NIS2 w starszym projekcie';
  project.learning.programs['NIS2-1']=original;
  project.learning.selected='NIS2-1';
  const firstQuestion=original.template.questions[0];
  const answer={status:'partial',note:'Wynik próby.',evidence:'E-001'};
  original.answers[firstQuestion.id]=answer;
  assert.equal(auditProfileLevel(project.learning,auditProfiles.nis2),1);
  setAuditProfile(project.learning,auditProfiles.nis2,2,templates);
  assert.deepEqual(Array.from(activeProgramKeys(project.learning)),['NIS2-1','NIS2-OPS-1']);
  assert.equal(project.learning.programs['NIS2-1'],original);
  assert.equal(project.learning.programs['NIS2-1'].answers[firstQuestion.id],answer);
  setAuditProfile(project.learning,auditProfiles.nis2,3,templates);
  const deep=project.learning.programs['NIS2-KSC-1'];
  const deepQuestion=deep.template.questions[0];
  deep.answers[deepQuestion.id]=answer;
  project.findings.push(findingFromQuestion(deepQuestion,answer,'U-001','NIS2-KSC-1'));
  assert.equal(auditProfileLevel(project.learning,auditProfiles.nis2),3);
  assert.equal(activeProgramKeys(project.learning).reduce((total,key)=>total+project.learning.programs[key].template.questions.length,0),35);
  project.learning.selected='NIS2-KSC-1';
  setAuditProfile(project.learning,auditProfiles.nis2,1,templates);
  assert.equal(project.learning.selected,'NIS2-1');
  assert.deepEqual(Array.from(reportPrograms(project.learning)),['NIS2-1']);
  const reopened=normalizeV3(JSON.parse(JSON.stringify(project)),normalize);
  assert.equal(auditProfileLevel(reopened.learning,auditProfiles.nis2),1);
  assert.equal(questionSource(reopened.findings[0],reopened.learning.programs).question.id,deepQuestion.id);
  setAuditProfile(reopened.learning,auditProfiles.nis2,3,templates);
  assert.equal(reopened.learning.programs['NIS2-KSC-1'].answers[deepQuestion.id].evidence,'E-001');
  setAuditProfile(reopened.learning,auditProfiles.nis2,0,templates);
  assert.equal(reopened.learning.selected,null);
  assert.deepEqual(Array.from(activeProgramKeys(reopened.learning)),[]);
});

test('pytania własne, oceny i opis próby przechodzą przez kopię JSON projektu', () => {
  const project=newProject({...defaults(),findings:[],evidence:[]},'projekt-wlasny');
  const other=newProject(defaults(),'inny-projekt');
  assert.equal(addOwnQuestion(project.learning,{question:'  '}),null);
  assert.equal(Object.keys(project.learning.programs).length,0);
  const first=addOwnQuestion(project.learning,{question:' Czy sprawdzono przywrócenie plików? ',risk:'wysokie',
    reference:'Instrukcja 4',target:'Można otworzyć pliki.',evidence:'Protokół przywrócenia'});
  const second=addOwnQuestion(project.learning,{question:'Czy wpisano datę?'});
  assert.equal(first.id,'OWN-001');
  assert.equal(second.id,'OWN-002');
  assert.equal(project.learning.selected,ownQuestionKey);
  assert.equal(Object.keys(other.learning.programs).length,0);
  const answer={status:'partial',note:'Sprawdzono próbkę',evidence:'E-001'};
  project.learning.programs[ownQuestionKey].answers[first.id]=answer;
  project.findings.push(findingFromQuestion(first,answer,'U-001',ownQuestionKey));
  project.evidence.push({id:'E-001',sample:'Próba 3 z 12 zasobów.'});
  const reopened=normalizeV3(JSON.parse(JSON.stringify(project)),normalize);
  assert.equal(reopened.learning.programs[ownQuestionKey].answers[first.id].status,'partial');
  assert.equal(questionSource(reopened.findings[0],reopened.learning.programs).question.target,'Można otworzyć pliki.');
  assert.equal(reopened.evidence[0].sample,'Próba 3 z 12 zasobów.');
  assert.deepEqual(Array.from(reportPrograms(reopened.learning)),[ownQuestionKey]);
  assert.equal(addOwnQuestion(reopened.learning,{question:'Kolejne pytanie'}).id,'OWN-003');
});

test('brak wystarczających dowodów zachowuje ocenę roboczą i nie zawyża postępu', () => {
  const question=starter.questions[0];
  const empty=reviewAnswer(question,{status:'unknown',note:'',evidence:''},[]);
  assert.equal(empty.issues.length,1);
  const result=reviewAnswer(question,{status:'unknown',note:'Brak protokołu.',evidence:''},[]);
  assert.equal(result.issues.length,0);
  const progress=targetProgress([result]);
  assert.equal(progress.unknown,1);
  assert.equal(progress.eligible,1);
  assert.equal(progress.assessed,0);
});

test('migracja 2 → 3 zachowuje konfigurację, plan, macierz, rejestry, treść raportu i licznik', () => {
  const raw = {
    schema:2, config:{name:'Wersja 2',scope:'Konta i poczta',criterionManual:{'C-01':{mode:'exclude',reason:'Inna spółka'}}},
    tasks:{P01:{status:'done',assessment:'partial',notes:'Jedno konto',checks:[true,false,true]}},
    requirements:{'C-01':{status:'nonconform',applicability:'yes',evidence:'E-011'}},
    evidence:[{id:'E-011',title:'Wynik przeglądu',date:'2026-11-25'}],
    findings:[{id:'U-011',evidence:'E-011',owner:'Opiekun',due:'2026-12-05'}],
    report:{summary:'Wynik audytu',appendix:false}, changesSinceExport:19
  };
  const original=JSON.stringify(raw);
  const migrated=migrateProject(raw,normalize,'projekt-1');
  const migratedPayload=Object.fromEntries(Object.keys(normalize(raw)).map(key=>[key,migrated[key]]));
  assert.deepEqual(migratedPayload,{...normalize(raw),schema:3});
  assert.equal(migrated.mode,'auditor');
  assert.equal(migrated.learning.selected,null);
  assert.equal(JSON.stringify(raw),original);
});

test('odczyt schematu 3 zachowuje migawkę szablonu, powiązania i wskazany projekt', () => {
  const first=newProject(defaults(),'projekt-1');
  const second=newProject(defaults(),'projekt-2','auditor');
  first.learning.selected='BAZ-1';
  first.learning.programs['BAZ-1']=learningProgram(starter);
  first.learning.consent='ZG-01';
  first.auditDate='2026-11-26';
  first.learning.step=4;
  const question=first.learning.programs['BAZ-1'].template.questions[0];
  question.question='Własna migawka starszej treści';
  assert.notEqual(starter.questions[0].question,question.question);
  const answer={status:'partial',evidence:'E-221',note:'Brakuje dwóch pozycji.'};
  first.learning.programs['BAZ-1'].answers[question.id]=answer;
  first.findings=[findingFromQuestion(question,answer,'U-011')];
  const raw=JSON.parse(JSON.stringify({schema:3,revision:12,activeId:second.id,projects:[first,second]}));
  const reloaded=normalizeWorkspace(raw,normalize);
  assert.equal(reloaded.revision,12);
  assert.equal(reloaded.activeId,second.id);
  assert.equal(reloaded.projects[0].learning.programs['BAZ-1'].template.questions[0].question,question.question);
  assert.deepEqual({...reloaded.projects[0].learning.programs['BAZ-1'].answers[question.id]},answer);
  assert.equal(reloaded.projects[0].findings[0].questionId,question.id);
  assert.equal(reloaded.projects[0].learning.consent,'ZG-01');
  assert.equal(reloaded.projects[0].auditDate,'2026-11-26');
  assert.equal(reloaded.projects[0].learning.step,4);
});

test('odczyt schematu 3 odróżnia stary projekt ćwiczeniowy od wypełnionego przykładu', () => {
  const exercise={...newProject(defaults(),'exercise'),demo:true};
  const example={...newProject(defaults(),'example'),demo:true,demoKind:'showcase'};
  assert.equal(normalizeV3(exercise,normalize).demo,true);
  assert.equal(normalizeV3(exercise,normalize).demoKind,undefined);
  assert.equal(normalizeV3(example,normalize).demoKind,'showcase');
  assert.equal(normalizeV3({...example,demo:false},normalize).demoKind,undefined);
});

test('odczyt schematu 3 odrzuca niespójny indeks i szablon bez uprawnienia odczytu', () => {
  const project=newProject(defaults(),'projekt-1');
  assert.throws(()=>normalizeWorkspace({schema:3,revision:0,activeId:'brak',projects:[project]},normalize));
  assert.throws(()=>normalizeWorkspace({schema:3,revision:0,activeId:project.id,projects:[project,project]},normalize));
  project.learning.selected='BAZ-1';
  const program=learningProgram(starter);
  project.learning.programs['BAZ-1']=program;
  program.template.questions[0].permission='write';
  assert.throws(()=>normalizeV3(project,normalize),/Nieprawidłowe pytanie/);
  program.template.questions[0].permission='read';
  const id=program.template.questions[0].id;
  program.answers[id]={status:'notapp',note:'',evidence:'E-001'};
  const draft=normalizeV3(project,normalize).learning.programs['BAZ-1'].answers[id];
  assert.equal(draft.status,'notapp');
  assert.equal(scoreStatus(draft),'unassessed');
  assert.equal(scoreStatus({...draft,note:'Brak usługi w zakresie.'}),'notapp');
});

test('licznik celów uwzględnia dowód, uzasadnienie, braki i wyłączenia', () => {
  const high={risk:'wysokie'}, medium={risk:'średnie'};
  const answer=(status,note='',evidence='')=>({status,note,evidence});
  const known=['E-001'];
  const review=(value,question=high)=>reviewAnswer(question,value,known);
  const reviews=[
    review(answer('conform','Próba objęta MFA','e-001')),
    review(answer('conform','Brak raportu')),
    review(answer('conform','','E-001')),
    review(answer('conform','Nieaktualny odnośnik','E-001, E-999')),
    review(answer('partial','Dwa wyjątki','E-001')),
    review(answer('nonconform','Brak wymuszenia','E-001'),medium),
    review(undefined),
    review(answer('notapp')),
    review(answer('notapp','Brak usługi'))
  ];
  assert.deepEqual({...targetProgress(reviews)},{
    confirmed:1, unsupported:3, partial:1, nonconform:1, unassessed:2, unknown:0, notapp:1,
    priorityOpen:6, eligible:8, assessed:6
  });
  assert.equal(targetProgress([review(answer('notapp','Poza zakresem'))]).eligible,0);
  assert.equal(review(answer('conform','Uzasadnienie','E-999')).outcome,'unsupported');
});

test('migawka zachowuje zapisany cel, a stary szablon otrzymuje podpowiedź dla tego samego pytania', () => {
  const project=newProject(defaults(),'projekt-1');
  const key='BAZ-1', program=learningProgram(starter);
  project.learning.programs[key]=program;
  const question=program.template.questions.find(item=>item.id==='BAZ-ACC-02');
  const {targetForQuestion}=sandbox.window.AUDIT_TEMPLATES;
  const index=program.template.questions.indexOf(question);
  const restored=()=>normalizeV3(JSON.parse(JSON.stringify(project)),normalize).learning.programs[key];
  assert.match(restored().template.questions[index].target,/MFA jest wymuszane/);
  delete question.target;
  const older=restored();
  assert.match(targetForQuestion(older.template,older.template.questions[index]),/MFA jest wymuszane/);
  assert.doesNotMatch(targetForQuestion(older.template,{...question,question:'Inne kryterium'}),/MFA/);
});

test('ustalenie używa oceny, dowodu, rekomendacji i wagi pytania', () => {
  const question=starter.questions.find(item=>item.risk==='wysokie');
  const answer={status:'partial',note:'W próbie brak potwierdzenia.',evidence:'E-008'};
  const finding=findingFromQuestion(question,answer,'U-007');
  assert.equal(finding.id,'U-007');
  assert.equal(finding.questionId,question.id);
  assert.equal(finding.observation,'Częściowo — W próbie brak potwierdzenia.');
  assert.equal(finding.evidence,'E-008');
  assert.equal(finding.action,question.recommendation);
  assert.equal(finding.likelihood*finding.impact,16);
  assert.equal(findingFromQuestion(question,{...answer,status:'conform'},'U-008'),null);
  assert.equal(findingFromQuestion(question,{...answer,status:'unassessed'},'U-008'),null);
});

test('identyfikatory dowodów są dopasowywane bez względu na wielkość liter, a usunięte pozostają widoczne', () => {
  const value=evidenceReferences('e-001 E-005; pismo 2026\nE-001, E-007',['E-001','Pismo 2026','E-007']);
  assert.deepEqual(Array.from(value,ref=>({...ref})),[
    {id:'E-001',known:true},{id:'E-005',known:false},{id:'Pismo 2026',known:true},{id:'E-007',known:true}
  ]);
  assert.equal(evidenceReferences('materiał spoza projektu',[])[0].id,'materiał spoza projektu');
});

test('ustalenie zachowuje wersję pytania i ocenę z dnia utworzenia, starsze wiąże wyłącznie przy jednym dopasowaniu', () => {
  const one=learningProgram(starter), two=learningProgram(starter);
  two.template.version=2;
  const question=one.template.questions[0], programs={'BAZ-1':one,'BAZ-2':two};
  const answer={status:'partial',note:'Stan pierwotny',evidence:'E-001'};
  const finding=findingFromQuestion(question,answer,'U-002','BAZ-1');
  answer.note='Ocena zmieniona';
  assert.equal(finding.assessment.note,'Stan pierwotny');
  assert.equal(questionSource(finding,programs).key,'BAZ-1');
  assert.equal(questionSource({questionId:question.id},programs),null);
  assert.equal(questionSource({questionId:question.id},{'BAZ-1':one}).key,'BAZ-1');
  assert.equal(questionSource({...finding,programKey:'BAZ-7'},programs),null);
});

test('ponowne sprawdzenie wymaga istniejącego dowodu, a nieudany wynik nie zamyka ustalenia', () => {
  const record={status:'doing'}, input={kind:'retest',actor:'Audytor',date:'2026-11-26',note:'Wynik w ustalonej próbie.',
    evidence:'e-001',outcome:'ineffective'};
  const today='2026-11-27';
  assert.ok(recordDecision(record,input,[],today).error);
  assert.ok(recordDecision(record,{...input,date:'2026-11-28'},['E-001'],today).error);
  const first=recordDecision(record,input,['E-001'],today).finding;
  assert.equal(record.status,'doing');
  assert.equal(first.status,'retest');
  assert.equal(first.decisions[0].evidence,'E-001');
  assert.equal(latestClosingDecision(first),null);
  const second=recordDecision(first,{...input,outcome:'effective'},['E-001'],today).finding;
  assert.equal(second.status,'closed');
  assert.equal(second.decisions.length,2);
  assert.equal(latestClosingDecision(second).outcome,'effective');
  assert.equal(latestClosingDecision({...second,status:'open'}),null);
});

test('akceptacja ryzyka zachowuje uzasadnienie i decyzję, a stary status sam nie tworzy nowego wpisu', () => {
  const input={kind:'acceptance',actor:'Osoba uprawniona',date:'2026-11-26',note:'Decyzja D-01 i uzasadnienie.'};
  const today='2026-11-27', old={status:'accepted',managementResponse:'Starsza notatka'};
  assert.equal(latestClosingDecision(old),null);
  assert.ok(recordDecision(old,{...input,actor:''},[],today).error);
  const finding=recordDecision(old,input,[],today).finding;
  assert.equal(finding.status,'accepted');
  assert.equal(finding.managementResponse,old.managementResponse);
  assert.equal(latestClosingDecision(finding).actor,'Osoba uprawniona');
  assert.equal(latestClosingDecision(finding).note,input.note);
});

test('wybór modułów i decyzje są zachowane po eksporcie oraz wczytaniu projektu ze schematem 3', () => {
  const project=newProject(defaults(),'projekt-1');
  project.learning.programs['BAZ-1']=learningProgram(starter);
  const module=sandbox.window.AUDIT_TEMPLATES.templates[1];
  project.learning.programs['KON-1']=learningProgram(module);
  project.learning.selected='BAZ-1';
  assert.deepEqual(Array.from(reportPrograms(project.learning)),['BAZ-1','KON-1']);
  project.learning.reportPrograms=null;
  assert.deepEqual(Array.from(reportPrograms(project.learning)),['BAZ-1']);
  project.learning.reportPrograms=['KON-1','BAZ-1','KON-1','nieaktualny'];
  const answer={status:'partial',note:'Próba',evidence:'E-001'};
  const finding=findingFromQuestion(starter.questions[0],answer,'U-001','BAZ-1');
  const accepted=recordDecision(finding,{kind:'acceptance',actor:'Właściciel',date:'2026-11-26',note:'Decyzja D-01'},[],'2026-11-27').finding;
  project.findings=[accepted];
  const reopened=normalizeV3(JSON.parse(JSON.stringify(project)),normalize);
  assert.deepEqual(Array.from(reportPrograms(reopened.learning)),['KON-1','BAZ-1']);
  assert.equal(reopened.findings[0].assessment.evidence,'E-001');
  assert.equal(reopened.findings[0].decisions[0].note,'Decyzja D-01');
  reopened.learning.reportPrograms=[];
  assert.deepEqual(Array.from(reportPrograms(reopened.learning)),[]);
});

test('widok działań filtruje według właściciela, terminu i statusu', () => {
  const entries=[
    {id:'U-002',owner:'IT',due:'2026-12-01',status:'doing'},
    {id:'U-010',owner:'IT',due:'2026-11-20',status:'retest'},
    {id:'U-003',owner:'IT',due:'2026-11-20',status:'closed'},
    {id:'U-004',owner:'',due:'',status:'open'}
  ];
  const list=(owner,period)=>Array.from(actionRows(entries,owner,period,'2026-11-26','2026-12-03'),item=>item.id);
  assert.deepEqual(list('IT','overdue'),['U-010']);
  assert.deepEqual(list('IT','soon'),['U-002']);
  assert.deepEqual(list(null,'open'),['U-010','U-002','U-004']);
  assert.deepEqual(list('','missing'),['U-004']);
  assert.deepEqual(list('IT','all'),['U-003','U-010','U-002']);
});


test('moduł NIS2 i przygotowanie przechodzą przez zapis, a wyłączenie modułu zachowuje jego oceny', () => {
  const project=newProject(defaults(),'projekt-1','auditor');
  const module=sandbox.window.AUDIT_TEMPLATES.templates.find(template=>template.id==='NIS2');
  const key='NIS2-1';
  const question=module.questions[0];
  project.learning.programs[key]=learningProgram(module);
  project.learning.programs[key].answers[question.id]={status:'partial',note:'Brak przeglądu',evidence:'E-001'};
  project.learning.selected=key;
  project.learning.pausedPrograms=[key,key,'nieznany'];
  project.learning.preparation={sample:'Trzy konta',interview:'Rozmowa z IT',ignored:'Nadmiarowe pole'};

  const restored=normalizeV3(JSON.parse(JSON.stringify(project)),normalize);
  assert.equal(restored.mode,'auditor');
  assert.deepEqual({...restored.learning.preparation},{sample:'Trzy konta',interview:'Rozmowa z IT'});
  assert.deepEqual(Array.from(restored.learning.pausedPrograms),[key]);
  assert.deepEqual(Array.from(reportPrograms(restored.learning)),[]);
  assert.equal(restored.learning.programs[key].answers[question.id].status,'partial');
  restored.learning.pausedPrograms=[];
  assert.deepEqual(Array.from(reportPrograms(restored.learning)),[key]);
});


test('rozpoznanie firmy przechodzi przez kopię JSON i walidację starszych projektów', () => {
  const project=newProject(defaults(),'projekt-1');
  const restore=()=>normalizeV3(JSON.parse(JSON.stringify(project)),normalize);
  assert.equal(restore().intake,null);
  delete project.intake;
  assert.equal(restore().intake,null);
  project.intake={name:'Firma testowa',entity:'enterprise',jurisdiction:'pl',awu:70,
    activities:['food-industrial','food-industrial','nieznane'],systems:['personal'],auditType:'ksc',dutiesRecent:'yes'};
  const data=restore().intake;
  assert.equal(data.name,'Firma testowa');
  assert.equal(data.awu,70);
  assert.deepEqual(Array.from(data.activities),['food-industrial']);
  assert.deepEqual(Array.from(data.systems),['personal']);
  assert.equal(data.dutiesRecent,'yes');
  assert.equal(data.turnover,null);
});

test('profile ISO i SaaS są niezależne, a stare projekty zachowują indywidualnie wybrane moduły', () => {
  const {templates}=sandbox.window.AUDIT_TEMPLATES;
  const project=newProject(defaults(),'stary-projekt-iso');
  const former=learningProgram(templates.find(template=>template.id==='ISO27001-SZBI'));
  const questionId=former.template.questions[0].id;
  former.answers[questionId]={status:'partial',note:'Ocena sprzed dodania profili',evidence:''};
  project.learning.programs['ISO27001-SZBI-1']=former;
  project.learning.selected='ISO27001-SZBI-1';
  const restored=normalizeV3(JSON.parse(JSON.stringify(project)),normalize);
  assert.deepEqual(Array.from(activeProgramKeys(restored.learning)),['ISO27001-SZBI-1']);
  setAuditProfile(restored.learning,auditProfiles.iso27001,3,templates);
  setAuditProfile(restored.learning,auditProfiles.iso27002,2,templates);
  setAuditProfile(restored.learning,auditProfiles.cloud,2,templates);
  for(const [profile,level,count] of [[auditProfiles.iso27001,3,25],[auditProfiles.iso27002,2,15],[auditProfiles.cloud,2,20]]){
    assert.equal(auditProfileLevel(restored.learning,profile),level);
    const chosen=activeProgramKeys(restored.learning).map(key=>restored.learning.programs[key].template)
      .filter(template=>profile.ids.includes(template.id));
    assert.equal(chosen.reduce((total,template)=>total+template.questions.length,0),count);
  }
  setAuditProfile(restored.learning,auditProfiles.iso27001,0,templates);
  assert.equal(restored.learning.programs['ISO27001-SZBI-1'].answers[questionId].note,'Ocena sprzed dodania profili');
  assert.equal(auditProfileLevel(restored.learning,auditProfiles.iso27002),2);
  assert.equal(auditProfileLevel(restored.learning,auditProfiles.cloud),2);
  assert.deepEqual(Array.from(profileModules(auditProfiles.cloud,3)),[]);
  assert.equal(restored.learning.estimateScope,'standard');
  restored.learning.estimateScope='complex';
  assert.equal(normalizeV3(JSON.parse(JSON.stringify(restored)),normalize).learning.estimateScope,'complex');
});

test('szacunek kosztu uwzględnia zakres, złożoność i pytania własne bez podwójnego zliczania modułu', () => {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/audit-estimate.js'), 'utf8'), sandbox);
  const {estimateAudit}=sandbox.window.AUDIT_ESTIMATE;
  const cloud=sandbox.window.AUDIT_TEMPLATES.templates.find(template=>template.id==='CLOUD');
  const advanced=sandbox.window.AUDIT_TEMPLATES.templates.find(template=>template.id==='CLOUD-ADV');
  assert.equal(estimateAudit([],'standard'),null);
  const focused=estimateAudit([cloud],'focused');
  const standard=estimateAudit([cloud],'standard');
  const expanded=estimateAudit([cloud,advanced],'standard');
  const complex=estimateAudit([cloud,advanced],'complex');
  assert.ok(focused.net[1]<standard.net[1]);
  assert.ok(expanded.net[0]>standard.net[0]);
  assert.ok(complex.net[1]>expanded.net[1]);
  assert.deepEqual(estimateAudit([cloud,cloud],'standard'),standard);
  const custom=estimateAudit([{id:'OWN',questions:Array(10).fill({})}],'standard');
  assert.ok(custom.net[0]>0 && custom.days[1]>custom.days[0]);
});
