// Monthly approximation in integer kopecks. All mandatory payments precede
// extra principal payments. Highest nominal rate first, smallest debt breaks ties.
type Loan={amount:number;rate:number;payment:number;graceMonths?:number;grace?:number};
type Strategy='term'|'payment';
export function simulate(loans:Loan[], extra:number, mode:Strategy, months=600) {
  const rows=loans.map(l=>({...l, owing:l.amount, regular:l.payment, add:0,current:0,minimum:0}));
  const order=[...rows].sort((a,b)=>b.rate-a.rate || a.amount-b.amount);
  const base=rows.reduce((s,l)=>s+l.payment,0);
  const schedule=[];
  let interest=0, first=0, second=0, peak=0;
  for(let m=1;m<=months;m++){
    let required=0;
    for(const l of rows) {
      l.current=0;
      if(!l.owing)continue;
      const exempt=m<=(l.graceMonths??0)?(l.grace||0):0;
      const charge=m===1?0:Math.round(Math.max(0,l.owing-exempt)*l.rate/1200);
      interest+=charge;
      l.owing+=charge;
      if(!Number.isSafeInteger(l.owing)||!Number.isSafeInteger(interest))return null;
      const paid=Math.min(l.owing,l.regular);
      l.owing-=paid;
      l.grace=Math.max(0,exempt-paid);
      required+=paid;
      l.current=paid;
      if(m===1) l.minimum=paid;
    }
    let left=extra+(mode==='term'?base-required:0);
    let spent=required;
    for(const l of order) {
      if(!l.owing||!left)continue;
      const add=Math.min(l.owing,left);
      // At unchanged rate and remaining term the annuity scales with principal.
      if(mode==='payment') l.regular=Math.round(l.regular*(l.owing-add)/l.owing);
      l.owing-=add;
      l.grace=Math.max(0,(l.grace||0)-add);
      left-=add;
      spent+=add;
      l.current+=add;
      if(m===1) l.add=add;
    }
    schedule.push({total:spent,parts:rows.map(l=>l.current)});
    if(m===1) first=spent;
    if(m===2) second=spent;
    peak=Math.max(peak,spent);
    if(!rows.some(l=>l.owing))return {months:m,interest,first,second,peak,order,extra,schedule};
  }
  return null;
}
export function toDeadline(loans:Loan[],months:number,mode:Strategy) {
  let lo=0,hi=loans.reduce((sum,l)=>sum+l.amount+Math.round(l.amount*l.rate/1200),0);
  while(lo<hi) {
    const mid=lo+Math.floor((hi-lo)/2);
    if(simulate(loans,mid,mode,months))hi=mid;
    else lo=mid+1;
  }
  return simulate(loans,lo,mode,months);
}
