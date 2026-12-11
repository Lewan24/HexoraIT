(() => {
  'use strict';
  const terms=[
    ['mfa','MFA','Uwierzytelnianie wieloskładnikowe. Logowanie wymaga różnych składników, np. hasła i klucza bezpieczeństwa. Samo zarejestrowanie składnika nie dowodzi, że jest wymagany przy logowaniu.'],
    ['edr','EDR','Ochrona komputerów i serwerów, która zbiera zdarzenia, wykrywa podejrzane zachowania i pomaga na nie reagować.'],
    ['roe','RoE','Rules of Engagement, czyli uzgodnione zasady prac. Wskaż dopuszczalne czynności, granice i kontakt na wypadek przerwania audytu.'],
    ['capa','CAPA','Działania korygujące i zapobiegawcze. W praktyce zapisz poprawkę, osobę odpowiedzialną, termin i sposób potwierdzenia rezultatu.'],
    ['spf','SPF','Zapis w DNS określający serwery uprawnione do wysyłania poczty z danej domeny nadawcy technicznego.'],
    ['dkim','DKIM','Podpis wiadomości pozwalający odbiorcy sprawdzić, czy została podpisana przez wskazaną domenę i czy podpisana treść się zgadza.'],
    ['dmarc','DMARC','Zasady postępowania z pocztą, gdy ani SPF, ani DKIM nie potwierdzi domeny widocznej w polu nadawcy. Umożliwiają też raportowanie.'],
    ['vpn','VPN','Chronione połączenie z określoną siecią, np. przy pracy zdalnej. Przy audycie dostępu sprawdź, kto z niego korzysta i jak się loguje.'],
    ['segmentacja','Segmentacja','Podział sieci na strefy, np. firmową i gościnną, z regułami określającymi ruch między nimi.'],
    ['proba','Próbkowanie','Sprawdzenie części kont, urządzeń lub zapisów. Zapisz, ile elementów obejmuje całość, ile zbadano, w jakim okresie i jak je wybrano.','próba','próby','próbie','próbek','próbka','próbkę','populacja','populacji','próbce'],
    ['dowod','Dowód','Zapis, na którym opierasz ocenę. Może to być dokument, wyciąg z konfiguracji, potwierdzony wywiad lub protokół sprawdzenia.'],
    ['ustalenie','Ustalenie','Opisz, co udało się potwierdzić, jakie kryterium oceniono i z jakiego dowodu wynika wniosek. Przy brakach dodaj skutek i zalecenie.'],
    ['ryzyko','Ryzyko rezydualne','Ryzyko, które pozostaje po zastosowaniu zabezpieczenia lub wykonaniu poprawki.','ryzyko rezydualne'],
    ['restore','Odtworzenie','Przywrócenie danych z kopii. Protokół próby powinien podać datę, zakres, wynik i osobę, która potwierdziła możliwość użycia danych.','restore'],
    ['retencja','Retencja','Ustalony czas przechowywania danych i sposób ich usunięcia po jego upływie.','retencji'],
    ['kryterium','Kryterium','Uzgodnione oczekiwanie albo wymaganie, z którym porównujesz zaobserwowany stan. Wskaż konkretną zasadę, np. wymuszenie MFA dla administratorów.'],
    ['least-privilege','Zasada najmniejszych uprawnień','Użytkownik lub usługa otrzymuje wyłącznie dostęp potrzebny do wykonywania swoich zadań.','najmniejszych uprawnień'],
    ['rto','RTO','Docelowy czas przywrócenia usługi po przerwie. RTO wynoszące 4 godziny oznacza cel wznowienia pracy w tym czasie.'],
    ['rpo','RPO','Docelowa granica utraty danych wyrażona czasem. RPO 1 godzina oznacza cel odzyskania danych sprzed najwyżej godziny.'],
    ['szbi','SZBI','System zarządzania bezpieczeństwem informacji. Obejmuje odpowiedzialność, ocenę ryzyka, zasady bezpieczeństwa i okresową ocenę ich działania.'],
    ['soa','SoA','Deklaracja stosowania w ISO/IEC 27001. Wskazuje potrzebne zabezpieczenia, uzasadnienie ich doboru, stan wdrożenia i powody wyłączeń zabezpieczeń z załącznika A.','deklaracja stosowania'],
    ['ksc','KSC','Krajowy system cyberbezpieczeństwa. W aplikacji skrót zwykle odnosi się do polskiej ustawy o KSC.'],
    ['nis2','NIS2','Dyrektywa UE dotycząca cyberbezpieczeństwa. Przy polskiej firmie ustal obowiązki na podstawie właściwych polskich przepisów, w tym ustawy o KSC.'],
    ['dora','DORA','Unijne rozporządzenie dotyczące odporności cyfrowej sektora finansowego. Dostawcy IT mogą mieć związane z nim obowiązki umowne lub regulacyjne.'],
    ['cra','CRA','Unijne rozporządzenie o cyberodporności produktów z elementami cyfrowymi. Dotyczy m.in. projektowania bezpieczeństwa i obsługi podatności.'],
    ['nist','NIST CSF','Ramy zarządzania ryzykiem cyberbezpieczeństwa. Pomagają opisać stan obecny, docelowy i priorytety działań.','NIST CSF 2.0'],
    ['cis','CIS Controls','Zestaw praktycznych zabezpieczeń. IG1 grupuje podstawowe zabezpieczenia mające znaczenie także dla małych organizacji.','CIS Controls IG1','IG1'],
    ['iam','IAM','Zarządzanie tożsamościami i dostępem, czyli zasady tworzenia kont, przyznawania, przeglądu i odbierania dostępu.'],
    ['saas','SaaS','Oprogramowanie używane jako usługa, zwykle w przeglądarce. Dostawca utrzymuje aplikację, a firma nadal odpowiada np. za własne konta i ustawienia dostępu.'],
    ['endpoint','Urządzenie końcowe','Urządzenie podłączone do środowiska firmy, np. laptop, telefon lub stacja robocza.','endpoint','endpointy','endpointów'],
    ['api','API','Interfejs, przez który programy wymieniają dane. Do przeglądu przydaje się opis integracji i używanych uprawnień.'],
    ['ot','OT','Technologia operacyjna. Urządzenia i systemy sterujące fizycznym procesem, np. pracą linii produkcyjnej.'],
    ['ics','ICS','Przemysłowe systemy sterowania. Do tej grupy należą m.in. platformy SCADA i sterowniki PLC.'],
    ['plc','PLC','Sterownik programowalny używany do sterowania maszyną lub częścią procesu przemysłowego.'],
    ['scada','SCADA','System nadzorujący i wizualizujący proces przemysłowy, np. stan urządzeń i alarmy.'],
    ['pkd','PKD','Polska Klasyfikacja Działalności. Kod pomaga znaleźć właściwą kategorię. Opisz też, jakie usługi firma rzeczywiście wykonuje.'],
    ['rjr','RJR','Roczna jednostka pracy. Pełny etat przez cały rok to 1 RJR. Część etatu albo roku liczy się proporcjonalnie.'],
    ['ict','ICT','Technologie informacyjno-komunikacyjne, m.in. komputery, sieci, chmura, systemy i związane z nimi usługi.'],
    ['csirt','CSIRT','Zespół reagowania na incydenty bezpieczeństwa komputerowego. Ustal właściwego odbiorcę zgłoszenia dla badanego podmiotu.'],
    ['sla','SLA','Uzgodniony poziom usługi, np. dostępność lub czas reakcji dostawcy na awarię.'],
    ['vlan','VLAN','Logicznie wydzielona część sieci. Sama obecność VLAN nie dowodzi, że ruch do innych stref jest zablokowany.'],
    ['log','Log','Zapis zdarzenia systemowego, np. logowania lub błędu. Sprawdź źródło, datę i zakres wpisów.','logi','logów','logu'],
    ['retest','Retest','Ponowne sprawdzenie skuteczności poprawki. Zapisz, co sprawdzono, jaki był wynik i jaki dowód to potwierdza.','ponowne sprawdzenie'],
    ['anonim','Anonimizacja','Usunięcie informacji pozwalających ustalić tożsamość osoby także po zestawieniu z innymi danymi. Do przeglądu zwykle wystarczy bezpieczny wyciąg bez danych, które nie są potrzebne.','zanonimizowany','zanonimizowana','zanonimizowane','zanonimizowaną'],
    ['firewall','Firewall','Zapora sieciowa. Zezwala na ruch lub go blokuje według reguł. Audytor może przejrzeć uzasadnienie, zakres i właściciela reguły.'],
    ['readonly','Tylko do odczytu','Dostęp pozwalający obejrzeć ustawienia lub raport. Uzgodnij z właścicielem sposób podglądu przed pracą.','read-only'],
    ['cmdb','CMDB','Baza opisująca urządzenia, usługi i inne zasoby IT oraz ich powiązania.'],
    ['dhcp','DHCP','Usługa automatycznie przydzielająca urządzeniom adresy i ustawienia sieciowe. Jej zapisy pomagają uzupełnić spis urządzeń.'],
    ['arp','ARP','Mechanizm ustalający adres sprzętowy dla adresu IPv4 w sieci lokalnej. Jego zapisy pokazują tylko urządzenia widziane w danym kontekście.']
  ];
  const termsByText=new Map();
  const tips=new Map();
  for(const [id,label,description,...aliases] of terms){
    tips.set(id,[label,description]);
    for(const text of [label,...aliases])termsByText.set(text.toLocaleLowerCase('pl'),id);
  }
  const escaped=[...termsByText.keys()].sort((a,b)=>b.length-a.length)
    .map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  const termPattern=new RegExp('(?<![\\p{L}\\p{N}])(?:'+escaped.join('|')+')(?![\\p{L}\\p{N}])','giu');

  const evidence='Podaj identyfikatory zapisane w rejestrze, np. E-003, E-005. Oddziel je przecinkiem. W treści zostaw tylko informacje potrzebne do oceny.';
  const sample='Opisz całość, sprawdzoną część, okres i sposób wyboru. Przykład: 5 z 20 kont administracyjnych wybranych ze względu na dostęp do systemu zamówień.';
  const scope='Zapisz, które usługi, systemy, lokalizacje i zespoły obejmuje przegląd. Wymień istotne wyłączenia, jeśli zostały uzgodnione.';
  const criteria='Podaj zasadę, której dotyczy ustalenie. Może to być wymaganie z modułu, wewnętrzna polityka, umowa lub właściwy przepis.';
  const observation='Napisz, co stwierdzono, gdzie i w jakiej próbie. Przykład: 2 z 32 kont pocztowych pozostawały poza zasadą MFA.';
  const owner='Wskaż osobę lub rolę odpowiedzialną za wykonanie i potwierdzenie działania, np. kierownik operacji.';
  const likelihood='Oceń prawdopodobieństwo wystąpienia opisanego zdarzenia. 1 oznacza mało prawdopodobne, a 5 bardzo prawdopodobne. Użyj skali uzgodnionej z firmą.';
  const impact='Oceń przewidywany skutek dla firmy. 1 oznacza niewielki wpływ, a 5 bardzo poważny, np. zatrzymanie kluczowej usługi.';
  const assessment='Porównaj stan z celem pytania. „Częściowo” oznacza, że tylko część wymagania działa. Przy braku podstaw zostaw ocenę otwartą i zapisz, czego brakuje. „Nie dotyczy” wymaga powodu.';
  const action='Podaj konkretną zmianę oraz sposób sprawdzenia, czy zadziałała. Przykład: objąć wszystkie konta pocztowe MFA i powtórzyć przegląd raportu.';
  const due='Wpisz uzgodnioną datę wdrożenia. Sprawdzenie poprawki może mieć inny termin.';
  const fields={
    'learning-consent':'Zapisz, kto zatwierdził przegląd, kiedy, jaka jest referencja zgody i jakie czynności uzgodniono.',
    'cfg-sponsor':'Wskaż osobę po stronie firmy, która zatwierdza zakres i odbiera wynik audytu.',
    'cfg-scope':scope,'cfg-exclusions':'Wymień systemy, usługi i czynności pominięte w zleceniu. Zapisz, kto zaakceptował ograniczenie.',
    'cfg-legal':'Zapisz ustalony status organizacji w kontekście przepisów. Jeśli ustalenie trwa, pozostaw status niepotwierdzony.',
    'cfg-legal-evidence':'Podaj odwołanie do analizy, decyzji lub wpisu, na którym opierasz kwalifikację.',
    'cfg-period':'Podaj okres, którego dotyczą badane zapisy, np. lipiec–wrzesień 2026.',
    'cfg-targets':'Dla ponownego sprawdzenia wskaż ustalenia lub zadania, których poprawki mają być ocenione.',
    'audit-program':'Moduł to zestaw pytań o wybranym zakresie. Możesz dołączyć moduły tematyczne w zakładce Zakres audytu.',
    'ev-id':'Unikatowy numer tego zapisu, np. E-003. Posłuży do powiązania dowodu z oceną lub ustaleniem.',
    'ev-task':'Podaj identyfikator pytania lub zadania, do którego odnosi się materiał, np. BAZ-ACC-02. Przy dowodzie dotyczącym kilku pytań użyj jego ID przy każdej ocenie.',
    'ev-title':'Napisz precyzyjnie, co materiał pokazuje, np. raport pokrycia MFA dla kont administratorów.',
    'ev-kind':'Wskaż źródło informacji, np. dokument, wyciąg ustawień, zapis systemowy albo notatkę z rozmowy.',
    'ev-location':'Podaj numer pozycji lub ścieżkę w repozytorium z kontrolą dostępu. W rejestrze wystarczy odwołanie.',
    'ev-owner':'Wpisz rolę lub osobę, która dostarczyła materiał lub odpowiada za jego źródło.',
    'ev-class':'Wybierz poziom poufności według zasad firmy i udostępniaj materiał tylko właściwym odbiorcom.',
    'fi-task':'Wpisz ID zadania lub pytania, z którego wynika obserwacja.',
    'fi-criterion':criteria,'fi-title':'Zwięźle nazwij stwierdzony stan, np. „Dwa konta pocztowe poza zasadą MFA”.',
    'fi-observation':observation,'fi-evidence':evidence,'fi-likely':likelihood,'fi-impact':impact,
    'fi-impacttext':'Wyjaśnij konsekwencje dla pracy firmy, danych albo klientów. Uzasadnij przyjętą ocenę skutku.',
    'fi-action':action,'fi-owner':owner,'fi-due':due,
    'report-format':'Krótki raport zbiera oceny z modułów pytań. Raport szczegółowy opiera się na zadaniach i kryteriach z narzędzi szczegółowych.',
    'rp-class':'Wskaż poziom poufności i osoby, które powinny otrzymać raport.',
    'rp-method':'Opisz rozmowy, przegląd dokumentów i konfiguracji oraz sposób doboru badanej próby.',
    'rp-summary':'Zapisz najważniejsze wyniki, wpływ na firmę i decyzje potrzebne od kierownictwa.',
    'rp-limits':'Zapisz pominięte obszary, brakujące dowody i granice wniosków z próby.',
    'rp-approved':'Zapisz, kto i kiedy zatwierdził raport zgodnie z uzgodnionym obiegiem.',
    'intake-search':'Wpisz nazwę faktycznej usługi albo branży. Jeśli firma wykonuje kilka różnych usług, zaznacz wszystkie odpowiednie pozycje.',
    'intake-form:pkd':'Kod działalności wpisany w rejestrze. Użyj go pomocniczo i opisz także faktycznie wykonywane usługi.',
    'intake-form:jurisdiction':'Ustal, które państwo jest właściwe dla konkretnego rodzaju usługi, zwłaszcza gdy firma działa w kilku państwach.',
    'intake-form:annex':'Załączniki do KSC określają rodzaje podmiotów. Porównaj definicję z faktyczną usługą firmy i warunkami wskazanymi w przepisach.',
    'intake-form:awu':'RJR oznacza roczne jednostki pracy. Wpisz liczbę wyliczoną proporcjonalnie do wymiaru i części roku pracy.',
    'intake-form:turnover':'Wpisz roczny przychód ze sprzedaży bez VAT w milionach euro. Przykład: 500 000 EUR to 0,5 mln EUR.',
    'intake-form:balance':'Użyj sumy aktywów z bilansu. Jednostką jest milion euro.',
    'intake-form:group':'Ustal, czy są podmioty partnerskie lub powiązane oraz czy razem świadczą usługi lub korzystają ze wspólnych systemów.',
    'intake-form:priorWork':'Sprawdź, czy audytor ma oceniać coś, za co sam odpowiadał, albo ma inny interes, który może wpłynąć na jego ocenę.',
    'intake-form:auditRoute':'Dla audytu ustawowego potwierdź wybraną ścieżkę z art. 15 ust. 2 KSC oraz dokumenty potwierdzające warunki wykonawcy.',
    'project-form:scope':scope,
    'project-form:auditDate':'Podaj uzgodnioną datę audytu. Jeśli obejmuje kilka dni, zapisz okres w opisie zakresu.',
    'decision-form:actor':'Przy sprawdzeniu poprawki podaj weryfikującego. Przy akceptacji ryzyka wpisz osobę uprawnioną do podjęcia decyzji.',
    'decision-form:evidence':evidence,
    'decision-form:note':'Zapisz czynność i wynik weryfikacji albo uzasadnienie decyzji o przyjęciu ryzyka.',
    'preparation:contacts':'Zapisz role osób, które zatwierdzają zakres, odpowiadają za usługi i mogą udostępnić materiały.',
    'preparation:materials':'Podaj potrzebne materiały, okres i źródło. Przykład: raport stanu MFA od IT dla wszystkich kont poczty.',
    'preparation:interview':'Wypisz rozmówców, pytania i informacje wymagające potwierdzenia dokumentem lub ustawieniami.',
    'preparation:sample':sample,
    'answerField:status':assessment,'answerField:evidence':evidence,
    'answerField:note':observation+' Dodaj krótkie wyjaśnienie, skąd wynika ocena.',
    'taskField:sample':sample,'taskField:evidence':evidence,'taskField:assessment':assessment,
    'taskField:reason':'Wyjaśnij, dlaczego zadanie nie ma zastosowania albo co ograniczyło badanie.',
    'reqField:applicability':'Sprawdź, czy wymaganie obejmuje badaną usługę i zakres. Powód wyłączenia zapisz w uzasadnieniu.',
    'reqField:evidence':evidence,'reqField:notes':sample,
    'findingField:observation':observation,'findingField:evidence':evidence,'findingField:likelihood':likelihood,
    'findingField:impact':impact,'findingField:owner':owner,'findingField:due':due,'findingField:action':action,
    'findingField:retestEvidence':'Po sprawdzeniu poprawki zarejestruj nowy materiał i użyj jego ID przy decyzji o wyniku.'
  };
  for(const [key,description] of Object.entries(fields))tips.set(key,['',description]);

  function inline(value,h){
    const text=String(value??'');
    const seen=new Set();
    let result='', end=0;
    for(const match of text.matchAll(termPattern)){
      const term=match[0], key=termsByText.get(term.toLocaleLowerCase('pl'));
      if(!key||seen.has(key))continue;
      result+=h(text.slice(end,match.index))+
        `<button type="button" class="term-tip" data-help-key="${key}" aria-label="${h(term)}: wyjaśnienie" aria-expanded="false" aria-controls="context-tip">${h(term)}</button>`;
      seen.add(key);
      end=match.index+term.length;
    }
    return result+h(text.slice(end));
  }

  let labelIndex=0;
  function decorate(root){
    for(const field of root.querySelectorAll('.field')){
      if(field.querySelector(':scope > .hint-label'))continue;
      const control=field.querySelector(':scope > :is(input,textarea,select)');
      if(!control||['checkbox','radio','hidden'].includes(control.type))continue;
      const kind=['preparation','answerField','taskField','reqField','findingField'].find(key=>control.dataset[key]);
      const key=kind?`${kind}:${control.dataset[kind]}`:fields[control.id]?control.id:`${control.form?.id}:${control.name}`;
      if(!tips.has(key))continue;
      const isImplicit=field.matches('label');
      const label=isImplicit?field:field.querySelector(':scope > label');
      if(!label)continue;
      const heading=document.createElement('span');
      heading.className='hint-label';
      if(isImplicit){
        const wrapper=document.createElement('div');
        wrapper.className=field.className;
        if(!control.id)control.id='help-field-'+(++labelIndex);
        label.htmlFor=control.id;
        label.classList.remove('field');
        field.replaceWith(wrapper);
        wrapper.append(heading);
        for(let child=control;child;){
          const next=child.nextSibling;
          wrapper.append(child);
          child=next;
        }
      }else label.before(heading);
      heading.append(label);
      const button=document.createElement('button');
      button.type='button';
      button.className='field-tip';
      button.dataset.helpKey=key;
      button.setAttribute('aria-label','Pomoc przy polu: '+label.textContent.trim());
      button.setAttribute('aria-expanded','false');
      button.setAttribute('aria-controls','context-tip');
      button.textContent='?';
      heading.append(button);
    }
  }

  function bind(){
    const popup=document.createElement('div');
    popup.id='context-tip';
    popup.className='context-tip';
    popup.setAttribute('role','tooltip');
    popup.hidden=true;
    document.body.append(popup);
    let active=null;
    function close(){
      if(!active)return;
      active.setAttribute('aria-expanded','false');
      active.removeAttribute('aria-describedby');
      active=null;
      popup.hidden=true;
    }
    function position(){
      if(!active)return;
      if(!active.getClientRects().length){close();return;}
      const rect=active.getBoundingClientRect();
      const outside=rect.bottom<0||rect.top>innerHeight;
      popup.style.visibility=outside?'hidden':'';
      if(outside)return;
      const {width,height}=popup.getBoundingClientRect();
      popup.style.left=Math.max(8,Math.min(rect.left,innerWidth-width-8))+'px';
      const top=rect.bottom+6+height<=innerHeight-8?rect.bottom+6:Math.max(8,rect.top-height-6);
      popup.style.top=top+'px';
    }
    document.addEventListener('click',event=>{
      const button=event.target.closest('button[data-help-key]');
      if(!button){if(!popup.contains(event.target))close();return;}
      const wasOpen=active===button;
      close();
      const entry=tips.get(button.dataset.helpKey);
      if(wasOpen||!entry)return;
      const [title,description]=entry;
      (button.closest('dialog[open]')??document.body).append(popup);
      popup.textContent='';
      if(title){
        const heading=document.createElement('strong');
        heading.textContent=title;
        popup.append(heading);
      }
      popup.append(document.createTextNode(description));
      popup.hidden=false;
      active=button;
      active.setAttribute('aria-expanded','true');
      active.setAttribute('aria-describedby','context-tip');
      position();
    });
    document.addEventListener('keydown',event=>{
      if(event.key!=='Escape'||!active)return;
      event.preventDefault();
      close();
    });
    document.addEventListener('focusin',event=>{if(active&&active!==event.target)close();});
    document.addEventListener('close',close,true);
    window.addEventListener('hashchange',close);
    window.addEventListener('resize',position);
    window.addEventListener('scroll',position,true);
  }

  window.AUDIT_SUPPORT={terms,inline,decorate,bind};
})();
