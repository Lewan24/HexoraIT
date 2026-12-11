/* Walidacja projektów schematu 2. Bez dostępu do DOM i pamięci przeglądarki. */
(() => {
  'use strict';
  const {normalizeIntake}=window.AUDIT_INTAKE;
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const text = value => typeof value === 'string' ? value : '';
  const choice = (value, allowed, fallback) => allowed.includes(value) ? value : fallback;
  const progress = ['new', 'progress', 'waiting', 'done', 'na'];
  const assessment = ['unassessed', 'conform', 'partial', 'nonconform', 'unknown', 'notapp'];
  const findingStatus = ['open', 'doing', 'retest', 'closed', 'accepted'];

  function dateOnly(value) {
    if (typeof value !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) || value.startsWith('0000')) return '';
    const date = new Date(value + 'T00:00:00.000Z');
    return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value ? value : '';
  }

  function timestamp(value) {
    if (typeof value !== 'string' || !dateOnly(value.slice(0, 10)) ||
        !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) return null;
    const date = new Date(value);
    return Number.isFinite(date.valueOf()) ? date.toISOString() : null;
  }

  function risk(value) {
    const number = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
    return Number.isFinite(number) ? Math.min(5, Math.max(1, Math.round(number))) : 3;
  }

  function fields(target, source, keys) {
    for (const key of keys) if (typeof source[key] === 'string') target[key] = source[key];
    return target;
  }

  function recordList(items, prefix, normalize) {
    if (items === undefined) return [];
    if (!Array.isArray(items) || !items.every(isRecord)) throw Error('Nieprawidłowa lista dowodów lub ustaleń.');
    const key = id => id.toLowerCase();
    const reserved = new Set(items.map(item => key(text(item.id).trim())));
    const used = new Set();
    let next = 1;
    return items.map(item => {
      let id = text(item.id).trim();
      if (!id || used.has(key(id))) {
        do { id = prefix + String(next++).padStart(3, '0'); } while (reserved.has(key(id)));
        reserved.add(key(id));
      }
      used.add(key(id));
      return { ...normalize(item), id };
    });
  }

  function normalizeProject(project, defaults, taskIds, requirementIds, blankTask) {
    if (!isRecord(project) || ![2, '2'].includes(project.schema))
      throw Error('Oczekiwano projektu w formacie 2.0.');
    for (const section of ['config', 'tasks', 'requirements', 'report']) {
      if (Object.hasOwn(project, section) && !isRecord(project[section]))
        throw Error('Nieprawidłowa sekcja projektu: ' + section);
    }
    const result = defaults();
    const config = project.config ?? {};
    fields(result.config, config, ['preset','name','org','lead','sponsor','type','depth','size','legal','legalEvidence','scope','exclusions','period','previous','targets']);
    for (const key of ['standards', 'topics']) {
      if (Array.isArray(config[key])) result.config[key] = config[key].filter(item => typeof item === 'string');
    }
    if (isRecord(config.tech)) {
      for (const key of Object.keys(result.config.tech)) if (typeof config.tech[key] === 'boolean') result.config.tech[key] = config.tech[key];
    }
    for (const [id, mode] of Object.entries(config.manual ?? {})) {
      if (taskIds.has(id) && ['include', 'exclude'].includes(mode)) result.config.manual[id] = mode;
    }
    for (const [id, item] of Object.entries(config.criterionManual ?? {})) {
      if (requirementIds.has(id) && isRecord(item) && ['include', 'exclude'].includes(item.mode))
        result.config.criterionManual[id] = { mode: item.mode, reason: text(item.reason) };
    }
    for (const [id, task] of Object.entries(project.tasks ?? {})) {
      if (!taskIds.has(id)) continue;
      if (!isRecord(task)) throw Error('Nieprawidłowa karta zadania: ' + id);
      const item = fields(blankTask(), task, ['evidence', 'owner', 'sample', 'notes', 'reason']);
      item.status = choice(task.status, progress, 'new');
      item.assessment = choice(task.assessment, assessment, 'unassessed');
      item.checks = [0, 1, 2].map(index => task.checks?.[index] === true);
      item.verified = task.verified === true;
      result.tasks[id] = item;
    }
    for (const [id, requirement] of Object.entries(project.requirements ?? {})) {
      if (!requirementIds.has(id)) continue;
      if (!isRecord(requirement)) throw Error('Nieprawidłowe kryterium: ' + id);
      result.requirements[id] = {
        status: choice(requirement.status, assessment, 'unassessed'),
        applicability: choice(requirement.applicability, ['pending', 'yes', 'no'], 'pending'),
        evidence: text(requirement.evidence), notes: text(requirement.notes)
      };
    }
    result.evidence = recordList(project.evidence, 'E-', item => ({
      task: text(item.task), title: text(item.title), kind: text(item.kind), date: dateOnly(item.date),
      location: text(item.location), owner: text(item.owner), classification: text(item.classification), verified: item.verified === true,
      ...(typeof item.sample === 'string' && item.sample.trim() ? {sample:item.sample} : {})
    }));
    result.findings = recordList(project.findings, 'U-', item => ({
      task: text(item.task), title: text(item.title), criterion: text(item.criterion),
      observation: text(item.observation), evidence: text(item.evidence), impactText: text(item.impactText),
      likelihood: risk(item.likelihood), impact: risk(item.impact), action: text(item.action), owner: text(item.owner),
      due: dateOnly(item.due), status: choice(item.status, findingStatus, 'open'),
      managementResponse: text(item.managementResponse), retestEvidence: text(item.retestEvidence),
      ...(typeof item.questionId === 'string' ? { questionId: item.questionId } : {}),
      ...(typeof item.programKey === 'string' ? { programKey: item.programKey } : {}),
      ...(isRecord(item.assessment) ? { assessment: normalizeAnswer(item.assessment) } : {}),
      ...(Array.isArray(item.decisions) ? { decisions: item.decisions.map(normalizeDecision).filter(Boolean) } : {})
    }));
    const report = project.report ?? {};
    fields(result.report, report, ['classification', 'method', 'summary', 'limits', 'approved']);
    result.report.conclusion = choice(report.conclusion, ['none', 'limited', 'gaps', 'scoped'], 'none');
    if (typeof report.appendix === 'boolean') result.report.appendix = report.appendix;
    result.updated = timestamp(project.updated);
    result.changesSinceExport = Number.isSafeInteger(project.changesSinceExport) && project.changesSinceExport > 0 ? project.changesSinceExport : 0;
    return result;
  }

  const results = { unassessed:'Nie oceniono', conform:'Zgodne', partial:'Częściowo', nonconform:'Niezgodne', unknown:'Brak wystarczających dowodów', notapp:'Nie dotyczy' };
  const findingScales = { niskie:[1,3], średnie:[2,3], wysokie:[4,4] };
  const idPattern = /^[a-z0-9-]{1,80}$/i;
  const questionFields = ['id','area','question','why','how','evidence','risk','riskReason','recommendation','reference','permission'];

  function normalizeAnswer(answer) {
    return { status:Object.hasOwn(results,answer.status)?answer.status:'unassessed',
      note:text(answer.note), evidence:text(answer.evidence) };
  }

  function scoreStatus(answer) {
    if (!answer || (answer.status==='notapp' && !answer.note.trim())) return 'unassessed';
    return answer.status;
  }

  function evidenceReferences(value, known=[]) {
    const canonical = new Map(known.map(id=>[id.toLowerCase(),id]));
    const originals = text(value).split(/[,;\r\n]+/).map(id=>id.trim()).filter(Boolean);
    const ids = new Map();
    for (const entry of originals) {
      const parts = entry.split(/\s+/);
      // Starsze projekty dopuszczały również oddzielanie prostych ID spacją.
      const refs = !canonical.has(entry.toLowerCase()) && parts.every(id=>canonical.has(id.toLowerCase())||/^[a-z0-9]+(?:[-_][a-z0-9]+)+$/i.test(id))
        ? parts : [entry];
      for (const id of refs) {
        const key=id.toLowerCase();
        if (!ids.has(key)) ids.set(key,{ id:canonical.get(key)??id, known:canonical.has(key) });
      }
    }
    return [...ids.values()];
  }

  function reviewAnswer(question, answer, known) {
    const status=scoreStatus(answer);
    const issues=[];
    const refs=answer?.evidence.trim()?evidenceReferences(answer.evidence,known):[];
    if(answer?.status==='notapp' && status==='unassessed'){
      issues.push('Podaj powód wyłączenia. Do tego czasu pytanie liczy się jako nieocenione.');
    }else if(status==='unknown'){
      if(!answer.note.trim())issues.push('Opisz brakujące materiały lub ograniczenie próby.');
    }else if(status!=='unassessed' && status!=='notapp'){
      if(!answer.note.trim())issues.push('Dopisz, co sprawdzono i dlaczego wybrano tę ocenę.');
      if(!refs.length)issues.push('Dodaj dowód z rejestru. Jeśli materiału brakuje, opisz ograniczenie w uzasadnieniu.');
    }
    const missing=refs.filter(ref=>!ref.known).map(ref=>ref.id);
    if(missing.length)issues.push('Brak w rejestrze: '+missing.join(', ')+'.');
    const outcome=status==='conform' ? (issues.length?'unsupported':'confirmed') : status;
    return {status,outcome,issues,priorityOpen:question.risk==='wysokie'&&!['confirmed','notapp'].includes(outcome)};
  }

  function targetProgress(reviews) {
    const counts={confirmed:0,unsupported:0,partial:0,nonconform:0,unknown:0,unassessed:0,notapp:0,priorityOpen:0};
    for(const review of reviews){
      counts[review.outcome]++;
      if(review.priorityOpen)counts.priorityOpen++;
    }
    return {...counts,eligible:reviews.length-counts.notapp,assessed:reviews.length-counts.notapp-counts.unassessed-counts.unknown};
  }

  function questionSource(finding, programs) {
    if (!finding.questionId) return null;
    const candidates = Object.entries(programs).filter(([key])=>!finding.programKey||key===finding.programKey)
      .map(([key,program])=>({key,program,question:program.template.questions.find(item=>item.id===finding.questionId)}))
      .filter(item=>item.question);
    return candidates.length===1?candidates[0]:null;
  }

  const programKey=template=>template.id+'-'+template.version;
  const auditProfiles={
    nis2:{name:'NIS2 / KSC',ids:['NIS2','NIS2-OPS','NIS2-KSC'],
      help:'Podstawowy rozpoznaje luki. Rozszerzony sprawdza zabezpieczenia na próbkach. Kompleksowy obejmuje także wybrane obowiązki KSC i zgłoszenia.'},
    iso27001:{name:'ISO/IEC 27001',ids:['ISO27001','ISO27001-SZBI','ISO27001-MAT'],
      help:'Podstawowy rozpoznaje stan SZBI. Rozszerzony ocenia przykładowe dowody. Kompleksowy sprawdza ciągłość działania systemu zarządzania na przestrzeni kilku okresów.'},
    iso27002:{name:'ISO/IEC 27002',ids:['ISO27002','ISO27002-OPS','ISO27002-VERIFY'],
      help:'Podstawowy przegląda wybrane zabezpieczenia. Rozszerzony sprawdza stosowanie kontroli. Kompleksowy ocenia skuteczność, wyjątki i powtórne weryfikacje.'},
    cloud:{name:'Chmura i SaaS',ids:['CLOUD','CLOUD-ADV'],
      help:'Podstawowy obejmuje konfigurację i odpowiedzialność. Rozszerzony dodaje kontrolę dostępu awaryjnego, integracji, zmian i sytuacji kryzysowych.'}
  };
  const profileModuleIds=new Set(Object.values(auditProfiles).flatMap(profile=>profile.ids));
  function profileModules(profile, value) {
    const level=Number(value);
    return Number.isInteger(level)&&level>0&&level<=profile.ids.length?profile.ids.slice(0,level):[];
  }
  const ownQuestionProgram={
    id:'OWN',version:1,level:2,name:'Pytania własne',
    description:'Pytania dotyczące tego projektu.',audience:'Audyt wewnętrzny',
    learning:'Ocena kryteriów właściwych dla organizacji.',duration:'Według zakresu',
    areas:[{id:'own',name:'Pytania własne'}],questions:[]
  };
  const ownQuestionKey=programKey(ownQuestionProgram);
  const activeProgramKeys=learning=>Object.keys(learning.programs).filter(key=>!learning.pausedPrograms?.includes(key));

  function reportPrograms(learning) {
    const keys=learning.reportPrograms==='all' ? Object.keys(learning.programs)
      : learning.reportPrograms??(learning.selected?[learning.selected]:[]);
    return keys.filter(key=>Object.hasOwn(learning.programs,key)&&!learning.pausedPrograms?.includes(key));
  }

  function normalizeDecision(value) {
    if (!isRecord(value)) return null;
    const date=dateOnly(value.date), actor=text(value.actor).trim(), note=text(value.note).trim();
    if (!date || !actor || !note) return null;
    if (value.kind==='acceptance') return {kind:value.kind,date,actor,note};
    const evidence=text(value.evidence).trim();
    if (value.kind!=='retest' || !['effective','ineffective'].includes(value.outcome) || !evidence) return null;
    return {kind:value.kind,date,actor,note,outcome:value.outcome,evidence};
  }

  function recordDecision(finding, value, knownEvidence, today) {
    const decision=normalizeDecision(value);
    if (!decision || decision.date>today) return { error:'Podaj osobę, datę bez przyszłych dni i opis decyzji. Przy sprawdzeniu podaj także wynik oraz dowód.' };
    if (decision.kind==='retest') {
      const refs=evidenceReferences(decision.evidence,knownEvidence);
      if (!refs.length || refs.some(ref=>!ref.known)) return { error:'Podaj co najmniej jeden istniejący identyfikator z rejestru dowodów.' };
      decision.evidence=refs.map(ref=>ref.id).join(', ');
    }
    const status=decision.kind==='acceptance'?'accepted':decision.outcome==='effective'?'closed':'retest';
    return { finding:{...finding,status,decisions:[...(finding.decisions??[]),decision]} };
  }

  function latestClosingDecision(finding) {
    const last=finding.decisions?.at(-1);
    return (finding.status==='closed'&&last?.kind==='retest'&&last.outcome==='effective')||
      (finding.status==='accepted'&&last?.kind==='acceptance') ? last : null;
  }

  function actionRows(findings, owner, period, today, through) {
    return findings.filter(item=>{
      if (owner!==null && item.owner.trim()!==owner) return false;
      if (period==='all') return true;
      if (['closed','accepted'].includes(item.status)) return false;
      if (period==='missing') return !item.due;
      if (period==='overdue') return Boolean(item.due&&item.due<today);
      if (period==='soon') return Boolean(item.due&&item.due>=today&&item.due<=through);
      return true;
    }).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||a.id.localeCompare(b.id,'pl',{numeric:true}));
  }

  function findingFromQuestion(question, answer, id, programKey) {
    if (!['partial','nonconform'].includes(answer?.status)) return null;
    const [likelihood,impact] = findingScales[question.risk];
    return {
      id, questionId:question.id, ...(programKey?{programKey}:{}), assessment:normalizeAnswer(answer),
      task:question.id, title:question.question,
      criterion:question.reference, observation:results[answer.status]+(answer.note.trim()?' — '+answer.note.trim():' — uzupełnij opis na podstawie dowodu.'),
      evidence:answer.evidence, likelihood, impact, impactText:question.riskReason,
      action:question.recommendation, owner:'', due:'', status:'open', managementResponse:'', retestEvidence:''
    };
  }

  function riskLevel(product) {
    return product>=17?'Krytyczne':product>=10?'Wysokie':product>=5?'Umiarkowane':'Niskie';
  }

  function learningProgram(template) {
    return { template:structuredClone(template), answers:{} };
  }

  function ensureProgram(learning, template) {
    const key=programKey(template);
    if(!Object.hasOwn(learning.programs,key))learning.programs[key]=learningProgram(template);
    return key;
  }

  function auditProfileLevel(learning, profile) {
    return activeProgramKeys(learning).reduce((level,key)=>
      Math.max(level,profile.ids.indexOf(learning.programs[key].template.id)+1),0);
  }

  function setAuditProfile(learning,profile,value,catalog) {
    const active=new Set(activeProgramKeys(learning));
    const saved=Object.entries(learning.programs).filter(([,program])=>profile.ids.includes(program.template.id));
    const enabled=profileModules(profile,value).map(id=>{
      const versions=saved.filter(([,program])=>program.template.id===id);
      return versions.find(([key])=>active.has(key))?.[0]??versions[0]?.[0]??
        ensureProgram(learning,catalog.find(template=>template.id===id));
    });
    const paused=new Set(learning.pausedPrograms);
    for(const [key] of saved)paused.add(key);
    for(const key of enabled)paused.delete(key);
    learning.pausedPrograms=[...paused];
    const available=activeProgramKeys(learning);
    if(!available.includes(learning.selected))learning.selected=enabled[0]??available[0]??null;
  }

  function estimateScope(value){
    return ['focused','standard','complex'].includes(value)?value:'standard';
  }

  function addOwnQuestion(learning, fields) {
    const question=text(fields.question).trim();
    if(!question)return null;
    const key=ensureProgram(learning,ownQuestionProgram);
    const questions=learning.programs[key].template.questions;
    const ids=new Set(questions.map(item=>item.id));
    let number=questions.length+1, id;
    do{id='OWN-'+String(number++).padStart(3,'0');}while(ids.has(id));
    const item={
      id,area:'own',question,
      risk:Object.hasOwn(findingScales,fields.risk)?fields.risk:'średnie',
      reference:text(fields.reference).trim()||'Kryterium własne projektu',
      target:text(fields.target).trim(),
      why:'Pytanie dodane do zakresu tego projektu.',
      how:'Zapisz zakres i sposób sprawdzenia w uzasadnieniu oceny.',
      evidence:text(fields.evidence).trim()||'Zapis obserwacji lub materiał źródłowy powiązany z oceną.',
      riskReason:'Oceń możliwy skutek w kontekście badanego procesu.',
      recommendation:'Uzgodnij działanie na podstawie ustaleń z próby.',
      permission:'read'
    };
    questions.push(item);
    learning.pausedPrograms=learning.pausedPrograms.filter(item=>item!==key);
    learning.selected=key;
    return item;
  }

  function normalizeLearning(value) {
    if (!isRecord(value) || !isRecord(value.programs)) throw Error('Nieprawidłowy zapis pytań.');
    const programs = {};
    for (const [key,program] of Object.entries(value.programs)) {
      const t = program?.template;
      if (!isRecord(t) || !idPattern.test(text(t.id)) || !Number.isSafeInteger(t.version) ||
          t.version<1 || key!==t.id+'-'+t.version || ![1,2,3].includes(t.level) ||
          !Array.isArray(t.areas) || !Array.isArray(t.questions) || !isRecord(program.answers) ||
          !t.areas.length || !t.questions.length)
        throw Error('Nieprawidłowy szablon zapisany w projekcie.');
      const areas = new Set();
      const safeAreas = t.areas.map(area => {
        if (!idPattern.test(text(area?.id)) || areas.has(area.id) || !text(area.name).trim())
          throw Error('Nieprawidłowy obszar w szablonie.');
        areas.add(area.id);
        return fields({},area,['id','name']);
      });
      const ids = new Set(), answers = {};
      const questions = t.questions.map(question => {
        if (!idPattern.test(text(question?.id)) || ids.has(question.id) || !areas.has(question.area) ||
            !questionFields.every(field=>text(question[field]).trim()) || question.permission!=='read' ||
            !Object.hasOwn(findingScales,question.risk))
          throw Error('Nieprawidłowe pytanie w zapisanym szablonie.');
        ids.add(question.id);
        const answer = program.answers[question.id];
        if (isRecord(answer)) answers[question.id] = normalizeAnswer(answer);
        return fields({},question,[...questionFields,'target']);
      });
      programs[key] = { template:{
        ...fields({},t,['id','name','description','audience','learning','duration']),
        version:t.version, level:t.level, areas:safeAreas, questions
      }, answers };
    }
    if (value.selected!==null && !Object.hasOwn(programs,value.selected)) throw Error('Brak wybranego szablonu w zapisie.');
    const knownKeys=keys=>Array.isArray(keys)
      ? [...new Set(keys.filter(key=>typeof key==='string'&&Object.hasOwn(programs,key)))] : [];
    const reportPrograms=value.reportPrograms==='all'?'all':Array.isArray(value.reportPrograms)?knownKeys(value.reportPrograms):null;
    const preparation=fields({},isRecord(value.preparation)?value.preparation:{},['contacts','materials','interview','sample']);
    return { selected:value.selected, programs, reportPrograms, estimateScope:estimateScope(value.estimateScope), pausedPrograms:knownKeys(value.pausedPrograms).filter(key=>key!==ownQuestionKey),
      preparation, consent:text(value.consent), step:Number.isInteger(value.step) ? Math.max(0,Math.min(6,value.step)) : 0 };
  }

  function newProject(legacy,id,mode='learning') {
    if (!idPattern.test(text(id))) throw Error('Nieprawidłowy identyfikator projektu.');
    // W schemacie 3 pole mode zachowuje preferowany format raportu.
    return { ...legacy, schema:3, id, mode, auditDate:'', demo:false, intake:null,
      learning:{ selected:null, programs:{}, reportPrograms:'all', pausedPrograms:[], preparation:{}, consent:'', step:0, estimateScope:'standard' } };
  }

  function migrateProject(project,normalizeLegacy,id) {
    return newProject(normalizeLegacy(project),id,'auditor');
  }

  function normalizeV3(project,normalizeLegacy) {
    if (!isRecord(project) || project.schema!==3 || !idPattern.test(text(project.id)) ||
        !['learning','auditor'].includes(project.mode))
      throw Error('Nieprawidłowy projekt w formacie 3.');
    return { ...normalizeLegacy({ ...project,schema:2 }), schema:3, id:project.id, mode:project.mode,
      auditDate:dateOnly(project.auditDate), demo:project.demo===true, ...(project.demo===true&&project.demoKind==='showcase'?{demoKind:'showcase'}:{}), intake:normalizeIntake(project.intake), learning:normalizeLearning(project.learning) };
  }

  function normalizeWorkspace(value,normalizeLegacy) {
    if (!isRecord(value) || value.schema!==3 || !Array.isArray(value.projects) ||
        !Number.isSafeInteger(value.revision) || value.revision<0)
      throw Error('Nieprawidłowa lista projektów.');
    const projects = value.projects.map(project=>normalizeV3(project,normalizeLegacy));
    const ids = new Set(projects.map(project=>project.id));
    if (ids.size!==projects.length || (projects.length ? !ids.has(value.activeId) : value.activeId!==null))
      throw Error('Nieprawidłowe identyfikatory na liście projektów.');
    return { schema:3, revision:value.revision, activeId:value.activeId, projects };
  }

  window.AUDIT_PROJECT_DATA = { normalizeProject, dateOnly, risk, reviewAnswer, targetProgress, findingFromQuestion, riskLevel, results,
    learningProgram, ensureProgram, newProject, migrateProject, normalizeV3, normalizeWorkspace,
    scoreStatus, evidenceReferences, questionSource, programKey, activeProgramKeys, reportPrograms, recordDecision, latestClosingDecision, actionRows,
    addOwnQuestion, ownQuestionKey, auditProfiles, profileModuleIds, profileModules, auditProfileLevel, setAuditProfile, estimateScope };
})();
