export interface Owned {owner:string}
export interface Account extends Owned {currency?:string;id:string; source:string; mask:string; alias:string}
export interface Entry extends Owned {
 fx?:{amount:number;rate:string};
 id:string; date:string; type:'income'|'expense'|'extra'|'loan'; fact:number|null; plan:number;
 name:string; category?:string; history?:boolean; accountId?:string|null; bank?:string; posted?:string;
 ownerOverride?:boolean; estimate?:boolean; interestPart?:number; comment?:string
}
export interface DepositTerms {rate:number;principal:number;open:string;due:string;mode:'compound'|'end'|'monthly'}
export interface Deposit extends DepositTerms,Owned {
 id:string; name:string; source:'external'|'balance'; planned?:boolean; closed?:string; paid:number; note?:string; payoutAccount?:string; receipts?:Record<string,string>; returnAccount?:string; fundAccount?:string
}
export interface Goal extends Owned {date:string;target:number;saved:number;protect?:boolean}
export interface Check extends Owned {nativeDelta?:number;id:string;at:string;delta:number}
export interface Transfer {debit:boolean;id:string;from:string;to:string;out?:Entry;incoming?:Entry;credit:boolean;manualId?:string;dueTarget?:number;dueId?:string;applied?:number;kind:string;loanId?:string;settlement?:boolean}
export interface Card extends Owned {
 name:string;accountId:string;interest?:number;interestSnapshot?:Record<string,number>;amount:number;baseline:number;rate:number;date:string;limit:number;
 grace?:{due:string;amount:number;paid:number};planGrace?:boolean;minimum?:{percent?:number;date:string;amount:number;id:string;repeat:boolean}
}
export interface Salary {from:string;account?:string;day:number;second:number;total:number;first:number;skip:string[]}
export interface Settings {
 usualDaily?:number;ignoreHabit?:boolean;pauseUntilPay?:{since:string;seen:string[]}|null;limit:number;capDaily:boolean;reserve:number;preferredAccount:string
}
export interface Group {mode:'equal'|'income'|'weights';weights:Record<string,number>;bills:boolean}
export interface Ledger extends Settings {
 fxRates?:Record<string,{rate:string;date:string}>;
 weekLimits?:Array<{date:string;family:boolean;base:number}>;
 memberBudgets?:Record<string,{reserve:number;usualDaily:number}>;
 monthlyGroups?:Record<string,Group>;
 openingTime:string;opening:number;second?:number;accounts:Account[];records:Entry[];deposits:Deposit[];goals:Goal[];cards:Card[];
 transfers:Transfer[];walletChecks:Check[];familyEnabled:boolean;otherBudget?:Settings;interestOverrides?:Record<string,number>;
 cardMatches?:Record<string,{due:string;part:number;target?:number}>;balances:Array<Owned & {name:string;amount:number;date?:string;paid?:Record<string,number>}>;
 me?:string;partner?:string;members?:Record<string,string>;sharedName?:string;salary?:Salary;partnerSalary?:Salary
}
export interface Projection {
 date:string;income:number;expense:number;extra:number;loan:number;confirmed:number;spent:number;lock:number;
 events:Array<{index:number;kind:string;date?:string;gain?:number}>;items:number[];cardSpent?:number;cardExtra?:number;adjustment?:number;grace?:number;
 saving?:number;living:number;balance?:number|null;low?:number;allowance?:number
}
export interface Scenario {viewer?:string;date?:string;name?:string;owner?:string;price?:number;goal?:Goal;additionalReserve?:number;cashChange?:number;keepLimit?:number;keepToday?:number}
export interface Mix {buckets:{owner:string;category:string;weight:number}[]}
export interface Contract extends Owned {name:string;rows:Entry[];meta?:{principal:number;rate:number}}
