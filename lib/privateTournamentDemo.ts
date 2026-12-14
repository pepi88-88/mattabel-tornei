// Fixed synthetic preview data; never stored in the production database.
export const demoToken='d'.repeat(64)
export const demoId='00000000-0000-4000-8000-000000000019'
export const demoTour='00000000-0000-4000-8000-000000000020'
export const demoEvent={id:demoId,tour_id:demoTour,name:'TORNEO PRIVATO · DEMO',event_date:'2026-12-19',status:'open',groups_public:true,brackets_public:true}
export const demoGroups={groupsCount:2,meta:{A:{capacity:3,format:'pool',bestOf:1},B:{capacity:3,format:'pool',bestOf:1}},
  assign:{'A-1':'a1','A-2':'a2','A-3':'a3','B-1':'b1','B-2':'b2','B-3':'b3'},
  labels:{a1:'Coppia A1',a2:'Coppia A2',a3:'Coppia A3',b1:'Coppia B1',b2:'Coppia B2',b3:'Coppia B3'},
  times:{A:['09:00','09:30','10:00'],B:['09:00','09:30','10:00']},gField:{A:'1',B:'2'},matchFields:{},matchOrder:{},
  scores:{A:[{a:'21',b:'15'},{a:'21',b:'18'},{a:'16',b:'21'}],B:[{a:'21',b:'19'},{a:'21',b:'14'},{a:'15',b:'21'}]}}
export const demoBracket={items:[{id:'demo-platinum',title:'PLATINUM',color:'#ffffff',type:'SE',nTeams:4,source:'gironi',r1:[{A:'A1',B:'B2'},{A:'B1',B:'A2'}],slots:['','','','']}],winnersById:{'demo-platinum':{R1:'A'}},courtsByBracket:{'demo-platinum':{R1:'1',R2:'2'}},bracketScoresById:{'demo-platinum':{R1:{A:21,B:17}}},itaScoresById:{}}
export const previewDemoEnabled=()=>process.env.VERCEL_ENV==='preview'
