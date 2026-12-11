(() => {
  'use strict';
  const { templates, targetForQuestion } = window.AUDIT_TEMPLATES;
  const { materials, answers: demoAnswers } = window.AUDIT_DEMO;
  const { reviewAnswer, targetProgress, results, findingFromQuestion, riskLevel, scoreStatus, evidenceReferences, questionSource, ensureProgram, programKey, activeProgramKeys, reportPrograms, latestClosingDecision, addOwnQuestion, ownQuestionKey, auditProfiles, profileModuleIds, profileModules, auditProfileLevel, setAuditProfile, estimateScope } = window.AUDIT_PROJECT_DATA;
  const steps = [
    ['Zakres i zgoda','Wybierz moduły, opisz granice i zapisz, kto uzgodnił przegląd.','#modules'],
    ['Wywiad i materiały','Zaplanuj rozmowy, zbierz materiały i zapisz dobór próby.','#prepare'],
    ['Pytania i oceny','Oceń tylko to, co wynika z informacji i dowodów.','#audit/pytania'],
    ['Dowody','Zapisz identyfikatory, daty i źródła.','#evidence'],
    ['Ustalenia','Opisz zaobserwowane braki, ich wpływ i zalecenia.','#findings'],
    ['Raport','Opisz zakres, ograniczenia i najważniejsze wyniki prostym językiem.','#report'],
    ['Plan naprawczy','Przypisz właściciela i termin. Zapisz wynik sprawdzenia poprawki.','#findings/actions']
  ];
  const {terms,inline,decorate}=window.AUDIT_SUPPORT;
  const isExercise=state=>state.demo&&state.demoKind!=='showcase';
  const progressMethod='Cel przeglądu to potwierdzenie wszystkich pytań objętych zakresem. „Zgodne” liczy się po dodaniu uzasadnienia i dowodu z rejestru. Uzasadnione „Nie dotyczy” odpada z zakresu. Licznik opisuje listę i zbadaną próbę.';
  const moduleMethods={
    NIS2:['Lista obejmuje wybrane praktyki. Pełna ocena wymaga ustalenia obowiązków mających zastosowanie i sprawdzenia środków proporcjonalnych do ryzyka. Dyrektywa nie określa progu zaliczenia.','https://eur-lex.europa.eu/eli/dir/2022/2555/oj'],
    'NIS2-OPS':['Dobierz próbę do ryzyka i zależności usług. Sprawdź zapisy działania kontroli, decyzje o wyjątkach i wyniki powtórnych prób.','https://eur-lex.europa.eu/eli/dir/2022/2555/oj'],
    'NIS2-KSC':['Przegląd wewnętrzny obejmuje wybrane obowiązki. Udokumentuj zastosowanie wymagań, wyjątki sektorowe i terminy właściwe dla podmiotu.','https://www.gov.pl/web/baza-wiedzy/nowelizacja-ustawy-o-krajowym-systemie-cyberbezpieczenstwa-ksc---obowiazki-podmiotow-kluczowych-i-waznych'],
    ISO27001:['Lista wstępna obejmuje wybrane pytania o SZBI. Pełna ocena obejmuje wymagania rozdziałów 4–10 w zakresie SZBI i dobór zabezpieczeń wynikający z ryzyka oraz deklaracji stosowania. Norma nie przewiduje zaliczenia za procent pytań.','https://webstore.iec.ch/en/publication/79694'],
    ISO27002:['Wynik dotyczy sprawdzonych zabezpieczeń. ISO/IEC 27002 podaje wskazówki do ich doboru i wdrażania. Zestaw dostosowuje się do ryzyka i zakresu.','https://www.iso.org/standard/75652.html'],
    'ISO27001-SZBI':['Pytania pomagają dobrać dowody działania SZBI. Kryteria przeglądu uzgodnij na podstawie właściwego wydania normy, zakresu i deklaracji stosowania.','https://www.iso.org/standard/27001'],
    'ISO27001-MAT':['Prześledź decyzje i wyniki w kolejnych cyklach SZBI. Dobierz próbę do zakresu i uzgodnionych wymagań.','https://www.iso.org/standard/27001'],
    'ISO27002-OPS':['Sprawdź na próbkach stosowanie wybranych zabezpieczeń odpowiednich do ryzyka.','https://www.iso.org/standard/75652.html'],
    'ISO27002-VERIFY':['Porównaj wyniki w kilku okresach lub usługach i sprawdź skuteczność działań po wykryciu odstępstw.','https://www.iso.org/standard/75652.html'],
    'CLOUD-ADV':['Porównaj konfiguracje dzierżaw, sprawdzaj odzyskanie i kontroluj rolę integracji w zdarzeniach.','https://www.cisa.gov/resources-tools/services/secure-cloud-business-applications-scuba-project'],
    CLOUD:['Dobierz zakres do używanych usług i podziału obowiązków z dostawcami. Odniesienia do NIST CSF 2.0 wskazują obszary praktyk.','https://www.nist.gov/itl/smallbusinesscyber/quick-start-guides'],
    SUPPLY:['Zacznij od dostawców o największym wpływie na dostępność usług, bezpieczeństwo danych i obsługę incydentów.','https://csrc.nist.gov/pubs/sp/1305/final'],
    RODO:['Sprawdź, które obowiązki mają zastosowanie do badanych operacji i roli organizacji. Przy ocenie naruszenia udokumentuj przesłanki decyzji, także gdy zgłoszenie nie jest wymagane.','https://eur-lex.europa.eu/eli/reg/2016/679/oj?locale=PL'],
    KRI:['Ustal zastosowanie wymagań dla systemów obsługujących zadania publiczne. Moduł obejmuje wybrane kontrole z § 19–20.','https://eli.gov.pl/eli/DU/2024/773/ogl']
  };
  const answerDefaults=()=>({status:'unassessed',note:'',evidence:''});
  const coverage=metric=>`${metric.assessed} z ${metric.eligible} ocenionych · ${metric.notapp} nie dotyczy`;
  const progressLabel=metric=>metric.eligible?`${metric.confirmed} z ${metric.eligible} potwierdzonych`:'Brak pytań do potwierdzenia';
  const progressDetails=metric=>`${metric.partial} częściowo · ${metric.nonconform} niezgodne · ${metric.unsupported} zgodnych do uzupełnienia · ${metric.unknown} bez wystarczających dowodów · ${metric.unassessed} nieocenionych · ${metric.notapp} nie dotyczy`;
  const answerLabel=(answer,review)=>{
    const draft=review.outcome==='unsupported'||(answer.status==='notapp'&&review.status==='unassessed')||(answer.status==='unknown'&&review.issues.length);
    return results[answer.status]+(draft?' · do uzupełnienia':'');
  };
  const priorityLabels={wysokie:'Wysoki',średnie:'Średni',niskie:'Niski'};
  const profileLabels=['Wyłączony','Podstawowy','Rozszerzony','Kompleksowy'];
  const {estimateAudit,dayRate,references:priceReferences}=window.AUDIT_ESTIMATE;
  const money=new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN',maximumFractionDigits:0});
  const number=new Intl.NumberFormat('pl-PL',{maximumFractionDigits:2});
  const questionPlural=new Intl.PluralRules('pl');
  const questionCount=count=>count+' '+({one:'pytanie',few:'pytania'}[questionPlural.select(count)]??'pytań');
  const stagesByView={modules:0,prepare:1,audit:2,evidence:3,findings:4,report:5};
  const statusTone={confirmed:'good',partial:'warn',nonconform:'bad',unsupported:'warn',unknown:'warn',notapp:'info'};
  const readinessInterview={
    NIS2:'Z kierownictwem omów odpowiedzialność i jedną usługę krytyczną dla firmy. Z IT prześledź ostatni incydent i zależność od jednego dostawcy.',
    'NIS2-OPS':'Poproś IT o wyniki odtworzenia, obsłużone alerty, przykładową zmianę dostępu i dowód sprawdzenia poprawki.',
    'NIS2-KSC':'Z właścicielem SZBI przejrzyj kwalifikację, mapę obowiązków i próbę obsługi incydentu od klasyfikacji po zapis decyzji.',
    ISO27001:'Z właścicielem SZBI przejdź przez zakres, jeden wpis ryzyka, deklarację stosowania i decyzję kierownictwa.',
    ISO27002:'Z IT i właścicielem procesu wybierz przykłady dostępu, zmian konfiguracji oraz zabezpieczeń dostawcy. Porównaj zasady z praktyką.'
  };
  const labelRisk=value=>riskLevel(value.likelihood*value.impact);
  const reportStyles='.short-page{overflow-wrap:anywhere}.short-page h2,.short-page h3{break-after:avoid}.short-page table{margin:.5em 0 1em}.short-chart{display:block;width:100%;height:auto;max-height:135mm}.short-page .pdf-table tr,.report-module,.report-trace{break-inside:avoid}.short-page a{color:#125570;text-decoration:underline}@media print{.short-page+.short-page{break-before:page}.short-page tr,.short-page li{break-inside:avoid}}';

  function createLearningUI({ h, getState, hasProject, save, go, nextEvidenceId, nextFindingId, refreshRecords }) {
    const v=id=>document.getElementById(id);
    const activeProgram=()=>getState().learning.programs[getState().learning.selected]??null;
    let filterContext='', pendingEvidence=null, pickedQuestion=null;
    const statePrograms=()=>getState().learning.programs;
    const explain=value=>inline(value,h);
    const knownEvidence=()=>[...getState().evidence.map(item=>item.id),...(isExercise(getState())?materials.map(([id])=>id):[])];
    const matchesFinding=(finding,id,key)=>finding.questionId===id && questionSource(finding,statePrograms())?.key===key;

    function questionWarning(issues) {
      return issues.length?`<ul class="question-warning">${issues.map(issue=>`<li>${h(issue)}</li>`).join('')}</ul>`:'';
    }

    function jumpToQuestion(id) {
      const program=activeProgram();
      if(!program?.template.questions.some(question=>question.id===id))return false;
      if(!v('answer-'+id)){
        clearQuestionFilters();
        renderQuestions(program);
      }
      focusOnScreen('answer-'+id);
      return true;
    }

    function metrics(program,known) {
      const reviews=program.template.questions.map(question=>({
        area:question.area,...reviewAnswer(question,program.answers[question.id],known)
      }));
      return {
        total:targetProgress(reviews),
        incomplete:reviews.filter(review=>review.issues.length).length,
        areas:program.template.areas.map(area=>({
          name:area.name, ...targetProgress(reviews.filter(review=>review.area===area.id))
        }))
      };
    }

    function moduleMethod(template) {
      const method=Object.hasOwn(moduleMethods,template.id)?moduleMethods[template.id]:null;
      if(!method)return '';
      return `<p>${h(method[0])} <a href="${h(method[1])}" target="_blank" rel="noopener noreferrer">Źródło</a>
        ${template.id==='RODO'?'<a href="https://uodo.gov.pl/pl/525/2581" target="_blank" rel="noopener noreferrer">UODO – ocena i zgłaszanie naruszeń</a>':''}</p>`;
    }

    function renderGuide(){
      const state=getState(), active=hasProject();
      const index=state.learning.step;
      const groups=[
        ['Przygotowanie', '<a href="#intake"><b>Rozpoznanie firmy</b><span>Ustal profil, wymagania i wykonawcę.</span></a>', [0,1]],
        ['Ocena i dowody', '', [2,3]],
        ['Wyniki i poprawki', '', [4,5,6]]
      ];
      v('guide-steps').innerHTML=groups.map(([title,first,items])=>`
        <section class="panel guide-group"><h3>${h(title)}</h3>${first}
        ${items.map(i=>{
          const [name,detail,href]=steps[i];
          return `<a href="${active?href:'#projects'}" data-guide-step="${i}"${active&&i===index?' aria-current="step"':''}><b>${h(name)}</b><span>${h(detail)}</span></a>`;
        }).join('')}</section>`).join('');
      v('continue-audit').hidden=!active;
      v('continue-audit').href=steps[index][2];
      v('continue-stage').textContent=steps[index][0];
      v('home-new').classList.toggle('dashboard-primary',!active);
      v('home-project').hidden=!active;
      if(!active)return;
      const activeKeys=activeProgramKeys(state.learning);
      const known=knownEvidence();
      const progress=targetProgress(activeKeys.flatMap(key=>{
        const program=state.learning.programs[key];
        return program.template.questions.map(question=>reviewAnswer(question,program.answers[question.id],known));
      }));
      v('home-project-name').textContent=state.config.name||'Projekt bez nazwy';
      v('home-project-org').textContent=state.config.org;
      v('home-progress').hidden=!progress.eligible;
      v('home-progress-bar').max=progress.eligible||1;
      v('home-progress-bar').value=progress.assessed;
      v('home-progress-label').textContent=progress.assessed+' z '+progress.eligible+' ocenionych pytań';
      v('home-stats').innerHTML=[
        ['Moduły',activeKeys.filter(key=>key!==ownQuestionKey).length],['Dowody',state.evidence.length],
        ['Otwarte ustalenia',state.findings.filter(item=>!['closed','accepted'].includes(item.status)).length]
      ].map(([label,count])=>`<div><dt>${h(label)}</dt><dd>${count}</dd></div>`).join('');
    }

    function rememberStage(view,anchor){
      const step=view==='findings'&&anchor==='actions'?6:stagesByView[view];
      const {learning}=getState();
      if(!hasProject()||anchor==='new'||step===undefined||learning.step===step)return;
      learning.step=step;
      save({navigation:true});
    }

    function moduleChoices(learning=null, chosen=[templates[0].id]) {
      const saved=Object.entries(learning?.programs??{}).filter(([key])=>key!==ownQuestionKey).map(([key,program])=>[key,program.template]);
      const savedIds=new Set(saved.map(([,template])=>template.id));
      const options=[...saved,...templates.filter(template=>!savedIds.has(template.id)).map(template=>[programKey(template),template])];
      const active=new Set(learning?activeProgramKeys(learning):templates.filter(template=>chosen.includes(template.id)).map(programKey));
      const activeIds=options.filter(([key])=>active.has(key)).map(([,template])=>template.id);
      function profileChoice(key,profile){
        const stages=profile.ids.map(id=>templates.find(template=>template.id===id));
        const activeParts=activeIds.filter(id=>profile.ids.includes(id));
        const level=learning?auditProfileLevel(learning,profile):Math.max(0,...chosen.map(id=>profile.ids.indexOf(id)+1));
        const custom=learning&&(level!==activeParts.length||profile.ids.slice(0,level).some(id=>!activeParts.includes(id)));
        const helpId=(learning?'scope-':'new-')+key+'-help';
        return `<div class="audit-profile">
          <label class="field">Poziom przeglądu ${h(profile.name)}
            <select name="${key}-profile" data-profile="${key}" aria-describedby="${helpId}">
              ${custom?'<option value="" selected disabled>Własny zestaw z zapisanego projektu</option>':''}
              ${profileLabels.slice(0,stages.length+1).map((label,index)=>
                `<option value="${index}"${!custom&&level===index?' selected':''}>${h(key==='nis2'&&index===0?'Bez NIS2':label)}${index?' · '+questionCount(stages.slice(0,index).reduce((count,template)=>count+template.questions.length,0)):''}</option>`).join('')}
            </select>
          </label>
          <p class="storage-note" id="${helpId}">${h(profile.help)}</p>
        </div>`;
      }
      return [[1,'Audyt podstawowy'],[2,'Przeglądy tematyczne'],[3,'Wymagania i standardy']].map(([level,label])=>`
        <div class="module-group" role="group" aria-label="${h(label)}"><h3>${h(label)}</h3>
          ${Object.entries(auditProfiles).filter(([,profile])=>templates.find(template=>template.id===profile.ids[0]).level===level)
            .map(([key,profile])=>profileChoice(key,profile)).join('')}
          ${options.filter(([,template])=>template.level===level&&!profileModuleIds.has(template.id)).map(([key,template])=>`
            <label class="choice module-choice"><input type="checkbox" name="program" value="${h(key)}"${active.has(key)?' checked':''}>
              <span><b>${h(template.name)}</b><small>${h(template.description)}</small></span>
              <small>${questionCount(template.questions.length)} · ${h(template.duration)}</small>
            </label>`).join('')}
        </div>`).join('');
    }

    function templatesFromScope(data){
      const ids=new Set(Object.entries(auditProfiles).flatMap(([key,profile])=>profileModules(profile,data.get(key+'-profile'))));
      const picked=new Set(data.getAll('program'));
      return templates.filter(template=>profileModuleIds.has(template.id)?ids.has(template.id):picked.has(programKey(template)));
    }

    function estimateControls(box,complexity){
      box.innerHTML=`<h3>Orientacyjny koszt audytu zewnętrznego</h3>
        <label class="field">Środowisko objęte audytem
          <select name="estimate-scope">
            <option value="focused">Jedna lokalizacja, kilka kluczowych systemów</option>
            <option value="standard">Typowe MŚP, systemy lokalne i SaaS</option>
            <option value="complex">Wiele lokalizacji, systemów lub dostawców</option>
          </select>
        </label>
        <div data-estimate-output aria-live="polite"></div>
        <details><summary>Założenia i przykładowe ceny</summary>
          <p>Model Studio przyjmuje ${money.format(dayRate[0])}–${money.format(dayRate[1])} netto za roboczodzień. Nakład zależy od wybranych części audytu i skali środowiska. Przygotowanie i raport liczą się raz dla projektu.</p>
          <p>Szacunek dotyczy przeglądu, wywiadów, próbkowania i raportu. Certyfikację, formalny audyt ustawowy, testy penetracyjne, dojazdy i wdrożenia wycenia się osobno.</p>
          <p>Przykłady z publicznych cenników sprawdzonych w grudniu 2026 r.</p>
          <ul>${priceReferences.map(ref=>`<li><a href="${h(ref.url)}" target="_blank" rel="noopener noreferrer">${h(ref.label)}</a> · ${h(ref.detail)}</li>`).join('')}</ul>
        </details>`;
      box.querySelector('select').value=estimateScope(complexity);
    }

    function updateEstimate(box,selected,complexity){
      const estimate=estimateAudit(selected,complexity);
      box.querySelector('[data-estimate-output]').innerHTML=estimate
        ?`<p class="estimate-amount">${money.format(estimate.net[0])}–${money.format(estimate.net[1])} netto</p>
          <p class="storage-note">Około ${number.format(estimate.days[0])}–${number.format(estimate.days[1])} roboczodni pracy zewnętrznej.</p>`
        :'<p class="storage-note">Wybierz zakres, aby zobaczyć szacunek.</p>';
    }

    function updateProjectEstimate(){
      const data=new FormData(v('project-form'));
      updateEstimate(v('new-estimate'),templatesFromScope(data),data.get('estimate-scope'));
    }

    function prepareProjectEstimate(editing){
      const box=v('new-estimate');
      box.hidden=editing;
      if(editing)return;
      estimateControls(box,'standard');
      updateProjectEstimate();
    }

    function updateScopeEstimate(learning){
      updateEstimate(v('scope-estimate'),activeProgramKeys(learning).map(key=>learning.programs[key].template),learning.estimateScope);
    }

    function renderPreparation(learning){
      const topics=new Map(activeProgramKeys(learning).map(key=>learning.programs[key].template)
        .filter(template=>Object.hasOwn(readinessInterview,template.id)).map(template=>[template.id,template.name]));
      v('readiness-interview').innerHTML=topics.size?`<h3>Dodatkowe tematy do rozmowy</h3><ul>
        ${[...topics].map(([id,name])=>`<li><b>${h(name)}.</b> ${explain(readinessInterview[id])}</li>`).join('')}</ul>`:'';
      for(const field of v('preparation-notes').querySelectorAll('[data-preparation]')){
        field.value=learning.preparation[field.dataset.preparation]??'';
      }
    }

    function renderGlossary(){
      v('glossary-terms').innerHTML=terms.map(([id,term,meaning])=>
        `<dt id="term-${h(id)}" tabindex="-1">${h(term)}</dt><dd>${h(meaning)}</dd>`).join('');
    }

    function renderDemo(program) {
      const visible=isExercise(getState())&&program?.template.id==='BAZ'&&program.template.version===1;
      v('demo-materials').hidden=!visible;
      if(!visible){
        v('answer-key').hidden=true;
        return;
      }
      const key=v('answer-key');
      v('toggle-key').setAttribute('aria-expanded',String(!key.hidden));
      v('toggle-key').textContent=key.hidden?'Pokaż klucz odpowiedzi':'Ukryj klucz odpowiedzi';
      if(key.hidden)key.replaceChildren();
      else{
        const questions=new Map(program.template.questions.map(question=>[question.id,question.question]));
        key.innerHTML=`<h3>Porównanie z oceną przykładową</h3><p>Brak informacji uzasadnia „Nie oceniono”. Porównaj ocenę i uzasadnij różnice.</p>
          <div class="table-wrap"><table><thead><tr><th>Pytanie</th><th>Twoja ocena</th><th>Ocena przykładowa</th><th>Materiał</th></tr></thead><tbody>
          ${demoAnswers.map(answer=>`<tr><td>${h(answer.id)} · ${h(questions.get(answer.id))}</td><td>${h(results[program.answers[answer.id]?.status??'unassessed'])}</td><td>${h(results[answer.status])}</td><td>${h(answer.evidence)}</td></tr>`).join('')}
          </tbody></table></div>`;
      }
    }

    function renderSummary(program) {
      const summary=v('learning-summary');
      summary.hidden=!program;
      if(!program){summary.replaceChildren();return;}
      const {total,incomplete,areas}=metrics(program,knownEvidence());
      const areasOpen=summary.querySelector('.area-progress')?.open;
      const helpOpen=summary.querySelector('.summary-help')?.open;
      summary.innerHTML=`<div class="module-overview">
        <div>
          <h2>${h(program.template.name)}</h2>
          <p class="module-progress"><b>${h(progressLabel(total))}</b></p>
          <p class="muted module-counts">${h(progressDetails(total))}</p>
        </div>
        ${total.priorityOpen||incomplete?`<div class="module-shortcuts">
          ${total.priorityOpen?`<button class="btn btn-light btn-sm" type="button" data-question-filter="priority-open">Wysoki priorytet (${h(total.priorityOpen)})</button>`:''}
          ${incomplete?`<button class="btn btn-light btn-sm" type="button" data-question-filter="incomplete">Do uzupełnienia (${h(incomplete)})</button>`:''}
        </div>`:''}
      </div>
      <div class="module-disclosures">
        <details class="disclosure summary-help"${helpOpen?' open':''}><summary>Jak czytać wynik?</summary>
          <p>${h(progressMethod)} Priorytet pomaga ustalić kolejność prac.</p>
          ${moduleMethod(program.template)}
        </details>
        <details class="disclosure area-progress"${areasOpen?' open':''}><summary>Postęp według obszarów</summary>
          <div class="area-scores">${areas.map(area=>`<div><b>${h(area.name)}</b><span>${h(progressLabel(area))} · ${h(coverage(area))}</span></div>`).join('')}</div>
        </details>
      </div>`;
    }

    function renderEvidenceChoices() {
      const ids=knownEvidence();
      v('question-evidence-list').innerHTML=ids.map(id=>`<option value="${h(id)}"></option>`).join('');
    }

    function clearQuestionFilters(){
      for(const id of ['question-search','question-area','question-filter'])v(id).value='';
    }

    function renderQuestions(program) {
      const target=v('questions');
      if(!program){target.replaceChildren();return;}
      const area=v('question-area').value, filter=v('question-filter').value;
      const query=v('question-search').value.trim().toLocaleLowerCase('pl');
      const known=knownEvidence(), key=getState().learning.selected;
      const openId=target.dataset.context===filterContext?target.querySelector('.question-card[open]')?.dataset.question:null;
      target.dataset.context=filterContext;
      const shown=program.template.questions.filter(question=>
        (!area||question.area===area)&&(!query||`${question.id} ${question.question}`.toLocaleLowerCase('pl').includes(query)))
        .map(question=>{
          const answer=program.answers[question.id]??answerDefaults();
          return {question,answer,review:reviewAnswer(question,answer,known)};
        }).filter(({review})=>{
          if(filter==='priority-open')return review.priorityOpen;
          if(filter==='incomplete')return review.issues.length;
          return !filter||review.status===filter;
        });
      v('question-count').textContent='Widoczne pytania: '+shown.length+' z '+program.template.questions.length;
      v('clear-question-filters').hidden=!(area||filter||query);
      target.innerHTML=shown.length?shown.map(({question,answer,review})=>{
        const id=h(question.id);
        const existing=getState().findings.find(item=>matchesFinding(item,question.id,key));
        return `<details class="question-card" name="audit-question" data-question="${id}"${openId===question.id?' open':''}>
          <summary class="question-heading">
            <span class="question-title"><small>${id}</small><strong>${h(question.question)}</strong></span>
            <span class="status-tag ${statusTone[review.outcome]??''}" data-question-status>${h(answerLabel(answer,review))}</span>
            <span class="disclosure-arrow" aria-hidden="true"></span>
          </summary>
          <div class="question-body">
          <div class="question-target"><p><b>Ocena „Zgodne”</b> · ${explain(targetForQuestion(program.template,question))}</p>
            <p><span class="question-priority${question.risk==='wysokie'?' high':''}">Priorytet ${h(priorityLabels[question.risk].toLowerCase())}</span> ${explain(question.riskReason)}</p></div>
          <details><summary>Jak ocenić to pytanie?</summary>
            <dl class="question-explainer"><dt>Dlaczego to ważne</dt><dd>${explain(question.why)}</dd><dt>Jak to sprawdzić</dt><dd>${explain(question.how)}</dd><dt>Przykładowy dowód</dt><dd>${explain(question.evidence)}</dd>
              <dt>Podpowiedź zalecenia</dt><dd>${explain(question.recommendation)}</dd><dt>Odniesienie</dt><dd>${explain(question.reference)}</dd></dl>
          </details>
          <div class="form-grid space-top">
            <label class="field">Ocena<select id="answer-${id}" data-answer-field="status">
              ${Object.entries(results).map(([key,label])=>`<option value="${h(key)}"${key===answer.status?' selected':''}>${h(label)}</option>`).join('')}
            </select></label>
            <label class="field">Identyfikatory dowodów<input data-answer-field="evidence" list="question-evidence-list" value="${h(answer.evidence)}" placeholder="Np. E-003"></label>
          </div>
          <label class="field">Uzasadnienie oceny <textarea id="note-${id}" rows="2" data-answer-field="note" placeholder="Np. sprawdzono 5 kont, na 2 brakowało MFA.">${h(answer.note)}</textarea></label>
          <div data-answer-issues>${questionWarning(review.issues)}</div>
          <div class="button-row question-actions"><button type="button" class="btn btn-light btn-sm" data-question-action="pick">Wybierz z rejestru</button>
            <button type="button" class="btn btn-light btn-sm" data-question-action="evidence">Dodaj dowód</button>
            <button type="button" class="btn btn-accent btn-sm" data-question-action="finding"${!existing&&!['partial','nonconform'].includes(answer.status)?' hidden':''}>${existing?'Otwórz ustalenie':'Utwórz ustalenie'}</button>
          </div>
          </div>
        </details>`;
      }).join(''):'<p class="empty-state">Brak pytań w wybranym obszarze lub z tą oceną.</p>';
      decorate(target);
    }

    function render() {
      renderGuide();
      const state=getState(), program=activeProgram();
      const hasProgram=Boolean(program);
      v('learning-scope-text').textContent=state.config.scope||'Zakres nie został jeszcze opisany.';
      v('learning-consent').value=state.learning.consent;
      const {learning}=state;
      const active=activeProgramKeys(learning).filter(key=>key!==ownQuestionKey);
      v('module-options').innerHTML=moduleChoices(learning);
      estimateControls(v('scope-estimate'),learning.estimateScope);
      updateScopeEstimate(learning);
      renderPreparation(learning);
      const option=key=>{
        const {template}=learning.programs[key];
        return `<option value="${h(key)}"${key===learning.selected?' selected':''}>${h(template.name)} (wersja ${h(template.version)})</option>`;
      };
      const profiles=Object.values(auditProfiles).map(profile=>{
        const parts=active.filter(key=>profile.ids.includes(learning.programs[key].template.id));
        return parts.length?`<optgroup label="${h(profile.name)}">${parts.map(option).join('')}</optgroup>`:'';
      }).join('');
      v('audit-programs').innerHTML=`<label class="field">Lista pytań<select id="audit-program">
        <option value="">Wybierz moduł</option>${active.filter(key=>!profileModuleIds.has(learning.programs[key].template.id)).map(option).join('')}
        ${profiles}
        ${Object.hasOwn(learning.programs,ownQuestionKey)?`<optgroup label="Pytania projektu"><option value="${ownQuestionKey}"${learning.selected===ownQuestionKey?' selected':''}>Pytania własne</option></optgroup>`:''}
        ${learning.pausedPrograms.length?`<optgroup label="Wyłączone z zakresu">${learning.pausedPrograms.map(option).join('')}</optgroup>`:''}
      </select></label><a class="btn btn-light" href="#modules">Edytuj moduły</a>
      ${active.length||hasProgram?'':'<p class="muted">Włącz moduł lub dodaj własne pytanie, aby rozpocząć ocenę.</p>'}`;
      decorate(v('audit-programs'));
      v('paused-module-note').hidden=!learning.pausedPrograms.includes(learning.selected);
      const context=state.id+'/'+state.learning.selected;
      const area=v('question-area'), filter=v('question-filter');
      const areaValue=filterContext===context?area.value:'', filterValue=filterContext===context?filter.value:'';
      if(filterContext!==context)v('question-search').value='';
      filterContext=context;
      area.innerHTML='<option value="">Wszystkie obszary</option>'+(program?.template.areas.map(item=>`<option value="${h(item.id)}">${h(item.name)}</option>`).join('')??'');
      filter.innerHTML='<option value="">Wszystkie oceny</option><option value="incomplete">Do uzupełnienia</option><option value="priority-open">Wysoki priorytet bez potwierdzenia</option>'+Object.entries(results).map(([key,label])=>`<option value="${h(key)}">${h(label)}</option>`).join('');
      area.value=areaValue;
      filter.value=filterValue;
      v('question-toolbar').hidden=!hasProgram;
      v('question-message').textContent='';
      renderEvidenceChoices();
      renderDemo(program);
      renderSummary(program);
      renderQuestions(program);
    }

    function answerChanged(event) {
      const field=event.target.dataset.answerField;
      const card=event.target.closest('[data-question]');
      const program=activeProgram();
      if(!program||!card||!field||!['status','note','evidence'].includes(field))return;
      const id=card.dataset.question;
      const question=program.template.questions.find(question=>question.id===id);
      if(!question)return;
      const current=program.answers[id]??answerDefaults();
      const answer={...current,[field]:event.target.value};
      if(answer[field]===current[field])return;
      program.answers[id]=answer;
      save();
      const review=reviewAnswer(question,answer,knownEvidence());
      updateQuestionStatus(card,answer,review);
      const existing=getState().findings.some(item=>matchesFinding(item,id,getState().learning.selected));
      card.querySelector('[data-question-action="finding"]').hidden=!existing&&!['partial','nonconform'].includes(answer.status);
      card.querySelector('[data-answer-issues]').innerHTML=questionWarning(review.issues);
      renderSummary(program);
      if(answer.status!==current.status)renderDemo(program);
      if(field==='status'&&v('question-filter').value){
        renderQuestions(program);
        const next=v('answer-'+id);
        if(next)next.closest('.question-card').open=true;
        (next??v('question-filter')).focus({preventScroll:true});
      }
    }

    function updateQuestionStatus(card,answer,review){
      const badge=card.querySelector('[data-question-status]');
      badge.className='status-tag '+(statusTone[review.outcome]??'');
      badge.textContent=answerLabel(answer,review);
    }

    function focusOnScreen(id) {
      requestAnimationFrame(()=>{
        const field=v(id);
        if(!field)return;
        const disclosure=field.closest('details');
        if(disclosure)disclosure.open=true;
        field.focus({preventScroll:true});
        field.scrollIntoView({block:'center'});
      });
    }

    function attachEvidence(program, questionId, id) {
      const answer=program.answers[questionId]??answerDefaults();
      program.answers[questionId]={...answer,evidence:evidenceReferences([answer.evidence,id].filter(Boolean).join(', '),knownEvidence())
        .map(ref=>ref.id).join(', ')};
    }

    function linkEvidence(entry) {
      const state=getState(), pending=pendingEvidence;
      pendingEvidence=null;
      if(!pending || pending.projectId!==state.id || entry.task!==pending.id)return;
      const program=state.learning.programs[pending.key];
      if(!program)return;
      attachEvidence(program,pending.id,entry.id);
      v('evidence-return-link').href='#audit/'+pending.key+'/'+pending.id;
      v('evidence-return').hidden=false;
    }

    function cancelEvidence(){
      const pending=pendingEvidence;
      pendingEvidence=null;
      return pending?.projectId===getState().id?'audit/'+pending.key+'/'+pending.id:null;
    }

    function openEvidencePicker(question, program) {
      const state=getState();
      pickedQuestion={projectId:state.id,key:state.learning.selected,id:question.id};
      const choices=v('evidence-picker-options');
      const attached=new Set(evidenceReferences(program.answers[question.id]?.evidence,knownEvidence()).map(ref=>ref.id.toLowerCase()));
      const entries=[...state.evidence.map(item=>[item.id,item.title]),...(isExercise(state)?materials:[])].filter(([id])=>!attached.has(id.toLowerCase()));
      choices.innerHTML='<option value="">Wybierz dowód</option>'+entries.map(([id,title])=>`<option value="${h(id)}">${h(id)} · ${h(title)}</option>`).join('');
      v('evidence-picker-message').textContent=entries.length?'':'Brak kolejnych pozycji. Wróć do pytania i użyj „Dodaj dowód”.';
      v('evidence-picker-dialog').showModal();
      choices.focus();
    }

    function renderModuleSelection() {
      const {learning}=getState();
      const scope=learning.reportPrograms==='all'?'all':learning.reportPrograms===null?'active':'custom';
      const selected=reportPrograms(learning);
      const known=knownEvidence();
      v('report-module-scope').value=scope;
      v('report-module-options').innerHTML=activeProgramKeys(learning).map(key=>{
        const program=learning.programs[key];
        return `<label class="inline-check"><input type="checkbox" data-report-program="${h(key)}"${selected.includes(key)?' checked':''}${scope!=='custom'?' disabled':''}>
          ${h(program.template.name)}${key===ownQuestionKey?'':' · wersja '+h(program.template.version)} · ${h(progressLabel(metrics(program,known).total))}</label>`;
      }).join('');
    }

    function bind() {
      renderGlossary();
      const ownDialog=v('own-question-dialog'),ownForm=v('own-question-form');
      v('add-own-question').addEventListener('click',()=>{
        ownForm.reset();
        v('own-question-message').textContent='';
        ownDialog.showModal();
      });
      ownDialog.addEventListener('click',event=>{
        if(event.target.closest('[data-close-own-question]'))ownDialog.close();
      });
      ownForm.addEventListener('submit',event=>{
        event.preventDefault();
        if(!hasProject())return;
        const item=addOwnQuestion(getState().learning,Object.fromEntries(new FormData(ownForm)));
        if(!item){
          v('own-question-message').textContent='Wpisz treść pytania.';
          ownForm.elements.question.focus();
          return;
        }
        save();
        ownDialog.close();
        go('audit/'+ownQuestionKey+'/'+item.id);
      });
      v('demo-documents').innerHTML=materials.map(([id,title,content])=>`<details class="demo-document"><summary>${h(id)} · ${h(title)}</summary><p>${h(content)}</p></details>`).join('');
      v('project-form').addEventListener('change',event=>{
        if(event.target.matches('[data-profile],[name="program"],[name="estimate-scope"]'))updateProjectEstimate();
      });
      v('scope-estimate').addEventListener('change',event=>{
        if(event.target.name!=='estimate-scope'||!hasProject())return;
        const {learning}=getState();
        learning.estimateScope=estimateScope(event.target.value);
        save({navigation:true});
        updateScopeEstimate(learning);
      });
      v('module-options').addEventListener('change',event=>{
        const input=event.target;
        if(!hasProject())return;
        const {learning}=getState();
        if(Object.hasOwn(auditProfiles,input.dataset.profile)){
          setAuditProfile(learning,auditProfiles[input.dataset.profile],input.value,templates);
          const custom=input.querySelector('option[disabled]');
          if(custom)custom.remove();
          save();
          updateScopeEstimate(learning);
          return;
        }
        if(!input.matches('input[name="program"]'))return;
        const key=input.value;
        if(input.checked){
          const template=templates.find(item=>programKey(item)===key);
          if(template)ensureProgram(learning,template);
          learning.pausedPrograms=learning.pausedPrograms.filter(item=>item!==key);
        }else if(Object.hasOwn(learning.programs,key))learning.pausedPrograms.push(key);
        const active=activeProgramKeys(learning);
        if(!active.includes(learning.selected))learning.selected=active[0]??null;
        save();
        updateScopeEstimate(learning);
      });
      v('preparation-notes').addEventListener('input',event=>{
        const field=event.target.dataset.preparation;
        if(!field||!hasProject())return;
        getState().learning.preparation[field]=event.target.value;
        save();
      });
      v('learning-consent').addEventListener('input',event=>{
        getState().learning.consent=event.target.value;
        save();
      });
      v('evidence-picker-cancel').addEventListener('click',()=>v('evidence-picker-dialog').close());
      v('evidence-picker-dialog').addEventListener('close',()=>{pickedQuestion=null;});
      v('evidence-picker-form').addEventListener('submit',event=>{
        event.preventDefault();
        const state=getState(), pick=pickedQuestion;
        const id=v('evidence-picker-options').value;
        const program=pick && state.id===pick.projectId && state.learning.programs[pick.key];
        if(!program || !knownEvidence().includes(id))return;
        attachEvidence(program,pick.id,id);
        save();
        v('evidence-picker-dialog').close();
        const field=v('note-'+pick.id)?.closest('[data-question]')?.querySelector('[data-answer-field="evidence"]');
        if(field){
          field.value=program.answers[pick.id].evidence;
          const card=field.closest('[data-question]');
          const question=program.template.questions.find(item=>item.id===pick.id);
          const answer=program.answers[pick.id],review=reviewAnswer(question,answer,knownEvidence());
          card.querySelector('[data-answer-issues]').innerHTML=questionWarning(review.issues);
          updateQuestionStatus(card,answer,review);
          field.focus();
        }
        renderSummary(program);
      });
      v('learning-summary').addEventListener('click',event=>{
        const filter=event.target.closest('[data-question-filter]')?.dataset.questionFilter;
        if(!filter)return;
        clearQuestionFilters();
        v('question-filter').value=filter;
        renderQuestions(activeProgram());
        v('question-filter').focus({preventScroll:true});
        v('question-toolbar').scrollIntoView({block:'start'});
      });
      v('report-modules').addEventListener('change',event=>{
        const {learning}=getState();
        if(event.target.id==='report-module-scope'){
          const scope=event.target.value;
          learning.reportPrograms=scope==='all'?'all':scope==='active'?null:reportPrograms(learning);
          renderModuleSelection();
        }else if(event.target.matches('[data-report-program]')){
          const paused=learning.reportPrograms.filter(key=>learning.pausedPrograms.includes(key));
          learning.reportPrograms=[...paused,...[...v('report-module-options').querySelectorAll('input:checked')].map(input=>input.dataset.reportProgram)];
        }else return;
        save();
        v('report-preview').innerHTML=report(true);
      });
      v('report-preview').addEventListener('click',event=>{
        const link=event.target.closest('a[href^="#preview-"]');
        const target=link&&v(link.hash.slice(1));
        if(!target)return;
        event.preventDefault();
        target.tabIndex=-1;
        target.focus({preventScroll:true});
        target.scrollIntoView({block:'nearest'});
      });
      v('toggle-key').addEventListener('click',()=>{const key=v('answer-key');key.hidden=!key.hidden;renderDemo(activeProgram());});
      v('audit-programs').addEventListener('change',event=>{
        const key=event.target.value, state=getState();
        if(key===''||Object.hasOwn(state.learning.programs,key)){
          state.learning.selected=key||null;
          save();render();v('audit-program').focus();
        }
      });
      for(const id of ['question-area','question-filter'])v(id).addEventListener('change',()=>renderQuestions(activeProgram()));
      v('question-search').addEventListener('input',()=>renderQuestions(activeProgram()));
      v('clear-question-filters').addEventListener('click',()=>{
        clearQuestionFilters();
        renderQuestions(activeProgram());
        v('question-search').focus();
      });
      v('questions').addEventListener('input',event=>{if(event.target.tagName!=='SELECT')answerChanged(event);});
      v('questions').addEventListener('change',event=>{if(event.target.tagName==='SELECT')answerChanged(event);});
      v('questions').addEventListener('click',event=>{
        const button=event.target.closest('[data-question-action]');
        if(!button)return;
        const program=activeProgram();
        const question=program?.template.questions.find(item=>item.id===button.closest('[data-question]').dataset.question);
        if(!question)return;
        if(button.dataset.questionAction==='pick'){openEvidencePicker(question,program);return;}
        const state=getState(), key=state.learning.selected;
        if(button.dataset.questionAction==='evidence'){
          pendingEvidence={projectId:state.id,key,id:question.id};
          v('evidence-return').hidden=true;
          v('ev-id').value=nextEvidenceId();
          v('ev-task').value=question.id;
          v('ev-title').value='Dowód dla '+question.id;
          go('evidence/new');
          return;
        }
        let index=state.findings.findIndex(item=>matchesFinding(item,question.id,key));
        if(index===-1){
          const finding=findingFromQuestion(question,program.answers[question.id],nextFindingId(),key);
          if(!finding)return;
          index=state.findings.push(finding)-1;
          save();refreshRecords();
        }
        go('findings');focusOnScreen('finding-'+index+'-observation');
      });
    }

    function chart(areas) {
      const count=areas.length;
      const height=Math.max(1,count)*23+12;
      return `<svg class="short-chart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 ${h(height)}" role="img" aria-label="Potwierdzone pytania według obszarów" font-family="Arial, sans-serif" font-size="12">
        <title>Potwierdzone pytania według obszarów</title>
        ${areas.map((area,index)=>{
          const row=index*23+5;
          const width=area.eligible ? area.confirmed/area.eligible*200 : 0;
          return `<g><title>${h(area.name)} · ${h(coverage(area))}</title>
            <text x="1" y="${h(row+11)}" fill="#16334b">${h(area.name.length>37?area.name.slice(0,36)+'…':area.name)}</text>
            <rect x="255" y="${h(row)}" width="200" height="11" fill="#e2eaf1"/><rect x="255" y="${h(row)}" width="${h(width)}" height="11" fill="#17627c"/>
            <text x="465" y="${h(row+11)}" fill="#16334b">${h(area.confirmed)}/${h(area.eligible)} potwierdzonych</text></g>`;
        }).join('')}
      </svg>`;
    }

    function assessmentTable(program,questions,known,proof){
      const note=answer=>h(answer.note.trim()||'Nie podano').replace(/\n/g,'<br>');
      return `<table class="pdf-table">
        <thead><tr><th>Pytanie i odniesienie</th><th>Ocena i uzasadnienie</th><th>Dowody</th></tr></thead><tbody>
        ${questions.map(question=>{
          const answer=program.answers[question.id]??answerDefaults();
          return `<tr><td><b>${h(question.id)} · ${h(question.question)}</b><br><small>${h(question.reference)}</small><br>Cel · ${h(targetForQuestion(program.template,question))}</td>
            <td>${h(answerLabel(answer,reviewAnswer(question,answer,known)))}<br>${note(answer)}</td><td>${proof(answer.evidence)}</td></tr>`;
        }).join('')}</tbody></table>`;
    }

    function ownQuestionReport(proof){
      const program=statePrograms()[ownQuestionKey];
      return program?.template.questions.length
        ?`<section class="pdf-section"><h2>Pytania własne</h2>${assessmentTable(program,program.template.questions,knownEvidence(),proof)}</section>`:'';
    }

    function moduleAssessments(keys,proof,includeEmpty=false){
      const known=knownEvidence();
      return keys.map(key=>statePrograms()[key])
        .filter(program=>program.template.level===3||['CLOUD','CLOUD-ADV','SUPPLY'].includes(program.template.id))
        .map(program=>{
          const answered=program.template.questions.filter(question=>scoreStatus(program.answers[question.id])!=='unassessed');
          if(!answered.length&&!includeEmpty)return '';
          return `<h3>${h(program.template.name)}</h3>${answered.length
            ?assessmentTable(program,answered,known,proof):'<p>Brak ocenionych pytań w tym module.</p>'}`;
        }).join('');
    }

    function report(preview=false) {
      const state=getState(), programs=state.learning.programs;
      const keys=reportPrograms(state.learning), selected=new Set(keys), known=knownEvidence();
      const {decisionLabel,labels}=window.AUDIT_FOLLOWUP;
      const prefix=preview?'preview-':'report-';
      const text=(value,fallback='Nie podano')=>h(value?.trim()||fallback).replace(/\n/g,'<br>');
      const allFindings=state.findings.map(item=>({item,source:questionSource(item,programs)}));
      const findings=allFindings.filter(({source})=>!source||selected.has(source.key))
        .sort((a,b)=>b.item.likelihood*b.item.impact-a.item.likelihood*a.item.impact)
        .map((row,index)=>({...row, anchor:prefix+'question-'+(index+1)}));
      const priorities=findings.filter(({item})=>!['closed','accepted'].includes(item.status)&&item.action.trim()).slice(0,5);
      const selectedEvidence=new Set();
      const collect=value=>evidenceReferences(value,known).filter(ref=>ref.known).forEach(ref=>selectedEvidence.add(ref.id.toLowerCase()));
      for(const key of keys)for(const answer of Object.values(programs[key].answers))collect(answer.evidence);
      for(const {item,source} of findings){
        collect(item.evidence);
        collect((item.assessment??source?.program.answers[item.questionId])?.evidence);
        for(const decision of item.decisions??[])collect(decision.evidence);
      }
      const evidence=state.evidence.filter(item=>selectedEvidence.has(item.id.toLowerCase()));
      if(isExercise(state)){
        for(const [id,title] of materials){
          if(!selectedEvidence.has(id.toLowerCase())||evidence.some(item=>item.id.toLowerCase()===id.toLowerCase()))continue;
          evidence.push({id,title,location:'Materiał ćwiczeniowy',date:''});
        }
      }
      const evidenceAnchors=new Map(evidence.map((entry,index)=>[entry.id.toLowerCase(),prefix+'evidence-'+(index+1)]));
      const proof=value=>evidenceReferences(value,known).map(ref=>{
        const anchor=evidenceAnchors.get(ref.id.toLowerCase());
        return anchor?`<a href="#${h(anchor)}">${h(ref.id)}</a>`:`${h(ref.id)} (brak w rejestrze)`;
      }).join(', ')||'Nie podano';

      const moduleSummary=keys.map(key=>{
        const program=programs[key], {total,areas}=metrics(program,known);
        return `<article class="report-module" data-report-module="${h(key)}">
          <h3>${h(program.template.name)}${key===ownQuestionKey?'':' · wersja '+h(program.template.version)}</h3>
          <p><b>${h(progressLabel(total))}</b> · ${h(progressDetails(total))}</p>
          <p>Wysoki priorytet do sprawdzenia · ${h(total.priorityOpen)}</p>
          ${moduleMethod(program.template)}
          ${chart(areas)}
        </article>`;
      }).join('');
      const heading=`<section class="pdf-section short-page">
        <p class="pdf-small">CyberAudit Studio · Raport z przeglądu wewnętrznego${state.demoKind==='showcase'?' · FIKCYJNY AUDYT PRZYKŁADOWY':state.demo?' · FIKCYJNE ĆWICZENIE':''}</p>
        <h1>${text(state.config.name,'Raport audytu')}</h1>
        <p><b>Firma:</b> ${text(state.config.org)} · <b>Audytor:</b> ${text(state.config.lead)} · <b>Data:</b> ${text(state.auditDate)}</p>
        <h2>1. Podsumowanie dla kierownictwa</h2><p>${text(state.report.summary,'Nie dodano podsumowania.')}</p>
        <p><b>Zakres:</b> ${text(state.config.scope)}</p><p><b>Zgoda:</b> ${text(state.learning.consent)}</p>
        ${state.learning.preparation.sample?.trim()?`<p><b>Dobór próby i okres:</b> ${text(state.learning.preparation.sample)}</p>`:''}
        <p><b>Klasyfikacja i odbiorcy:</b> ${text(state.report.classification)}</p><p><b>Ograniczenia:</b> ${text(state.report.limits)}${state.config.exclusions?' · '+text(state.config.exclusions):''}</p>
        <h3>Potwierdzone cele i otwarte oceny w modułach</h3>
        ${moduleSummary||'<p>Raport obejmuje ustalenia bez przypisania do modułu.</p>'}
        ${keys.length?`<p class="pdf-small">${h(progressMethod)} Wyniki liczy się osobno dla każdego modułu.</p>`:''}
      </section>`;

      const traces=findings.filter(({item})=>item.questionId).map(({item,source,anchor})=>{
        const snapshot=item.assessment;
        const answer=snapshot??source?.program.answers[item.questionId];
        return `<article id="${h(anchor)}" class="report-trace">
          <h4>${h(item.id)} · ${h(item.questionId)} · ${text(source?.question.question??item.title)}</h4>
          <p><b>Moduł:</b> ${source?`${h(source.program.template.name)} · wersja ${h(source.program.template.version)}`:'Brak jednoznacznego powiązania'}</p>
          <p><b>${snapshot?'Ocena w chwili utworzenia ustalenia':'Aktualna ocena'}:</b> ${answer?h(results[answer.status]):'Brak zapisu'}<br>
          <b>Uzasadnienie:</b> ${text(answer?.note)}<br><b>Dowody oceny:</b> ${proof(answer?.evidence)}</p>
        </article>`;
      }).join('');

      const issues=`<section class="pdf-section short-page"><h2>2. Pilne działania i ustalenia</h2>
        <h3>Do pięciu najpilniejszych działań</h3>
        ${priorities.length?`<ol>${priorities.map(({item})=>`<li><b>${text(item.id)} · ${h(labelRisk(item))}</b> — ${text(item.action)}</li>`).join('')}</ol>`:'<p>Brak zapisanych pilnych zaleceń.</p>'}
        <h3>Ustalenia według ryzyka</h3>
        ${findings.length?`<table class="pdf-table"><thead><tr><th>ID i ryzyko</th><th>Ustalenie i opis</th><th>Dowody</th></tr></thead><tbody>
          ${findings.map(({item,anchor})=>`<tr><td>${text(item.id)}<br>${h(labelRisk(item))}</td><td><b>${text(item.title)}</b><br>${text(item.observation)}
            ${item.questionId?`<br><a href="#${h(anchor)}">Pytanie ${h(item.questionId)} i jego ocena</a>`:''}</td><td>${proof(item.evidence)}</td></tr>`).join('')}</tbody></table>`:'<p>Brak zapisanych ustaleń dla tego zakresu.</p>'}
        ${traces?'<h3>Ślad oceny pytań</h3>'+traces:''}
      </section>`;

      const decisions=findings.filter(({item})=>item.decisions?.length||['closed','accepted'].includes(item.status)).map(({item})=>
        `<article class="report-trace"><h4>${h(item.id)} · ${h(labels[item.status])}</h4>
          ${item.decisions?.length?`<ol>${item.decisions.map(decision=>`<li><b>${h(decisionLabel(decision))}</b> · ${h(decision.date)} · ${h(decision.actor)}
            <br>${text(decision.note)}${decision.kind==='retest'?'<br>Dowód: '+proof(decision.evidence):''}</li>`).join('')}</ol>`:''}
          ${['closed','accepted'].includes(item.status)&&!latestClosingDecision(item)
            ?'<p>Wcześniejszy status. Brak pełnego zapisu decyzji.</p>':''}
        </article>`).join('');
      const plan=`<section class="pdf-section short-page"><h2>3. Plan naprawczy i dowody</h2>
        <h3>Kto, co i do kiedy</h3>
        ${findings.length?`<table class="pdf-table"><thead><tr><th>Ustalenie</th><th>Działanie</th><th>Właściciel</th><th>Termin</th></tr></thead><tbody>
          ${findings.map(({item})=>`<tr><td>${text(item.id)}<br>${h(labels[item.status])}</td><td>${text(item.action)}</td><td>${text(item.owner)}</td><td>${text(item.due)}</td></tr>`).join('')}</tbody></table>`:'<p>Brak zapisanych działań.</p>'}
        ${decisions?'<h3>Ponowne sprawdzenia i akceptacje ryzyka</h3>'+decisions:''}
        <h3>Lista powiązanych dowodów</h3>
        ${evidence.length?`<table class="pdf-table"><thead><tr><th>ID i opis</th><th>Źródło i data</th><th>Próba i wynik</th></tr></thead><tbody>
          ${evidence.map(item=>`<tr id="${h(evidenceAnchors.get(item.id.toLowerCase()))}"><td><b>${text(item.id)}</b> · ${text(item.title)}</td><td>${text(item.location)} · ${text(item.date)}</td><td>${text(item.sample)}</td></tr>`).join('')}</tbody></table>`:'<p>Brak powiązanych dowodów.</p>'}
        <p class="pdf-small">Raport przedstawia wstępną ocenę w granicach opisanego zakresu i zbadanej próby.</p>
      </section>`;
      const readiness=moduleAssessments(keys,proof,true);
      const own=selected.has(ownQuestionKey)?ownQuestionReport(proof):'';
      return heading+issues+plan+(readiness?`<section class="pdf-section short-page"><h2>4. Oceny z wybranych list kontrolnych</h2>${readiness}</section>`:'')+own;
    }

    return { render, bind, moduleChoices, templatesFromScope, prepareProjectEstimate, linkEvidence, cancelEvidence, report, ownQuestionReport, moduleAssessments, reportStyles,
      renderModuleSelection, jumpToQuestion, rememberStage };
  }

  window.createAuditLearningUI=createLearningUI;
})();
