(() => {
  'use strict';

  // Roboczodni weryfikacji na część zakresu. Przygotowanie i raport liczymy raz.
  const effortByModule = {
    BAZ:[1.75,3.5], KON:[.75,1.5], CIAG:[.75,1.5], SIEC:[.75,1.5], SYS:[.75,1.75], POC:[.75,1.5],
    CLOUD:[1,1.75], 'CLOUD-ADV':[.75,1.5], SUPPLY:[.75,1.75],
    NIS2:[1,1.75], 'NIS2-OPS':[1.25,2.5], 'NIS2-KSC':[1.5,3],
    ISO27001:[1,2], 'ISO27001-SZBI':[1.25,2.5], 'ISO27001-MAT':[1.5,3],
    ISO27002:[.75,1.5], 'ISO27002-OPS':[1,1.75], 'ISO27002-VERIFY':[1.25,2.5],
    RODO:[.75,1.75], KRI:[1.5,3]
  };
  const scale = {focused:.8,standard:1,complex:1.55};
  const dayRate = [1600,2600];
  const references = [
    {label:'IT Services – stawka i przykłady KRI/KSC', detail:'2 000 zł netto za roboczodzień', url:'https://audyty.audytor-it.pl/wycena/'},
    {label:'AIBC – przegląd gotowości NIS2/KSC', detail:'od 2 900 zł netto', url:'https://platforma.aibc.pl/uslugi/przeglad-gotowosci-nis2-ksc'},
    {label:'Creative Comp – audyt infrastruktury IT', detail:'od 5 000 zł netto zdalnie, od 7 000 zł z wizytą', url:'https://ccit.pl/oferta/cyberbezpieczenstwo/audyt-bezpieczenstwa-it/'},
    {label:'nFlo – analiza luk ISO/IEC 27001', detail:'20 000–35 000 zł netto w szerszym pakiecie analizy luk', url:'https://nflo.pl/uslugi/audyty-bezpieczenstwa/'},
    {label:'kancelaria365 – audyt RODO online z dokumentacją', detail:'od 1 690 zł netto', url:'https://kancelaria365.pl/cennik/'},
    {label:'audytkri.info – pakiet KRI dla małej jednostki', detail:'4 000–8 000 zł netto', url:'https://audytkri.info/cena-audytu-kri'}
  ];

  function estimateAudit(templates, complexity) {
    const modules = new Map();
    for(const template of templates){
      if(!template.questions.length)continue;
      const previous=modules.get(template.id)??0;
      modules.set(template.id,Math.max(previous,template.questions.length));
    }
    if(!modules.size)return null;
    const workload=Object.hasOwn(scale,complexity)?scale[complexity]:scale.standard;
    let low=.75, high=1.5;
    for(const [id,count] of modules){
      const effort=Object.hasOwn(effortByModule,id)?effortByModule[id]:[count*.06,count*.13];
      low+=effort[0];
      high+=effort[1];
    }
    const days=[Math.floor(low*workload*4)/4,Math.ceil(high*workload*4)/4];
    const net=[Math.floor(days[0]*dayRate[0]/500)*500,Math.ceil(days[1]*dayRate[1]/500)*500];
    return {days, net};
  }

  window.AUDIT_ESTIMATE={estimateAudit,dayRate,references};
})();
