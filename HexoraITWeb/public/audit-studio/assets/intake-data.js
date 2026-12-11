(() => {
  'use strict';

  const sources = {
    ksc:['KSC – art. 5, 5a, 8, 8i, 15–16 oraz załączniki 1–2','https://eli.gov.pl/eli/DU/2026/252/ogl'],
    ministry:['Ministerstwo Cyfryzacji – samoidentyfikacja','https://www.gov.pl/web/cyfryzacja/nowelizacja-ustawy-o-krajowym-systemie-cyberbezpieczenstwa-ksc---jak-dokonac-samoidentyfikacji'],
    faq:['Ministerstwo Cyfryzacji – aktualizowane FAQ KSC','https://www.cyber.gov.pl/assets/pdf/faq-ksc.pdf'],
    size:['Rozporządzenie (UE) 651/2014, załącznik I – wielkość przedsiębiorstwa','https://eur-lex.europa.eu/legal-content/PL/TXT/?uri=CELEX:02014R0651-20230701'],
    authority:['Organy właściwe dla sektorów','https://www.gov.pl/web/cyfryzacja/nowelizacja-ustawy-o-krajowym-systemie-cyberbezpieczenstwa-ksc--organy-wlasciwe-do-spraw-cyberbezpieczenstwa'],
    cert:['ELI – wykaz certyfikatów audytorów KSC','https://eli.gov.pl/eli/DU/2018/1999/ogl'],
    impartiality:['ISO 19011 – wytyczne dotyczące audytowania','https://www.iso.org/standard/19011'],
    map:['Ministerstwo Cyfryzacji – zestawienie wymogów i dokumentów normalizacyjnych','https://www.gov.pl/web/cyfryzacja/nowelizacja-ustawy-o-krajowym-systemie-cyberbezpieczenstwa-ksc---publikacja-zestawienia-wymogow-dokumentow-normalizacyjnych'],
    iso:['ISO/IEC 27001 – system zarządzania bezpieczeństwem informacji','https://www.iso.org/standard/27001'],
    controls:['ISO/IEC 27002 – wskazówki do zabezpieczeń','https://www.iso.org/standard/75652.html'],
    nist:['NIST CSF 2.0 – poradnik dla małych firm','https://csrc.nist.gov/pubs/sp/1300/final'],
    gdpr:['RODO','https://eur-lex.europa.eu/eli/reg/2016/679/oj'],
    kri:['Krajowe Ramy Interoperacyjności – § 19–20','https://eli.gov.pl/eli/DU/2024/773/ogl'],
    dora:['DORA – rozporządzenie (UE) 2022/2554, art. 2','https://eur-lex.europa.eu/eli/reg/2022/2554/oj'],
    digital:['Wymagania dla wskazanych usług cyfrowych – rozporządzenie (UE) 2024/2690','https://eur-lex.europa.eu/eli/reg_impl/2024/2690/oj'],
    cra:['Cyber Resilience Act – rozporządzenie (UE) 2024/2847','https://eur-lex.europa.eu/eli/reg/2024/2847/oj'],
    ot:['IEC 62443-2-1 – program ochrony przemysłowych systemów automatyki','https://webstore.iec.ch/en/publication/62883'],
    cer:['Ustawa o zarządzaniu kryzysowym – odrębne obowiązki podmiotów krytycznych','https://eli.gov.pl/eli/DU/2026/815/ogl']
  };

  // Kategorie służą do wywiadu. Przypisanie do załącznika potwierdza użytkownik po sprawdzeniu rodzaju podmiotu.
  const industries = [
    ['Energia, woda i środowisko', [
      ['electricity','Energia elektryczna – wytwarzanie, dystrybucja, przesył, magazynowanie lub sprzedaż',1],
      ['heat','Ciepłownictwo i chłodnictwo systemowe',1],
      ['oil','Ropa naftowa – wydobycie, transport, rafineria, magazynowanie lub zapasy',1],
      ['gas','Gaz ziemny – obrót, wydobycie, przesył, dystrybucja, magazyny lub LNG',1],
      ['hydrogen','Wodór – produkcja, magazynowanie lub przesył',1],
      ['nuclear','Eksploatacja obiektu energetyki jądrowej',1],
      ['nuclear-invest','Inwestycje w energetyce jądrowej',2],
      ['water','Dostarczanie lub dystrybucja wody pitnej',1],
      ['sewage','Odbiór, usuwanie lub oczyszczanie ścieków',1],
      ['waste-collect','Zbieranie lub transport odpadów jako podstawowa działalność',2],
      ['waste-process','Przetwarzanie odpadów, handel odpadami lub pośrednictwo',2]
    ]],
    ['Transport i logistyka', [
      ['airlines','Przewoźnik lotniczy',1],['airport','Zarządzanie lotniskiem lub służby ruchu lotniczego',1],
      ['rail','Przewóz kolejowy lub zarządzanie infrastrukturą kolejową',1],
      ['shipping','Przewóz wodny, żegluga śródlądowa lub morska',1],
      ['port','Zarządzanie portem lub obsługa ruchu statków',1],
      ['traffic','Zarządzanie ruchem drogowym lub inteligentne systemy transportowe (ITS)',1],
      ['postal','Usługi pocztowe lub kurierskie jako operator pocztowy',2],
      ['road-freight','Przewozy drogowe, spedycja, logistyka lub magazynowanie handlowe',0],
      ['vehicle-service','Warsztat samochodowy, dealer lub wynajem pojazdów',0]
    ]],
    ['Zdrowie, finanse, administracja i nauka', [
      ['clinic','Szpital, przychodnia lub inny podmiot leczniczy',1],
      ['lab','Laboratorium referencyjne UE lub badania i rozwój produktów leczniczych',1],
      ['pharmacy','Apteka ogólnodostępna lub hurtownia farmaceutyczna',1],
      ['drug','Wytwarzanie, import, dystrybucja substancji czynnych lub obrót produktami leczniczymi',1],
      ['crisis-med','Produkcja wyrobów medycznych uznanych za krytyczne podczas stanu zagrożenia zdrowia publicznego',1],
      ['medical','Produkcja wyrobów medycznych lub wyrobów do diagnostyki in vitro',2],
      ['bank','Bankowość – instytucja kredytowa',1],
      ['markets','Infrastruktura rynków finansowych – system obrotu lub kontrahent centralny',1],
      ['finance','Ubezpieczenia, instytucja płatnicza, inwestycje lub kryptoaktywa – sprawdź DORA',0],
      ['public','Administracja, JST, jednostki publiczne lub zadania użyteczności publicznej – sprawdź rodzaj',1],
      ['research','Badania naukowe – organizacja badawcza w rozumieniu załącznika',2],
      ['higher-learning','Uczelnia lub jednostka systemu szkolnictwa wyższego i nauki wymieniona w załączniku',2],
      ['education','Szkoła, przedszkole, szkolenia lub usługi edukacyjne',0],
      ['space','Przestrzeń kosmiczna – infrastruktura naziemna lub POLSA',1]
    ]],
    ['IT, infrastruktura i usługi cyfrowe', [
      ['telecom','Komunikacja elektroniczna – operator telekomunikacyjny lub dostawca internetu',1,'telecom'],
      ['dns','Usługi DNS w rozumieniu ustawy',1,'dns'],['tld','Rejestr domen najwyższego poziomu (TLD)',1,'tld'],
      ['registrar','Rejestracja nazw domen jako usługa',1,'registrar'],
      ['qualified-trust','Kwalifikowane usługi zaufania (eIDAS)',1,'qualified-trust'],
      ['trust','Niekwalifikowane usługi zaufania (eIDAS)',1,'trust'],
      ['cloud-provider','Chmura obliczeniowa – udostępnianie skalowalnych zasobów klientom',1,'digital'],
      ['datacenter','Usługi centrum przetwarzania danych (data center)',1,'digital'],
      ['cdn','Sieć dostarczania treści (CDN)',1,'digital'],
      ['msp','Zarządzanie systemami ICT klientów (MSP, np. outsourcing administracji)',1,'digital'],
      ['mssp','Zarządzane usługi cyberbezpieczeństwa (MSSP, np. obsługa incydentów klientów)',1,'mssp'],
      ['marketplace','Platforma handlowa online dla zewnętrznych sprzedawców',2,'digital'],
      ['search-engine','Wyszukiwarka internetowa',2,'digital'],
      ['social','Platforma usług sieci społecznościowych',2,'digital'],
      ['software','Tworzenie oprogramowania, SaaS lub integracji bez potwierdzonej odrębnej usługi z załącznika',0],
      ['resale','Odsprzedaż licencji lub usług IT bez faktycznego świadczenia usługi zarządzanej',0],
      ['it-internal','Wewnętrzne IT własnej firmy lub korzystanie z usług chmurowych',0],
      ['agency','Agencja digital, hosting strony własnej firmy lub projektowanie stron',0]
    ]],
    ['Produkcja, chemikalia i żywność', [
      ['chemicals','Produkcja lub dystrybucja substancji i mieszanin, wyroby objęte REACH',2],
      ['food-wholesale','Hurtowa dystrybucja żywności',2],['food-industrial','Przemysłowa produkcja lub przetwarzanie żywności',2],
      ['electronics','Produkcja komputerów oraz wyrobów elektronicznych lub optycznych',2],
      ['electrical','Produkcja urządzeń elektrycznych',2],['machinery','Produkcja maszyn i urządzeń',2],
      ['automotive','Produkcja pojazdów samochodowych, przyczep, naczep lub części z właściwego działu',2],
      ['transport-equipment','Produkcja pozostałego sprzętu transportowego, np. statków lub taboru',2],
      ['other-production','Inna produkcja – np. drewno, papier, odzież, meble lub wyroby metalowe',0],
      ['farming','Rolnictwo, gospodarstwo lub hodowla',0],
      ['food-retail','Restauracja, gastronomia lub detaliczna sprzedaż żywności',0]
    ]],
    ['Handel i usługi pozostałe', [
      ['retail','Sklep stacjonarny, handel detaliczny lub własny e-commerce',0],
      ['wholesale','Handel hurtowy poza wskazanymi kategoriami żywności lub chemikaliów',0],
      ['construction','Budownictwo, instalacje i usługi budowlane',0],
      ['property','Nieruchomości, wynajem lub zarządzanie obiektami',0],
      ['accounting','Księgowość, kadry lub doradztwo podatkowe',0],
      ['professional','Prawo, konsulting, architektura, projektowanie lub usługi B2B',0],
      ['media','Reklama, wydawnictwo, media lub usługi kreatywne',0],
      ['hospitality','Hotelarstwo, turystyka, sport lub rekreacja',0],
      ['cleaning','Usługi porządkowe, utrzymanie obiektów lub ochrona fizyczna',0],
      ['personal','Usługi osobiste, rzemiosło lub serwis',0],
      ['nonprofit','Fundacja, stowarzyszenie lub inna organizacja społeczna',0],
      ['other','Inna działalność – opisz w wywiadzie',0]
    ]]
  ];

  const systems = [
    ['identity','Konta, katalog użytkowników lub dostęp zdalny','KON','Sprawdź wymuszanie MFA, role administracyjne i odbieranie uprawnień.'],
    ['mail','Poczta firmowa lub współdzielone skrzynki','POC','Sprawdź MFA poczty, mechanizmy ochrony domeny i zgłaszanie podejrzanych wiadomości.'],
    ['servers','Komputery, serwery lub wirtualizacja','SYS','Zestaw inwentarz z raportem aktualizacji, szyfrowania i ochrony urządzeń.'],
    ['network','Sieć biurowa, Wi-Fi, VPN lub urządzenia brzegowe','SIEC','Ustal granice sieci, zarządzanie dostępem zdalnym i oddzielenie gości.'],
    ['recovery','Systemy bez których firma staje, ERP, pliki lub sprzedaż','CIAG','Z właścicielami usług określ dopuszczalną przerwę i utratę danych. Poproś o zapis odtworzenia.'],
    ['cloud','Chmura lub SaaS używane przez firmę','CLOUD','Uzgodnij podział odpowiedzialności z dostawcą, dostęp administratorów, logi i odzyskiwanie danych.'],
    ['ot','Automatyka, linie produkcyjne, PLC lub SCADA','SIEC','Ustal inwentarz OT, rozdział IT/OT i kontrolę dostępu serwisu. Zacznij od dokumentacji i rozmowy z właścicielem procesu.'],
    ['applications','Własne aplikacje, integracje lub publiczne API','','Przejrzyj odpowiedzialność za wdrożenia, kontrolę dostępu, rejestrowanie zdarzeń i sposób obsługi podatności.'],
    ['suppliers','Obsługa IT przez dostawcę lub krytyczne usługi zewnętrzne','SUPPLY','Zbierz umowy i listę dostawców. Sprawdź dostęp, ciągłość i sposób powiadamiania o incydentach.'],
    ['personal','Dane osobowe klientów lub pracowników','RODO','Ustal zakres przetwarzania, dostęp do danych, odtwarzanie i ścieżkę zgłoszenia naruszenia.'],
    ['products','Wprowadzanie produktów z elementami cyfrowymi na rynek UE','','Ustal rolę w łańcuchu dostaw produktu, okres wsparcia i proces obsługi podatności.']
  ];
  const specialCases = [
    ['critical','Podmiot krytyczny z udokumentowanym statusem'],
    ['key-decision','Udokumentowany status kluczowy z decyzji organu lub Wykazu KSC'],
    ['important-decision','Udokumentowany status ważny z decyzji organu lub Wykazu KSC'],
    ['public-key','Podmiot publiczny objęty załącznikiem nr 1 (po sprawdzeniu wyjątków i progu urzędu gminy)'],
    ['public-important','Jednostka, zakład, instytucja lub spółka samorządowa spełniająca art. 5 ust. 2 pkt 8'],
    ['nonbusiness-key','Podmiot niebędący przedsiębiorcą, wskazany w załączniku nr 1 z nazwy lub rodzaju (po sprawdzeniu zasad szczególnych)'],
    ['nonbusiness-important','Podmiot niebędący przedsiębiorcą, wskazany w załączniku nr 2 z nazwy lub rodzaju'],
    ['nuclear-key','Operator obiektu energetyki jądrowej po uzyskaniu właściwego zezwolenia lub koncesji (art. 5 ust. 9)'],
    ['nuclear-important','Inwestor obiektu energetyki jądrowej z decyzją zasadniczą'],
    ['designation-risk','Znaczenie usługi może uzasadniać decyzję organu (np. jedyny dostawca lub ryzyko systemowe)']
  ];

  const fields = {
    name:200, activity:2500, pkd:100, service:1000, reference:500,
    annex:['one','two','both','none'],
    jurisdiction:['pl','other'], entity:['enterprise','healthcare','public','nonbusiness','defence'],
    group:['standalone','shared','separate','group-unknown'],
    period:['stable','estimated','changed'],
    ownSize:['micro','small','medium','large'],
    specialReviewed:['yes'], isoGoal:['yes','no'], finance:['entity','supplier','no'],
    auditType:['internal','ksc','ordered','cer'], dutiesNow:['yes','no'], dutiesRecent:['yes','no'],
    priorWork:['yes','no'], authority:['yes','no'], auditRoute:['team','body','csirt'],
    credentials:['yes','no'], orderRoute:['yes','no'], cerDuties:['yes','no']
  };
  const activities=new Map(industries.flatMap(([,items])=>items).map(item=>[item[0],item]));
  const numericFields=['awu','turnover','balance','headcount'];
  const listFields={activities:[...activities.keys()],systems:systems.map(item=>item[0]),special:specialCases.map(item=>item[0])};
  const cleanNumber=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value:null;

  function normalizeIntake(value) {
    if(!value||typeof value!=='object'||Array.isArray(value))return null;
    const clean={};
    for(const [key,allowed] of Object.entries(fields)){
      const input=value[key];
      clean[key]=typeof allowed==='number' ? (typeof input==='string'?input.trim().slice(0,allowed):'') : allowed.includes(input)?input:'';
    }
    for(const key of numericFields)clean[key]=cleanNumber(value[key]);
    if(!Number.isSafeInteger(clean.headcount))clean.headcount=null;
    for(const [key,allowed] of Object.entries(listFields))clean[key]=Array.isArray(value[key])?[...new Set(value[key].filter(id=>allowed.includes(id)))]:[];
    return clean;
  }

  const sizeLabels={micro:'Mikroprzedsiębiorstwo',small:'Małe przedsiębiorstwo',medium:'Średnie przedsiębiorstwo',large:'Duże przedsiębiorstwo'};
  const sizeLimits=[['micro',10,2,2],['small',50,10,10],['medium',250,50,43]];
  function calculateSize({awu,turnover,balance}) {
    if(awu===null)return '';
    for(const [size,staff,turnoverLimit,balanceLimit] of sizeLimits){
      if(awu>=staff)continue;
      if((turnover!==null&&turnover<=turnoverLimit)||(balance!==null&&balance<=balanceLimit))return size;
      if(turnover===null||balance===null)return '';
    }
    return 'large';
  }

  const keySpecial={
    critical:'art. 5 ust. 1 pkt 4 lit. c', 'key-decision':'deklarowany status z decyzji lub Wykazu KSC',
    'public-key':'art. 5 ust. 1 pkt 4 lit. d', 'nonbusiness-key':'art. 5 ust. 1 pkt 4 lit. g',
    'nuclear-key':'art. 5 ust. 1 pkt 4 lit. h i ust. 9'
  };
  const importantSpecial={
    'important-decision':'deklarowany status z decyzji lub Wykazu KSC',
    'public-important':'art. 5 ust. 2 pkt 8', 'nonbusiness-important':'art. 5 ust. 2 pkt 7',
    'nuclear-important':'art. 5 ust. 2 pkt 5'
  };
  const keyActivity={dns:'a',tld:'i',registrar:'j','qualified-trust':'b'};

  function sizeRule(annex,size,roles) {
    const aboveSmall=['medium','large'].includes(size);
    if(roles.has('telecom')&&aboveSmall)return ['key','Art. 5 ust. 1 pkt 2'];
    if(roles.has('mssp')&&size!=='micro')return ['key','Art. 5 ust. 1 pkt 3'];
    if((annex==='one'||annex==='both'||roles.has('trust'))&&size==='large')return ['key','Art. 5 ust. 1 pkt 1'];
    if(roles.has('telecom'))return ['important','Art. 5 ust. 2 pkt 4'];
    if(roles.has('trust'))return ['important','Art. 5 ust. 2 pkt 3'];
    if((annex==='one'||annex==='both')&&size==='medium')return ['important','Art. 5 ust. 2 pkt 1'];
    if((annex==='two'||annex==='both')&&aboveSmall)return ['important','Art. 5 ust. 2 pkt 2'];
    return ['none','Podana wielkość nie spełnia progu dla rozpoznanego rodzaju działalności.'];
  }

  function qualify(data, size, roles, annex) {
    const pending=reason=>['review',reason];
    if(data.special.includes('key-decision')&&data.special.includes('important-decision'))
      return pending('Podano dwa różne statusy z decyzji lub Wykazu KSC. Sprawdź aktualny wpis i podstawę prawną.');
    if(data.special.includes('key-decision'))return ['key','Status kluczowy podany na podstawie decyzji lub Wykazu KSC. Sprawdź jego aktualność i zakres.'];
    if(data.entity==='defence')return pending('Sprawdź wyłączenie lub decyzję MON według art. 5 ust. 10–11.');
    if(data.entity!=='public'&&data.jurisdiction!=='pl'){
      return data.jurisdiction==='other'
        ? ['foreign','Sprawdź przepisy państwa właściwego dla usługi. Polskie reguły nie rozstrzygają statusu w innym państwie.']
        : pending('Ustal, czy Polska jest właściwa dla usługi według art. 5a. Przy usługach transgranicznych sprawdź zasady siedziby i przedstawiciela.');
    }
    const keyCase=data.special.find(id=>Object.hasOwn(keySpecial,id)&&!(data.entity==='healthcare'&&id==='nonbusiness-key'));
    if(keyCase)return ['key',keySpecial[keyCase]];
    const keyRole=[...roles].find(id=>Object.hasOwn(keyActivity,id));
    if(keyRole)return ['key','Art. 5 ust. 1 pkt 4 lit. '+keyActivity[keyRole]];
    const importantCase=data.special.find(id=>Object.hasOwn(importantSpecial,id));
    if(data.entity==='healthcare'){
      if(data.headcount===null)return pending('Ustal liczbę zatrudnionych w podmiocie leczniczym niebędącym przedsiębiorcą. Stosuje się art. 5 ust. 8.');
      if(data.headcount>=250)return ['key','Art. 5 ust. 8 pkt 2'];
      if(data.headcount>=50)return ['important','Art. 5 ust. 8 pkt 1'];
    }
    if(!data.entity)return pending('Ustal formę podmiotu oraz przesłanki szczególne w art. 5.');
    let outcome=importantCase?['important',importantSpecial[importantCase]]:['none','Nie wskazano działalności ani przesłanki objętej automatyczną klasyfikacją.'];
    if(data.entity==='enterprise'){
      if(!annex)return pending('Potwierdź dokładny rodzaj podmiotu i właściwy załącznik. Sam opis sektora lub kod PKD nie wystarcza.'+(importantCase?' Podano już przesłankę podmiotu ważnego.':''));
      const roleBased=['telecom','mssp','trust'].some(role=>roles.has(role));
      if(annex!=='none'||roleBased){
        if(!size||!data.group||!data.period||data.period==='changed'){
          return pending('Potwierdź wielkość na podstawie RJR i danych finansowych, uwzględnij powiązania i regułę dwóch okresów przy zmianie kategorii.');
        }
        const bySize=sizeRule(annex,size,roles);
        if(data.group==='separate'||data.group==='group-unknown'){
          const byOwn=data.ownSize?sizeRule(annex,data.ownSize,roles):null;
          if(!byOwn||byOwn[0]!==bySize[0]){
            return pending('Po agregacji grupy wstępny wynik to „'+statusLabels[bySize[0]]+'”. Potwierdź dane samej firmy oraz niezależność systemów lub brak wspólnego świadczenia usług (art. 5 ust. 6–7).');
          }
        }
        if(bySize[0]==='key'&&importantCase==='important-decision')
          return pending('Z podanych danych wynika możliwa kwalifikacja jako podmiot kluczowy, choć podano status ważny. Zweryfikuj datę i podstawę wpisu lub decyzji.');
        if(bySize[0]==='key'||!importantCase)outcome=bySize;
      }
    }else if(!importantCase&&data.entity!=='healthcare'){
      return pending('Potwierdź szczegółowy rodzaj podmiotu, zadania publiczne lub wskazanie w załączniku i zaznacz właściwą przesłankę szczególną.');
    }
    if(outcome[0]!=='key'&&!data.specialReviewed&&!data.special.includes('important-decision')){
      return pending('Sprawdź przypadki niezależne od wielkości oraz udokumentowany wpis lub decyzję. Wstępny wynik według zaznaczonych kryteriów to „'+statusLabels[outcome[0]]+'”.');
    }
    if(outcome[0]==='none'&&data.special.includes('designation-risk')){
      return pending('Możliwe indywidualne rozstrzygnięcie organu. Sprawdź przesłanki art. 7l i ewentualną decyzję.');
    }
    return outcome;
  }

  const statusLabels={key:'Prawdopodobnie podmiot kluczowy',important:'Prawdopodobnie podmiot ważny',
    none:'Brak wskazanej przesłanki KSC',review:'Kwalifikacja do potwierdzenia',foreign:'Sprawdź jurysdykcję zagraniczną'};

  function recommend(input) {
    const data=normalizeIntake(input);
    const chosen=data.activities.map(id=>activities.get(id));
    const roles=new Set(chosen.map(item=>item[3]).filter(Boolean));
    const suggested=new Set(chosen.map(item=>item[2]).filter(Boolean));
    const annex=data.annex||(suggested.size===2?'both':suggested.has(1)?'one':suggested.has(2)?'two':'');
    const size=calculateSize(data);
    const [status,reason]=qualify(data,size,roles,annex);
    const relevant= status==='key'||status==='important';
    const potential=status==='review'&&(data.annex==='one'||data.annex==='two'||data.annex==='both'||
      chosen.some(item=>item[2])||data.special.length>0);
    const financial=data.finance==='entity'||data.activities.some(id=>['bank','markets','finance'].includes(id));
    const financialSector=data.activities.some(id=>['bank','markets'].includes(id));
    const steps=[
      'Wskaż kluczowe usługi, ich właścicieli, najważniejsze ryzyka i zależności. Uzgodnij zakres oraz sposób przechowywania dowodów.',
      'Na początek sprawdź MFA kont narażonych na przejęcie, zaległe aktualizacje, odtwarzanie z kopii oraz drogę zgłoszenia i eskalacji incydentu.'
    ];
    const references=[
      ['Dobre praktyki','NIST CSF 2.0','Zacznij od odpowiedzialności, identyfikacji usług, ochrony, wykrywania, reakcji i odtwarzania.','nist']
    ];
    const modules=new Set(['BAZ']);

    if(relevant||potential){
      modules.add('NIS2');
      references.push(['Przepisy do weryfikacji','KSC / NIS2',financialSector
        ? 'Ustal obowiązki pozostające w KSC dla sektora bankowości i infrastruktury rynków finansowych zgodnie z art. 8i. Audyt sektorowy zaplanuj według właściwego trybu.'
        : 'Sprawdź wpis do Wykazu, SZBI oparty na ryzyku, szkolenia, dokumentację, dostawców, obsługę i zgłaszanie incydentów oraz korzystanie z S46 według właściwych przepisów.','ksc']);
      if(!financialSector&&status==='key')steps.push('Ustal cykl audytu ustawowego z art. 15–16 i właściwe przepisy przejściowe. Zasadą jest audyt co najmniej raz na trzy lata. Zweryfikuj wykonawcę i wymagania sektorowe.');
      if(!financialSector&&status==='important')steps.push('Zaplanuj sprawdzanie skuteczności zabezpieczeń. Organ może nakazać zewnętrzny audyt po poważnym incydencie lub innym naruszeniu ustawy (art. 15 ust. 1b).');
      if(potential)steps.push('Zanim przyjmiesz zakres formalny, potwierdź kwalifikację w dokumentach lub z właściwym organem.');
    }
    if(relevant||potential||data.isoGoal==='yes'){
      modules.add('ISO27001');
      modules.add('ISO27002');
      references.push(['Norma wspierająca','ISO/IEC 27001','Uporządkuj zarządzanie ryzykiem i SZBI. Osobno potwierdź ewentualny wymóg certyfikacji w umowie lub przepisie.','iso'],
        ['Wskazówki wdrożeniowe','ISO/IEC 27002','Dobierz zabezpieczenia organizacyjne, osobowe, fizyczne i technologiczne do ryzyka.','controls']);
    }
    if(financial||data.finance==='supplier')references.push(['Przepisy do weryfikacji','DORA',financial
      ? 'Zweryfikuj rodzaj podmiotu, wyłączenia i obowiązki DORA. Dla bankowości i infrastruktury rynków finansowych sprawdź równolegle art. 8i KSC.'
      : 'Sprawdź wymagania umów z klientami finansowymi i własną rolę dostawcy ICT, w tym ewentualne wyznaczenie jako dostawcy krytycznego.','dora']);
    if(['digital','mssp','dns','tld','qualified-trust','trust'].some(role=>roles.has(role)))references.push(['Przepisy do weryfikacji','Rozporządzenie (UE) 2024/2690','Sprawdź, czy świadczona usługa i status podmiotu mieszczą się w zakresie. Przejrzyj środki techniczne i kryteria istotności incydentów.','digital']);
    if(data.special.includes('critical'))references.push(['Przepisy do weryfikacji','Odporność podmiotu krytycznego','Zweryfikuj również odrębny zakres i wykonawcę audytu według przepisów o zarządzaniu kryzysowym.','cer']);
    for(const [id,,module,action] of systems){
      if(!data.systems.includes(id))continue;
      if(module)modules.add(module);
      steps.push(action);
    }
    if(data.systems.includes('personal'))references.push(['Przepisy do weryfikacji','RODO','Potwierdź rolę administratora lub procesora oraz środki odpowiednie do ryzyka i obsługę naruszeń.','gdpr']);
    if(data.entity==='public'&&data.jurisdiction==='pl'){
      modules.add('KRI');
      references.push(['Przepisy do weryfikacji','KRI','Ustal, które systemy obsługują zadania publiczne i jakie wymagania mają do nich zastosowanie.','kri']);
    }
    if(data.systems.includes('products'))references.push(['Przepisy do weryfikacji','Cyber Resilience Act','Ustal kategorię produktu i rolę firmy, następnie zweryfikuj wyłączenia i terminy poszczególnych obowiązków.','cra']);
    if(data.systems.includes('ot'))references.push(['Normy wspierające','IEC 62443','Dobierz właściwe części serii do roli właściciela, integratora lub dostawcy systemu przemysłowego.','ot']);
    const activityScope=data.activity||chosen.map(([,label])=>label).join(', ');
    const systemsScope=data.service||systems.filter(([id])=>data.systems.includes(id)).map(([,label])=>label).join(', ');
    const scope=[activityScope,systemsScope].filter(Boolean).join('\n\n').slice(0,4000);
    const assumedAnnex=!data.annex&&Boolean(annex);
    return {status,reason,size,annex,assumedAnnex,scope,modules:[...modules],steps,references};
  }

  function assessAuditor(data) {
    const type=data.auditType;
    if(!type)return ['review','Wybierz rodzaj zlecenia.'];
    if(type==='cer'){
      if(data.cerDuties==='yes')return ['blocked','Ta osoba jest wyłączona z audytu na podstawie art. 6zza ust. 4 ustawy o zarządzaniu kryzysowym.'];
      return ['review','Zweryfikuj zadania i dwuletni okres z art. 6zza ust. 4, wymagania dla wykonawców oraz ewentualne zastosowanie ścieżki certyfikacji z art. 6zza ust. 6.'];
    }
    if(type==='internal'){
      if(data.priorWork==='yes'||data.dutiesNow==='yes'||data.dutiesRecent==='yes')return ['review','Sprawdź konflikt interesów. Własne wdrożenia i czynności oddaj do oceny niezależnej osobie. Możesz zebrać materiały lub wykonać samoocenę odpowiednio opisaną w zleceniu.'];
      if(data.authority!=='yes'||data.priorWork!=='no')return ['review','Potwierdź zgodę, zakres, kompetencje oraz brak konfliktu interesów przed rozpoczęciem.'];
      return ['pass','Z odpowiedzi wynika, że można zacząć uzgodniony przegląd wstępny.'];
    }
    if(data.dutiesNow==='yes'||data.dutiesRecent==='yes')return ['blocked','Ta osoba jest wyłączona z audytu ustawowego na podstawie art. 15 ust. 2a KSC. Wyznacz inną osobę.'];
    if(data.dutiesNow!=='no'||data.dutiesRecent!=='no')return ['review','Porównaj faktyczne zadania osoby z art. 8 oraz 9–13 KSC za okres od roku przed planowaną datą rozpoczęcia.'];
    if(type==='ordered'&&data.orderRoute==='no')return ['unqualified','Wybrany wykonawca nie spełnia warunków wskazanych w decyzji organu.'];
    if(type==='ordered'&&data.orderRoute!=='yes')return ['review','Sprawdź rodzaj uprawnionego wykonawcy i termin wskazane w decyzji organu.'];
    if(data.auditRoute&&data.credentials==='no')return ['unqualified','Wybrany wykonawca nie spełnia wymagań wskazanej ścieżki art. 15 ust. 2 KSC.'];
    if(!data.auditRoute||data.credentials!=='yes')return ['review','Sprawdź ścieżkę wykonawcy oraz dokumenty potwierdzające kwalifikacje, akredytację albo właściwość CSIRT sektorowego.'];
    if(data.priorWork!=='no'||data.authority!=='yes')return ['review','Rozstrzygnij konflikt interesów oraz potwierdź upoważnienie, zakres i kompetencje przed zleceniem.'];
    return ['pass','Z odpowiedzi wynika brak wskazanej przeszkody. Udokumentuj podstawę kwalifikacji i sprawdź te same warunki dla wszystkich osób wykonujących audyt.'];
  }

  window.AUDIT_INTAKE={sources,industries,systems,specialCases,numericFields,sizeLabels,statusLabels,normalizeIntake,recommend,assessAuditor};
})();
