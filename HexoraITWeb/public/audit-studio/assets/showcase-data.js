/* Wypełniony audyt dydaktyczny. Wszystkie osoby, zapisy i wyniki są fikcyjne. */
(() => {
  'use strict';
  const date='2026-10-19';
  const rows=[
    ['INV-01','conform','Dokument','Ewidencja urządzeń i próbka 8 z 34 stacji','Spis jest datowany. Wszystkie 8 urządzeń z próbki oraz serwer plików odnaleziono w ewidencji.','Administrator IT'],
    ['INV-02','conform','Dokument','Właściciele poczty, plików i systemu zamówień','Każda z 3 usług ma właściciela i zastępcę.','Kierownik operacji'],
    ['ACC-01','conform','Eksport konfiguracji','Zestawienie kont i delegowanych skrzynek','Sprawdzono 8 z 32 osób. Każda ma własne konto. Dwie wspólne skrzynki są obsługiwane przez delegowanie uprawnień.','Administrator IT'],
    ['ACC-02','conform','Eksport konfiguracji','Polityki logowania administratorów','MFA jest wymuszane dla 3 z 3 kont administracyjnych. W badanym zakresie nie było wyjątków.','Administrator IT'],
    ['ACC-03','partial','Eksport konfiguracji','Pokrycie MFA dla poczty przed zmianą','Raport obejmuje wszystkie 32 konta pocztowe. Dwa konta magazynowe były poza polityką MFA.','Administrator IT'],
    ['ACC-04','conform','Eksport konfiguracji','Próba dostępów do dokumentów','Dla 6 kont porównano grupy uprawnień z rolami. Dostęp do plików odpowiadał obowiązkom.','Kierownik operacji'],
    ['PWD-01','conform','Dokument','Instrukcja zakładania kont, wersja 1.4','Instrukcja dla nowych pracowników wymaga unikatowego hasła służbowego.','Koordynator HR'],
    ['UPD-01','partial','Eksport konfiguracji','Raport aktualizacji 34 stacji','31 z 34 stacji mieściło się w firmowym terminie 14 dni. Trzy przekroczenia pozostawały bez terminu usunięcia.','Administrator IT'],
    ['BAK-01','conform','Dokument','Zakres kopii trzech usług','Właściciele potwierdzili zakres kopii danych poczty, plików i systemu zamówień.','Kierownik operacji'],
    ['BAK-02','nonconform','Wywiad / protokół','Oświadczenie właściciela systemu zamówień i rejestr prób','Właściciel potwierdził, że od wdrożenia systemu nie wykonano próbnego odtworzenia. Rejestr i historia zadań potwierdzają tylko wykonanie kopii.','Kierownik operacji'],
    ['BAK-03','conform','Eksport konfiguracji','Wykaz ról w systemie kopii','Dostęp zweryfikowano dla wszystkich przypisanych kont. Miało go dwóch wyznaczonych operatorów kopii.','Administrator IT'],
    ['SUP-01','conform','Dokument','Rejestr dwóch dostawców IT z dostępem','Rejestr obejmuje dostawcę wsparcia i dostawcę kopii. Zapisano zasoby i wewnętrznych opiekunów obu umów.','Kierownik operacji'],
    ['SUP-02','partial','Eksport konfiguracji','Próba uprawnień dostawców po zakończeniu prac','Jedno z dwóch kont dostawców pozostawało aktywne po zakończeniu prac. Brak daty wygaśnięcia i zapisu przeglądu.','Administrator IT']
  ];

  window.AUDIT_SHOWCASE_EXCERPTS=[
    ['E-005','Raport stanu poczty przed poprawką','19.10.2026 · Wymuszenie MFA: 30 z 32 kont. Poza zasadą: magazyn-01 i magazyn-02. Eksport obejmuje wszystkie aktywne konta pocztowe.'],
    ['E-010','Wyciąg z wywiadu i rejestru kopii','19.10.2026 · System zamówień. Właściciel usługi potwierdził, że od wdrożenia nie wykonano odtworzenia. Historia zawiera pomyślne wykonanie kopii, bez zapisu próby odzyskania.'],
    ['E-014','Raport stanu poczty po poprawce','26.10.2026 · Wymuszenie MFA: 32 z 32 kont. Oba konta magazynowe objęte zasadą. Eksport ponownie obejmuje wszystkie aktywne konta pocztowe.']
  ];
  window.populateAuditShowcase=project=>{
    const {ensureProgram,findingFromQuestion,recordDecision}=window.AUDIT_PROJECT_DATA;
    const template=window.AUDIT_TEMPLATES.templates[0];
    const key=ensureProgram(project.learning,template);
    const program=project.learning.programs[key];
    const questions=new Map(template.questions.map(question=>[question.id,question]));
    project.demo=true;
    project.demoKind='showcase';
    project.auditDate=date;
    Object.assign(project.config,{
      name:'Audyt przykładowy — Północne Biuro',org:'Północne Biuro Sp. z o.o. (fikcyjna)',
      lead:'Zespół audytu wewnętrznego (demo)',sponsor:'Kierownik operacji',size:'small',
      preset:'custom',type:'integrated',standards:[],
      scope:'Hurtownia artykułów biurowych, 32 osoby. Przegląd poczty, stacji roboczych, plików, systemu zamówień oraz zdalnych dostępów dostawców.',
      exclusions:'Pominięto księgowość obsługiwaną przez podmiot zewnętrzny oraz środowiska dostawców.',
      period:'12–19 października 2026. Ponowne sprawdzenie poczty 26 października.',
      targets:'Ocenić możliwość wznowienia obsługi zamówień i ograniczyć ryzyko nieuprawnionego dostępu.'
    });
    Object.assign(project.learning,{
      selected:key,step:6,consent:'Zgoda kierownika operacji z 12.10.2026, DEMO-01. Wywiady, dokumenty i widok ustawień w trybie odczytu.',
      preparation:{
        contacts:'Sponsor: kierownik operacji. Konta, aktualizacje i kopie: administrator IT. Zasady dla pracowników: koordynator HR.',
        materials:'Poproszono o spis urządzeń, raport pokrycia MFA, raport aktualizacji, harmonogram kopii z historią prób odtworzenia oraz wykaz dostępów dostawców.',
        interview:'IT pokazało wymuszenie MFA i wyjątki dla magazynu. Kierownik operacji uznał system zamówień za najważniejszą usługę i potwierdził brak dotychczasowej próby odtworzenia.',
        sample:'Celowo dobrano 8 z 34 stacji, 8 z 32 użytkowników i 6 kont do kontroli dostępu do plików. Sprawdzono wszystkie 3 konta administracyjne, raport dla 32 kont pocztowych i 2 konta dostawców.'
      }
    });
    const classification='Wewnętrzne';
    const reference=id=>'Materiały fikcyjne / '+id;
    const evidenceId=index=>'E-'+String(index+1).padStart(3,'0');
    rows.forEach(([suffix,status,kind,title,note,owner],index)=>{
      const task='BAZ-'+suffix;
      const id=evidenceId(index);
      project.evidence.push({id,task,title,kind,date,owner,location:reference(id),classification,verified:true});
      const answer={status,note,evidence:id};
      program.answers[task]=answer;
      const nextId='U-'+String(project.findings.length+1).padStart(3,'0');
      const finding=findingFromQuestion(questions.get(task),answer,nextId,key);
      if(finding)project.findings.push(finding);
    });
    const id=evidenceId(rows.length), retestDate='2026-10-26';
    project.evidence.push({id,task:'BAZ-ACC-03',title:'Raport po zmianie: polityka MFA obejmuje 32 z 32 kont',kind:'Eksport konfiguracji',date:retestDate,
      owner:'Administrator IT',location:reference(id),classification,verified:true});
    const findingFor=suffix=>project.findings.find(item=>item.questionId==='BAZ-'+suffix);
    const mfa=findingFor('ACC-03');
    Object.assign(mfa,{title:'Dwa konta pocztowe poza zasadą MFA',owner:'Administrator IT',due:retestDate,
      action:'Objąć konta magazynowe polityką MFA. Sprawdzić całe zestawienie po zmianie.',
      managementResponse:'IT potwierdziło objęcie zasadą obu kont i przekazało nowy raport.'});
    const closing=recordDecision(mfa,{kind:'retest',outcome:'effective',date:retestDate,actor:'Audytor wewnętrzny (demo)',
      evidence:id,note:'Zweryfikowano raport dla wszystkich 32 kont. Oba konta magazynowe są objęte wymuszaniem MFA.'},
    project.evidence.map(item=>item.id),retestDate);
    Object.assign(mfa,closing.finding);
    Object.assign(findingFor('UPD-01'),{title:'Trzy stacje opóźnione z poprawkami',owner:'Administrator IT',due:'2026-12-11',status:'doing',
      managementResponse:'Wyznaczono okno instalacji. IT przedstawi raport po aktualizacji.'});
    Object.assign(findingFor('BAK-02'),{title:'Brak próby odtworzenia systemu zamówień',owner:'Kierownik operacji',due:'2026-12-18',
      impactText:'Jeżeli kopia okaże się nieczytelna, magazyn może nie wznowić pracy i utracić niezrealizowane zamówienia.',
      action:'Odtworzyć kopię w odseparowanym środowisku. Sprawdzić dostęp do zamówień, zapisać czas oraz potwierdzenie właściciela usługi.',
      managementResponse:'Kierownik operacji wyznaczy osobę do odbioru próby.'});
    Object.assign(findingFor('SUP-02'),{title:'Konto dostawcy aktywne po zakończeniu prac',owner:'Administrator IT',due:'2026-12-04',
      action:'Odebrać dostęp do nieużywanego konta, a nowym uprawnieniom nadawać datę wygaśnięcia.'});
    Object.assign(project.report,{
      classification:'Wewnętrzne – dane fikcyjne',
      summary:'Z przeglądu wynika, że priorytetem jest próba odtworzenia systemu zamówień. Wykryto także trzy zaległe aktualizacje i nieodebrany dostęp dostawcy. Poprawkę zasad logowania do poczty potwierdzono ponownie 26 października.',
      limits:'Oceniono 13 wybranych pytań. Pozostałe pozostawiono do sprawdzenia. Oceny odzwierciedlają badaną próbę, a ustalenie o MFA zachowuje stan przed poprawką. Audyt ma charakter ćwiczeniowy i pokazuje pracę audytora wewnętrznego.',
      method:'Rozmowa z kierownikiem operacji i IT, przegląd dokumentów oraz eksportów konfiguracyjnych w trybie odczytu.',
      conclusion:'gaps'
    });
  };
})();
