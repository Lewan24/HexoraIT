(() => {
  'use strict';
  const {sources,industries,systems,specialCases,numericFields,sizeLabels,statusLabels,normalizeIntake,recommend,assessAuditor}=window.AUDIT_INTAKE;
  const {templates}=window.AUDIT_TEMPLATES;
  const activityNames=new Map(industries.flatMap(([,items])=>items).map(([id,label])=>[id,label]));
  const yesNo=[['yes','Tak'],['no','Nie']];
  const auditorLabels={blocked:'Wyłączenie z audytu ustawowego',unqualified:'Wykonawca nie spełnia warunków',review:'Do sprawdzenia przed rozpoczęciem',pass:'Brak wskazanej przeszkody'};
  const annexLabels={one:'załącznik nr 1',two:'załącznik nr 2',both:'załączniki nr 1 i 2'};

  function createIntakeUI({h,getProject,createProject,saveToProject}){
    const v=id=>document.getElementById(id);
    const form=v('intake-form');
    let projectId, standalone=false;
    const link=id=>{
      const [label,url]=sources[id];
      return `<a href="${h(url)}" target="_blank" rel="noopener noreferrer">${h(label)}</a>`;
    };

    function select(name,label,options,help=''){
      return `<label class="field">${h(label)}<select name="${h(name)}"><option value="">Do ustalenia</option>
        ${options.map(([id,text])=>`<option value="${h(id)}">${h(text)}</option>`).join('')}</select>
        ${help?`<small>${h(help)}</small>`:''}</label>`;
    }
    function field(label,markup){
      return `<label class="field">${h(label)} ${markup}</label>`;
    }
    function number(name,label,step='any'){
      return field(label,`<input name="${h(name)}" type="number" step="${h(step)}" min="0" inputmode="decimal">`);
    }
    function checkboxes(name,items){
      return items.map(([id,label])=>`<label class="choice"><input name="${h(name)}" type="checkbox" value="${h(id)}"><span>${h(label)}</span></label>`).join('');
    }

    function build(){
      form.innerHTML=`
        <section class="panel intake-section" id="intake-company">
          <h2>Firma i świadczone usługi</h2>
          <div class="form-grid">
            ${field('Nazwa firmy','<input name="name" maxlength="200">')}
            ${field('Kody PKD, jeśli je znasz','<input name="pkd" maxlength="100">')}
            ${select('entity','Forma podmiotu',[
              ['enterprise','Przedsiębiorca'],['healthcare','Podmiot leczniczy niebędący przedsiębiorcą'],
              ['public','Podmiot publiczny lub jednostka samorządowa'],['nonbusiness','Inny podmiot niebędący przedsiębiorcą'],
              ['defence','Służba specjalna lub podmiot podległy bądź nadzorowany przez MON']
            ])}
            ${select('jurisdiction','Czy Polska jest właściwa dla tej usługi wg art. 5a KSC?',[
              ['pl','Tak, Polska'],['other','Nie, inna jurysdykcja']
            ],'Przy usługach transgranicznych sprawdź reguły siedziby, głównego miejsca działalności lub przedstawiciela.')}
          </div>
          ${field('Co firma faktycznie robi i dla kogo?','<textarea name="activity" rows="3" maxlength="2500" placeholder="Np. produkuje urządzenia elektryczne, sprzedaje je odbiorcom hurtowym i utrzymuje linię produkcyjną"></textarea>')}
          <label class="field">Znajdź działalność <input type="search" id="intake-search" placeholder="Np. żywność, wodór, księgowość, MSP"></label>
          <p class="storage-note" id="intake-selected" role="status"></p>
          <div class="intake-industries" role="group" aria-label="Rodzaje działalności">
            ${industries.map(([label,items])=>`<section class="intake-industry-group"><h3>${h(label)}</h3>
              ${checkboxes('activities',items.map(([id,text,annex])=>[id,text+(annex?' · sprawdź zał. '+annex:'')]))}</section>`).join('')}
            <p class="muted" id="intake-no-results" hidden>Brak pasujących kategorii. Zmień hasło albo wybierz „Inna działalność”.</p>
          </div>
          <div class="form-grid space-top">
            ${select('annex','Który załącznik obejmuje dokładny rodzaj podmiotu?',[
              ['one','Załącznik nr 1'],['two','Załącznik nr 2'],['both','Oba załączniki dla różnych usług'],['none','Żaden po porównaniu definicji']
            ],'Sprawdź rodzaj podmiotu, licencje i wyjątki. Sam kod PKD pomaga szukać, ale o wyniku decyduje faktyczna usługa.')}
            ${field('Pozycja załącznika, licencja lub odwołanie do podstawy','<input name="reference" maxlength="500" placeholder="Np. zał. 2, produkcja urządzeń elektrycznych">')}
          </div>
          <p class="storage-note">${link('ksc')} · ${link('ministry')}</p>
        </section>

        <section class="panel intake-section" id="intake-size">
          <h2>Wielkość i wyjątki</h2>
          <div id="intake-business-size">
            <p>Wpisz wartości roczne. Przy podmiotach powiązanych uwzględnij pełne dane, a przy partnerskich odpowiednią proporcję zgodnie z art. 6 załącznika I. Kwoty w mln EUR, obrót bez VAT.</p>
            <div class="form-grid intake-numbers">
              ${number('awu','Zatrudnienie w RJR')}
              ${number('turnover','Roczny obrót (mln EUR)')}
              ${number('balance','Roczna suma bilansowa (mln EUR)')}
            </div>
            <div class="form-grid">
              ${select('period','Czy dane pozwalają ustalić trwałą kategorię?',[
                ['stable','Tak, kategoria ustalona według zamkniętych okresów i reguły dwóch lat'],
                ['estimated','Nowa firma bez zatwierdzonych danych – szacunek w dobrej wierze'],
                ['changed','Ostatni okres zmienił kategorię lub trwa weryfikacja']
              ],'Przy zmianie progów sprawdź dwa kolejne okresy obrachunkowe. Przy zmianach własności zweryfikuj skutki osobno.')}
              ${select('group','Powiązania i sposób korzystania z systemów',[
                ['standalone','Firma samodzielna – wpisałem jej dane'],
                ['shared','Dane zagregowane – systemy zależne i wspólne świadczenie usług'],
                ['separate','Dane zagregowane – systemy niezależne lub usługi świadczone osobno'],
                ['group-unknown','Dane zagregowane – sposób współpracy do wyjaśnienia']
              ])}
              <div id="intake-own-size" hidden>${select('ownSize','Wielkość samej firmy bez agregacji',Object.entries(sizeLabels),'Pomaga ocenić, czy agregacja zmienia wynik KSC. Zastosuj te same progi.')}</div>
            </div>
          </div>
          <div id="intake-health-size" hidden>${number('headcount','Liczba zatrudnionych w podmiocie leczniczym wg art. 5 ust. 8','1')}</div>
          <details class="intake-details" id="intake-special-details"><summary>Przypadki szczególne, wpis lub decyzja organu</summary>
            <div class="intake-checks">${checkboxes('special',specialCases)}</div>
          </details>
          ${select('specialReviewed','Czy sprawdzono przesłanki szczególne oraz ew. wpis lub decyzję?',[
            ['yes','Tak, zaznaczyłem wszystkie znane okoliczności']
          ])}
          <p class="storage-note">${link('size')} · ${link('faq')}</p>
        </section>

        <section class="panel intake-section" id="intake-systems">
          <h2>Systemy, zależności i wymagania klienta</h2>
          ${field('Jakie usługi lub systemy muszą działać, żeby firma świadczyła usługi?','<textarea name="service" rows="3" maxlength="1000" placeholder="Np. sprzedaż, produkcja, dostęp do dokumentacji, portal klienta"></textarea>')}
          <div class="intake-checks" role="group" aria-label="Systemy i dane">${checkboxes('systems',systems)}</div>
          <div class="form-grid space-top">
            ${select('isoGoal','Czy klient, umowa lub strategia wskazuje ISO/IEC 27001?',yesNo)}
            ${select('finance','Powiązanie z sektorem finansowym i DORA',[
              ['entity','Firma sama świadczy usługi finansowe'],
              ['supplier','Dostarcza ICT dla klientów finansowych'],['no','Brak takiego powiązania']
            ])}
          </div>
        </section>

        <section class="panel intake-section" id="intake-auditor">
          <h2>Czy audytor może przyjąć zlecenie?</h2>
          <div class="form-grid">
            ${select('auditType','Rodzaj zlecenia',[
              ['internal','Rozpoznanie, samoocena lub przegląd wstępny'],
              ['ksc','Audyt ustawowy KSC'],['ordered','Zewnętrzny audyt KSC nakazany przez organ'],
              ['cer','Audyt odporności podmiotu krytycznego w odrębnym trybie']
            ])}
            ${select('authority','Czy uzgodniono zgodę, zakres i kompetencje do wykonania prac?',yesNo)}
          </div>
          <div id="intake-ksc-duties">
          <p>Przy KSC sprawdź faktyczne zadania z art. 8 oraz 9–13, np. realizację SZBI, zabezpieczeń, kontaktów i obsługi incydentów. Obejmuje to również pracę wykonywaną jako usługodawca. Ocena zależy od faktycznie wykonywanych zadań.</p>
          <div class="form-grid">
            ${select('dutiesNow','Czy ta osoba obecnie wykonuje takie zadania w audytowanym podmiocie?',yesNo)}
            ${select('dutiesRecent','Czy wykonywała je tam w roku przed planowanym rozpoczęciem audytu?',yesNo)}
          </div></div>
          <div id="intake-cer-auditor" hidden>
            ${select('cerDuties','Czy osoba wykonuje zadania z art. 6zt–6zv ust. 1 ustawy o zarządzaniu kryzysowym albo wykonywała je w tym podmiocie w ciągu dwóch lat przed audytem?',yesNo)}
            <p>${link('cer')}</p>
          </div>
          ${select('priorWork','Czy ma oceniać własne wdrożenia lub występuje inny konflikt interesów?',yesNo)}
          <div id="intake-ksc-auditor" hidden>
            <div class="form-grid">
              ${select('auditRoute','Ścieżka ustawowa wykonawcy (art. 15 ust. 2)',[
                ['team','Zespół co najmniej dwóch audytorów'],
                ['body','Jednostka oceniająca zgodność z właściwą akredytacją'],
                ['csirt','Właściwy CSIRT sektorowy']
              ])}
              ${select('credentials','Czy dokumenty potwierdzają wymagania wybranej ścieżki?',yesNo)}
              <div id="intake-audit-order" hidden>${select('orderRoute','Czy wykonawca spełnia warunki i tryb wskazane w decyzji organu?',yesNo)}</div>
            </div>
            <details class="intake-details"><summary>Jak sprawdzić kwalifikacje zespołu?</summary>
              <p>Każdy z co najmniej dwóch audytorów powinien mieć certyfikat z wykazu albo co najmniej trzyletnią praktykę audytu bezpieczeństwa systemów informacyjnych, albo co najmniej dwuletnią praktykę i odpowiedni dyplom studiów podyplomowych zgodnie z art. 15 ust. 2 pkt 2. Sprawdź sposób dokumentowania praktyki w art. 15 ust. 3 i przepisach przejściowych. Dla jednostki sprawdź zakres akredytacji, a dla CSIRT jego właściwość.</p>
              <p>${link('cert')} · ${link('faq')}</p>
            </details>
          </div>
        </section>

        <div class="button-row"><button type="submit" class="btn btn-accent">Pokaż ocenę i plan audytu</button></div>`;
    }

    function refreshSections(){
      const fields=form.elements;
      const entity=fields.entity.value;
      const ksc=['ksc','ordered'].includes(fields.auditType.value);
      v('intake-business-size').hidden=Boolean(entity)&&entity!=='enterprise';
      v('intake-health-size').hidden=entity!=='healthcare';
      v('intake-own-size').hidden=!['separate','group-unknown'].includes(fields.group.value);
      v('intake-ksc-duties').hidden=fields.auditType.value==='cer';
      v('intake-cer-auditor').hidden=fields.auditType.value!=='cer';
      v('intake-ksc-auditor').hidden=!ksc;
      v('intake-audit-order').hidden=fields.auditType.value!=='ordered';
    }

    function refreshIndustries(){
      const folded=text=>text.toLocaleLowerCase('pl').normalize('NFD').replace(/\p{M}/gu,'').replace(/ł/g,'l');
      const words=folded(v('intake-search').value.trim()).split(/\s+/).filter(Boolean);
      let visible=0;
      for(const group of form.querySelectorAll('.intake-industry-group')){
        for(const label of group.querySelectorAll('label')){
          const haystack=folded(label.textContent);
          label.hidden=!words.every(word=>haystack.includes(word));
          if(!label.hidden)visible++;
        }
        group.hidden=!group.querySelector('label:not([hidden])');
      }
      v('intake-no-results').hidden=visible>0;
      const names=[...form.querySelectorAll('[name="activities"]:checked')].map(input=>activityNames.get(input.value));
      v('intake-selected').textContent=names.length?'Zaznaczone ('+names.length+') · '+names.join(' / '):'Możesz zaznaczyć kilka działalności.';
    }

    function read(){
      const raw=new FormData(form);
      const data=Object.fromEntries(raw);
      for(const key of ['activities','systems','special'])data[key]=raw.getAll(key);
      for(const key of numericFields)data[key]=form.elements[key].valueAsNumber;
      return normalizeIntake(data);
    }

    function fill(value){
      form.reset();
      if(value){
        for(const input of form.elements){
          if(!input.name)continue;
          if(input.type==='checkbox')input.checked=value[input.name]?.includes(input.value)===true;
          else input.value=value[input.name]??'';
        }
      }
      v('intake-special-details').open=Boolean(value?.special?.length);
      refreshSections();
      refreshIndustries();
    }

    function clearResult(){
      v('intake-result').hidden=true;
      v('intake-result-body').replaceChildren();
    }

    function renderResult(data, moveFocus=false){
      const assessment=recommend(data);
      const [auditor,detail]=assessAuditor(data);
      const {status,reason,size,annex,assumedAnnex,modules,steps,references}=assessment;
      const project=getProject();
      const names=modules.map(id=>templates.find(template=>template.id===id).name);
      v('intake-result-body').innerHTML=`
        <div class="two-grid">
          <section class="panel">
            <h3>Wstępny wynik KSC</h3>
            <p class="intake-verdict" data-company-result="${h(status)}">${h(statusLabels[status])}</p>
            <p>${h(reason)}</p>
            ${assumedAnnex?`<p><b>Założenie do sprawdzenia</b> · ${h(annexLabels[annex])} na podstawie wybranych działalności. Potwierdź dokładny rodzaj podmiotu.</p>`:''}
            ${data.entity==='enterprise'?`<p><b>Wielkość z podanych danych</b> · ${h(sizeLabels[size]??'Za mało danych')}${data.period==='estimated'?' · szacunek':data.period==='changed'?' · kategoria do potwierdzenia':''}</p>`:''}
            <p class="storage-note">Sprawdź przesłanki dla każdej usługi i zapisz dokumenty, na których opierasz kwalifikację.</p>
            <p class="storage-note">${link('ksc')} · ${link('authority')}</p>
          </section>
          <section class="panel">
            <h3>Wstępna ocena audytora</h3>
            <p class="intake-verdict" data-auditor-result="${h(auditor)}">${h(auditorLabels[auditor])}</p>
            <p>${h(detail)}</p>
            <p class="storage-note">${link(data.auditType==='cer'?'cer':data.auditType==='internal'?'impartiality':'ksc')} · ${link('faq')}</p>
          </section>
        </div>
        <section class="panel space-top">
          <h3>Sugerowane moduły Audit Studio</h3>
          <ul class="intake-modules">${names.map(name=>`<li>${h(name)}</li>`).join('')}</ul>
          <p>Moduły prowadzą przez przegląd wstępny. Zapisany wynik jest wskazówką do ustalenia zakresu i wykonawcy.</p>
          <div class="button-row">
            <button type="button" class="btn btn-accent" id="intake-create">Utwórz audyt z rozpoznania</button>
            ${project&&!standalone?`<button type="button" class="btn btn-light" id="intake-apply">Zapisz w bieżącym projekcie i dodaj moduły</button>`:''}
          </div>
          <p class="storage-note" id="intake-feedback" role="status"></p>
        </section>
        <div class="two-grid space-top">
          <section class="panel"><h3>Co sprawdzić lub wdrożyć</h3><ol>${steps.map(step=>`<li>${h(step)}</li>`).join('')}</ol></section>
          <section class="panel"><h3>Przepisy i normy do rozważenia</h3>
            ${references.map(([kind,title,description,source])=>`<article class="intake-reference"><small>${h(kind)}</small><h4>${h(title)}</h4><p>${h(description)}</p><p class="storage-note">${link(source)}</p></article>`).join('')}
            ${modules.includes('NIS2')?`<p class="storage-note">${link('map')}</p>`:''}
          </section>
        </div>`;
      v('intake-result').hidden=false;
      v('intake-create').addEventListener('click',()=>createProject(data,assessment));
      v('intake-apply')?.addEventListener('click',async event=>{
        const button=event.currentTarget;
        button.disabled=true;
        const error=await saveToProject(data,modules);
        if(button.isConnected){
          v('intake-feedback').textContent=error||'Zapisano rozpoznanie i włączono sugerowane moduły w zakresie projektu.';
          button.disabled=false;
        }
      });
      if(moveFocus){
        v('intake-result-heading').focus({preventScroll:true});
        v('intake-result').scrollIntoView({block:'start'});
      }
    }

    function render(){
      const project=getProject();
      const id=project?.id??null;
      if(projectId===id)return;
      projectId=id;
      standalone=false;
      const data=project?.intake??null;
      fill(data??(project?{name:project.config.org}:null));
      clearResult();
      if(data)renderResult(data);
      v('intake-standalone').hidden=!project;
      v('intake-project').hidden=true;
      v('intake-context').textContent=project?'Bieżący projekt · '+project.config.name:'Rozpoznanie przed utworzeniem projektu';
    }

    function bind(){
      build();
      form.addEventListener('submit',event=>{event.preventDefault();renderResult(read(),true);});
      form.addEventListener('input',event=>{
        if(event.target.id==='intake-search'){refreshIndustries();return;}
        clearResult();
        refreshSections();
        if(event.target.name==='activities')refreshIndustries();
      });
      v('intake-standalone').addEventListener('click',()=>{
        standalone=true;
        fill(null);
        clearResult();
        v('intake-standalone').hidden=true;
        v('intake-project').hidden=false;
        v('intake-context').textContent='Rozpoznanie nowej firmy';
        form.elements.name.focus();
      });
      v('intake-project').addEventListener('click',()=>{
        projectId=undefined;
        render();
      });
    }

    return {bind,render};
  }

  window.createIntakeUI=createIntakeUI;
})();
