import type {Firestore} from "firebase-admin/firestore";
export async function readRecordedInvoiceTotals(db:Firestore){
  const snapshot=await db.collection("stripe_invoices").where("status","==","paid").limit(1001).get();
  const totals:Record<string,{amountMinor:number;invoiceCount:number}>=Object.create(null);
  for(const doc of snapshot.docs.slice(0,1000)){
    const data=doc.data();
    if(typeof data.currency!=="string"||!/^[a-z]{3}$/.test(data.currency)||!Number.isSafeInteger(data.amountPaid)||data.amountPaid<0)continue;
    const total=totals[data.currency]??{amountMinor:0,invoiceCount:0};
    total.amountMinor+=data.amountPaid;
    total.invoiceCount++;
    totals[data.currency]=total;
  }
  return {totals,truncated:snapshot.size>1000,scope:"recorded_paid_invoices",netRevenue:false};
}
