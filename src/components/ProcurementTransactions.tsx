import {useCallback,useEffect,useState,type FormEvent} from "react";
import {ClipboardList,PackageCheck,Plus,RefreshCw,Truck} from "lucide-react";
import {supabase} from "../lib/supabase";
import {useTenant} from "./AuthGate";
import {SupplierCreditNotes} from "./SupplierCreditNotes";

type Company={id:string;name:string};
type Supplier={id:string;company_id:string|null;name:string};
type Item={id:string;sku:string;name:string;standard_cost:number|null;tracking_method:string};
type Warehouse={id:string;company_id:string|null;branch_id:string|null;name:string};
type PO={id:string;company_id:string|null;supplier_id:string;po_no:string;order_date:string;expected_date:string|null;currency:string;status:string;subtotal:number;tax_total:number;total:number};
type POLine={id:string;purchase_order_id:string;item_id:string;line_no:number;quantity:number;unit_price:number;tax_rate:number;line_total:number};
type Receipt={id:string;company_id:string;purchase_order_id:string;warehouse_id:string;receipt_no:string;received_date:string;status:string};
type ReceiptLine={id:string;goods_receipt_id:string;purchase_order_line_id:string;quantity:number;unit_cost:number};
type Requisition={id:string;company_id:string|null;requisition_no:string;request_date:string;required_date:string|null;purpose:string|null;status:string};
type Stock={item_id:string;warehouse_id:string;quantity_on_hand:number;average_cost:number;quantity_quarantined:number;quantity_scrapped:number};
type Bill={id:string;company_id:string|null;supplier_id:string;bill_no:string;supplier_invoice_no:string|null;bill_date:string;due_date:string|null;currency:string;status:string;total:number;balance_due:number;match_status:string};
type Settlement={id:string;supplier_bill_id:string|null;settlement_no:string;settlement_date:string;amount:number;status:string;};
type SupplierReturn={id:string;item_id:string;warehouse_id:string;quantity:number;unit_cost:number|null;movement_date:string;notes:string|null};

export function ProcurementTransactions({initialTab="Purchase orders"}:{initialTab?:"Requisitions"|"Purchase orders"|"Goods receipts"|"Stock ledger"|"Supplier bills & ledger"|"Supplier returns"|"Supplier credit notes"}){
 const {id:tenantId}=useTenant();
 const [tab,setTab]=useState<"Requisitions"|"Purchase orders"|"Goods receipts"|"Stock ledger"|"Supplier bills & ledger"|"Supplier returns"|"Supplier credit notes">(initialTab);
 useEffect(()=>setTab(initialTab),[initialTab]);
 const [companies,setCompanies]=useState<Company[]>([]);const [suppliers,setSuppliers]=useState<Supplier[]>([]);const [items,setItems]=useState<Item[]>([]);const [warehouses,setWarehouses]=useState<Warehouse[]>([]);const [lots,setLots]=useState<any[]>([]);const [bins,setBins]=useState<any[]>([]);const [serials,setSerials]=useState<any[]>([]);
 const [requisitions,setRequisitions]=useState<Requisition[]>([]);const [orders,setOrders]=useState<PO[]>([]);const [lines,setLines]=useState<POLine[]>([]);const [receipts,setReceipts]=useState<Receipt[]>([]);const [receiptLines,setReceiptLines]=useState<ReceiptLine[]>([]);const [stock,setStock]=useState<Stock[]>([]);
 const [bills,setBills]=useState<Bill[]>([]);const [settlements,setSettlements]=useState<Settlement[]>([]);const [returns,setReturns]=useState<SupplierReturn[]>([]);
 const [billDraft,setBillDraft]=useState({company_id:"",supplier_id:"",bill_no:"",supplier_invoice_no:"",bill_date:new Date().toISOString().slice(0,10),due_date:"",currency:"USD",total:"0"});
 const [billLineDraft,setBillLineDraft]=useState({receipt_line_id:"",quantity:"1",unit_price:"0",tax_rate:"0"});
 const [billMatchLines,setBillMatchLines]=useState<Array<{goods_receipt_line_id:string;billed_quantity:string;unit_price:string;tax_rate:string}>>([]);
 const [returnDraft,setReturnDraft]=useState({company_id:"",supplier_id:"",warehouse_id:"",item_id:"",quantity:"1",unit_cost:"0",return_date:new Date().toISOString().slice(0,10),reason:"",lot_id:"",bin_id:"",serial_ids:[] as string[]});
 const [req,setReq]=useState({company_id:"",required_date:"",purpose:""});
 const [po,setPo]=useState({company_id:"",supplier_id:"",expected_date:"",currency:"USD",item_id:"",quantity:"1",unit_price:"0",tax_rate:"0"});
 const [poLines,setPoLines]=useState<Array<{item_id:string;quantity:string;unit_price:string;tax_rate:string}>>([]);
 const [receipt,setReceipt]=useState({purchase_order_id:"",purchase_order_line_id:"",warehouse_id:"",received_date:new Date().toISOString().slice(0,10),quantity:"1",unit_cost:"0",lot_id:"",bin_id:"",serial_numbers:""});
 const [quarantineDraft,setQuarantineDraft]=useState({item_id:"",warehouse_id:"",quantity:"1"});
 const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  if(!supabase||!tenantId)return;setLoading(true);setError("");
  const [co,su,it,wh,lotRes,binRes,serialRes,rq,poRes,ln,gr,grl,st,bi,se,ret]=await Promise.all([
   supabase.from("companies").select("id,name").eq("tenant_id",tenantId).order("name"),
   supabase.from("suppliers").select("id,company_id,name").eq("tenant_id",tenantId).eq("status","active").order("name"),
   supabase.from("items").select("id,sku,name,standard_cost,tracking_method").eq("tenant_id",tenantId).eq("is_active",true).order("sku"),
   supabase.from("warehouses").select("id,company_id,branch_id,name").eq("tenant_id",tenantId).eq("is_active",true).order("name"),
   supabase.from("item_lots").select("id,item_id,lot_number,expiry_date,status").eq("tenant_id",tenantId).eq("status","active").order("lot_number"),
   supabase.from("warehouse_bins").select("id,warehouse_id,code,name").eq("tenant_id",tenantId).order("code"),
   supabase.from("item_serial_numbers").select("id,item_id,serial_number,status,warehouse_id,bin_id,lot_id").eq("tenant_id",tenantId),
   supabase.from("purchase_requisitions").select("id,company_id,requisition_no,request_date,required_date,purpose,status").eq("tenant_id",tenantId).order("request_date",{ascending:false}),
   supabase.from("purchase_orders").select("id,company_id,supplier_id,po_no,order_date,expected_date,currency,status,subtotal,tax_total,total").eq("tenant_id",tenantId).order("order_date",{ascending:false}),
   supabase.from("purchase_order_lines").select("id,purchase_order_id,item_id,line_no,quantity,unit_price,tax_rate,line_total").eq("tenant_id",tenantId),
   supabase.from("goods_receipts").select("id,company_id,purchase_order_id,warehouse_id,receipt_no,received_date,status").eq("tenant_id",tenantId).order("received_date",{ascending:false}),
   supabase.from("goods_receipt_lines").select("id,goods_receipt_id,purchase_order_line_id,quantity,unit_cost").eq("tenant_id",tenantId),
   supabase.from("stock_balances").select("item_id,warehouse_id,quantity_on_hand,average_cost,quantity_quarantined,quantity_scrapped").eq("tenant_id",tenantId),
   supabase.from("supplier_bills").select("id,company_id,supplier_id,bill_no,supplier_invoice_no,bill_date,due_date,currency,status,total,balance_due,match_status").eq("tenant_id",tenantId).order("bill_date",{ascending:false}),
   supabase.from("finance_settlements").select("id,supplier_bill_id,settlement_no,settlement_date,amount,status").eq("tenant_id",tenantId).eq("settlement_type","supplier_payment").order("settlement_date",{ascending:false}),
   supabase.from("stock_movements").select("id,item_id,warehouse_id,quantity,unit_cost,movement_date,notes").eq("tenant_id",tenantId).eq("reference_type","supplier_return").order("movement_date",{ascending:false})
  ]);
  const failed=[co,su,it,wh,lotRes,binRes,serialRes,rq,poRes,ln,gr,grl,st,bi,se,ret].find(x=>x.error);if(failed?.error)setError(failed.error.message);
  setCompanies(co.data??[]);setSuppliers(su.data??[]);setItems(it.data??[]);setWarehouses(wh.data??[]);setLots(lotRes.data??[]);setBins(binRes.data??[]);setSerials(serialRes.data??[]);setRequisitions(rq.data??[]);setOrders(poRes.data??[]);setLines(ln.data??[]);setReceipts(gr.data??[]);setReceiptLines(grl.data??[]);setStock(st.data??[]);setBills(bi.data??[]);setSettlements(se.data??[]);setReturns(ret.data??[]);setLoading(false);
 },[tenantId]);
 useEffect(()=>{void load();},[load]);
 const companyName=(id:string|null)=>id?companies.find(c=>c.id===id)?.name??"Company":"Tenant-wide";
 const supplierName=(id:string)=>suppliers.find(s=>s.id===id)?.name??"Supplier";
 const itemName=(id:string)=>items.find(i=>i.id===id)?.name??"Item";
 const warehouseName=(id:string)=>warehouses.find(w=>w.id===id)?.name??"Warehouse";
 const money=(n:number,c:string)=>new Intl.NumberFormat(undefined,{style:"currency",currency:c||"USD",maximumFractionDigits:2}).format(Number(n||0));
 const eligibleSuppliers=suppliers.filter(s=>s.company_id===po.company_id);
 const eligibleWarehouses=warehouses.filter(w=>w.company_id===orders.find(o=>o.id===receipt.purchase_order_id)?.company_id);
 const receiptOrder=orders.find(o=>o.id===receipt.purchase_order_id);const receiptLine=receiptOrder?lines.find(l=>l.id===receipt.purchase_order_line_id&&l.purchase_order_id===receiptOrder.id):undefined;const receiptItem=items.find(i=>i.id===receiptLine?.item_id);
 const eligibleReceiptLots=lots.filter(l=>l.item_id===receiptLine?.item_id&&(!l.expiry_date||l.expiry_date>=new Date().toISOString().slice(0,10)));const eligibleReceiptBins=bins.filter(b=>b.warehouse_id===receipt.warehouse_id);
 const returnItem=items.find(i=>i.id===returnDraft.item_id);const returnLots=lots.filter(l=>l.item_id===returnDraft.item_id&&l.status==="active");const returnBins=bins.filter(b=>b.warehouse_id===returnDraft.warehouse_id);const returnSerials=serials.filter(x=>x.item_id===returnDraft.item_id&&x.status==="available"&&x.warehouse_id===returnDraft.warehouse_id&&x.bin_id===(returnDraft.bin_id||null)&&x.lot_id===(returnDraft.lot_id||null));
 const orderLines=(id:string)=>lines.filter(l=>l.purchase_order_id===id);
 const eligibleBillReceiptLines=receiptLines.filter(rl=>{
  const gr=receipts.find(r=>r.id===rl.goods_receipt_id);
  const pol=lines.find(l=>l.id===rl.purchase_order_line_id);
  const order=pol?orders.find(o=>o.id===pol.purchase_order_id):undefined;
  return gr?.status==="posted"&&order?.company_id===billDraft.company_id&&order?.supplier_id===billDraft.supplier_id&&["open","approved","partially_received","received"].includes(order.status);
 });
 const selectedBillReceiptLine=receiptLines.find(rl=>rl.id===billLineDraft.receipt_line_id);
 function addBillMatchLine(){
  const qty=Number(billLineDraft.quantity),price=Number(billLineDraft.unit_price),tax=Number(billLineDraft.tax_rate);
  if(!selectedBillReceiptLine||!Number.isFinite(qty)||qty<=0||!Number.isFinite(price)||price<0||!Number.isFinite(tax)||tax<0||tax>100){setError("Select a posted goods-receipt line and enter valid invoice quantity, price and tax.");return;}
  if(billMatchLines.some(l=>l.goods_receipt_line_id===selectedBillReceiptLine.id)){setError("This goods-receipt line is already in the invoice draft.");return;}
  setBillMatchLines(current=>[...current,{goods_receipt_line_id:selectedBillReceiptLine.id,billed_quantity:String(qty),unit_price:String(price),tax_rate:String(tax)}]);
  setBillLineDraft({receipt_line_id:"",quantity:"1",unit_price:"0",tax_rate:"0"});setError("");setNotice("Invoice match line added.");
 }

 async function createRequisition(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;setBusy(true);setError("");setNotice("");
  const no=`PR-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;
  const {error:insertError}=await supabase.from("purchase_requisitions").insert({tenant_id:tenantId,company_id:req.company_id||null,requisition_no:no,required_date:req.required_date||null,purpose:req.purpose.trim()||null,status:"submitted"});
  if(insertError)setError(insertError.message);else{setReq({company_id:"",required_date:"",purpose:""});setNotice("Purchase requisition submitted.");await load();}setBusy(false);
 }
 async function releaseQuarantinedStock(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const qty=Number(quarantineDraft.quantity);
  const balance=stock.find(s=>s.item_id===quarantineDraft.item_id&&s.warehouse_id===quarantineDraft.warehouse_id);
  if(!balance||!Number.isFinite(qty)||qty<=0||qty>Number(balance.quantity_quarantined)){setError("Release quantity must be positive and cannot exceed quarantined stock.");return;}
  setBusy(true);setError("");setNotice("");
  const {error:e1}=await supabase.from("stock_movements").insert({tenant_id:tenantId,item_id:quarantineDraft.item_id,warehouse_id:quarantineDraft.warehouse_id,movement_type:"quarantine_release",quantity:qty,unit_cost:balance.average_cost,reference_type:"quarantine_release",notes:"Quality-approved release from quarantine"});
  if(e1)setError(e1.message);else{setNotice("Quarantined stock released to available inventory.");setQuarantineDraft({item_id:"",warehouse_id:"",quantity:"1"});await load();}
  setBusy(false);
 }
 async function createSupplierReturn(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const qty=Number(returnDraft.quantity),cost=Number(returnDraft.unit_cost);
  const supplier=suppliers.find(s=>s.id===returnDraft.supplier_id),warehouse=warehouses.find(w=>w.id===returnDraft.warehouse_id);
  const balance=stock.find(s=>s.item_id===returnDraft.item_id&&s.warehouse_id===returnDraft.warehouse_id);
  if(!supplier||supplier.company_id!==returnDraft.company_id||!warehouse||warehouse.company_id!==returnDraft.company_id){setError("Supplier and warehouse must belong to the selected company.");return;}
  if(!Number.isFinite(qty)||qty<=0||!Number.isFinite(cost)||cost<0){setError("Enter a positive return quantity and a valid unit cost.");return;}
  if(!balance||Number(balance.quantity_on_hand)<qty){setError("Return quantity exceeds available warehouse stock.");return;}
  if(!returnDraft.reason.trim()){setError("Enter the supplier return reason.");return;}
  setBusy(true);setError("");setNotice("");
  const ref="SR-"+new Date().toISOString().slice(0,10).replaceAll("-","")+"-"+Math.random().toString(36).slice(2,6).toUpperCase();
  const {data:result,error:insertError}=await supabase.rpc("post_supplier_stock_return",{p_item_id:returnDraft.item_id,p_warehouse_id:returnDraft.warehouse_id,p_quantity:qty,p_unit_cost:cost,p_lot_id:returnDraft.lot_id||null,p_bin_id:returnDraft.bin_id||null,p_serial_ids:returnDraft.serial_ids,p_movement_date:returnDraft.return_date,p_reference:ref,p_notes:supplier.name+" · "+returnDraft.reason.trim()});
  if(insertError)setError(insertError.message);else{setNotice("Supplier return "+ref+" posted with lot/bin/serial traceability. "+(result?.serials_returned??0)+" serials marked returned.");setReturnDraft({...returnDraft,item_id:"",quantity:"1",unit_cost:"0",reason:"",lot_id:"",bin_id:"",serial_ids:[]});await load();}
  setBusy(false);
 }
 async function createSupplierBill(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const supplier=suppliers.find(s=>s.id===billDraft.supplier_id);
  if(!supplier||supplier.company_id!==billDraft.company_id){setError("Supplier must belong to the selected company.");return;}
  if(!billDraft.supplier_invoice_no.trim()){setError("Supplier invoice number is required for three-way matching.");return;}
  if(!billMatchLines.length){setError("Add at least one posted goods-receipt line to match this supplier invoice.");return;}
  if(billDraft.due_date&&billDraft.due_date<billDraft.bill_date){setError("Due date cannot be earlier than bill date.");return;}
  const normalized=billMatchLines.map(line=>({goods_receipt_line_id:line.goods_receipt_line_id,billed_quantity:Number(line.billed_quantity),unit_price:Number(line.unit_price),tax_rate:Number(line.tax_rate)}));
  if(normalized.some(line=>!Number.isFinite(line.billed_quantity)||line.billed_quantity<=0||!Number.isFinite(line.unit_price)||line.unit_price<0||!Number.isFinite(line.tax_rate)||line.tax_rate<0||line.tax_rate>100)){setError("Invoice contains an invalid line quantity, unit price or tax rate.");return;}
  setBusy(true);setError("");setNotice("");
  const billNo=billDraft.bill_no.trim()||`VB-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;
  const {data,error:matchError}=await supabase.rpc("create_supplier_bill_three_way_match",{p_tenant_id:tenantId,p_company_id:billDraft.company_id,p_supplier_id:billDraft.supplier_id,p_bill_no:billNo,p_supplier_invoice_no:billDraft.supplier_invoice_no.trim(),p_bill_date:billDraft.bill_date,p_due_date:billDraft.due_date||null,p_currency:billDraft.currency.toUpperCase(),p_lines:normalized,p_price_tolerance:0.01});
  if(matchError)setError(matchError.message);
  else{const total=Number(data?.total??0);setNotice(`Supplier invoice ${billNo} matched against ${data?.matched_lines??normalized.length} posted receipt line(s). Matched total: ${money(total,billDraft.currency)}. The open bill is now available for controlled payment posting.`);setBillDraft({...billDraft,bill_no:"",supplier_invoice_no:"",due_date:"",total:"0"});setBillMatchLines([]);await load();}
  setBusy(false);
 }
 function addPOLine(){
  const qty=Number(po.quantity),price=Number(po.unit_price),tax=Number(po.tax_rate);
  if(!po.item_id||!Number.isFinite(qty)||qty<=0||!Number.isFinite(price)||price<0||!Number.isFinite(tax)||tax<0||tax>100){setError("Select an item and enter a valid quantity, unit price and tax rate before adding the line.");return;}
  setPoLines(current=>[...current,{item_id:po.item_id,quantity:po.quantity,unit_price:po.unit_price,tax_rate:po.tax_rate}]);
  setPo({...po,item_id:"",quantity:"1",unit_price:"0",tax_rate:"0"});setError("");setNotice("Purchase order line added. Add more items or save the purchase order.");
 }
 async function createPO(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const pending=[...poLines,...(po.item_id?[{item_id:po.item_id,quantity:po.quantity,unit_price:po.unit_price,tax_rate:po.tax_rate}]:[])];
  if(!pending.length){setError("Add at least one purchase order item line.");return;}
  const normalized=pending.map(line=>({item_id:line.item_id,quantity:Number(line.quantity),unit_price:Number(line.unit_price),tax_rate:Number(line.tax_rate)}));
  if(normalized.some(line=>!line.item_id||!Number.isFinite(line.quantity)||line.quantity<=0||!Number.isFinite(line.unit_price)||line.unit_price<0||!Number.isFinite(line.tax_rate)||line.tax_rate<0||line.tax_rate>100)){setError("One or more purchase order lines contain invalid values.");return;}
  const supplier=suppliers.find(s=>s.id===po.supplier_id);if(!supplier||supplier.company_id!==po.company_id){setError("Supplier must belong to the selected company.");return;}
  setBusy(true);setError("");setNotice("");
  const subtotal=normalized.reduce((sum,line)=>sum+line.quantity*line.unit_price,0);
  const taxTotal=normalized.reduce((sum,line)=>sum+line.quantity*line.unit_price*line.tax_rate/100,0);
  const total=subtotal+taxTotal;
  const no=`PO-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;
  const {data:header,error:headerError}=await supabase.from("purchase_orders").insert({tenant_id:tenantId,company_id:po.company_id,supplier_id:po.supplier_id,po_no:no,expected_date:po.expected_date||null,currency:po.currency.toUpperCase(),status:"draft",subtotal,tax_total:taxTotal,total}).select("id").single();
  if(headerError){setError(headerError.message);setBusy(false);return;}
  const rows=normalized.map((line,index)=>({tenant_id:tenantId,purchase_order_id:header.id,line_no:index+1,item_id:line.item_id,quantity:line.quantity,unit_price:line.unit_price,tax_rate:line.tax_rate,line_total:line.quantity*line.unit_price*(1+line.tax_rate/100)}));
  const {error:lineError}=await supabase.from("purchase_order_lines").insert(rows);
  if(lineError){await supabase.from("purchase_orders").delete().eq("id",header.id).eq("tenant_id",tenantId);setError("Purchase order could not be completed: "+lineError.message);}
  else{setPo({company_id:"",supplier_id:"",expected_date:"",currency:"USD",item_id:"",quantity:"1",unit_price:"0",tax_rate:"0"});setPoLines([]);setNotice(`Draft purchase order ${no} created with ${rows.length} item line(s).`);await load();}
  setBusy(false);
 }
 async function setPOStatus(order:PO,status:string){
  if(!supabase||!window.confirm(`Change purchase order ${order.po_no} to ${status}?`))return;
  setBusy(true);setError("");setNotice("");
  const {error:updateError}=await supabase.from("purchase_orders").update({status}).eq("id",order.id).eq("tenant_id",tenantId);
  if(updateError)setError(updateError.message);else{setNotice("Purchase order status updated.");await load();}setBusy(false);
 }
 async function createReceipt(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!tenantId)return;
  const order=orders.find(o=>o.id===receipt.purchase_order_id);const line=order?lines.find(l=>l.id===receipt.purchase_order_line_id&&l.purchase_order_id===order.id):undefined;
  const qty=Number(receipt.quantity),cost=Number(receipt.unit_cost);
  if(!order||!line||!Number.isFinite(qty)||qty<=0||!Number.isFinite(cost)||cost<0){setError("Select a valid approved order and enter a positive received quantity.");return;}
  setBusy(true);setError("");setNotice("");
  const no=`GRN-${new Date().toISOString().slice(0,10).replaceAll("-","")}-${Math.random().toString(36).slice(2,5).toUpperCase()}`;
  const {data:header,error:headerError}=await supabase.from("goods_receipts").insert({tenant_id:tenantId,company_id:order.company_id, purchase_order_id:order.id,warehouse_id:receipt.warehouse_id,receipt_no:no,received_date:receipt.received_date,status:"draft"}).select("id").single();
  if(headerError){setError(headerError.message);setBusy(false);return;}
  const serialNumbers=receipt.serial_numbers.split(",").map(x=>x.trim()).filter(Boolean);
  const {error:lineError}=await supabase.from("goods_receipt_lines").insert({tenant_id:tenantId,goods_receipt_id:header.id,purchase_order_line_id:line.id,quantity:qty,unit_cost:cost,lot_id:receipt.lot_id||null,bin_id:receipt.bin_id||null,serial_numbers:serialNumbers});
  if(lineError){await supabase.from("goods_receipts").delete().eq("id",header.id).eq("tenant_id",tenantId);setError("Receipt line could not be saved: "+lineError.message);setBusy(false);return;}
  const {error:postError}=await supabase.from("goods_receipts").update({status:"posted"}).eq("id",header.id).eq("tenant_id",tenantId);
  if(postError)setError("Receipt saved as draft but could not be posted: "+postError.message);
  else{setNotice("Goods receipt posted. Stock ledger and warehouse balance updated in one database transaction.");setReceipt({purchase_order_id:"",purchase_order_line_id:"",warehouse_id:"",received_date:new Date().toISOString().slice(0,10),quantity:"1",unit_cost:"0",lot_id:"",bin_id:"",serial_numbers:""});}
  await load();setBusy(false);
 }
 return <section className="platform-workspace">
  <div className="platform-hero"><div><div className="project-kicker"><Truck size={14}/> SUPPLY CHAIN · PURCHASING & STOCK</div><h2>Procurement & Inventory Transactions</h2><p>Raise requisitions, create purchase orders and post goods receipts into the controlled stock ledger.</p></div><button className="button button-light" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Refresh</button></div>
  {error&&<div className="platform-alert error">{error}</div>}{notice&&<div className="platform-alert success">{notice}</div>}
  <div className="platform-tabs">{(["Requisitions","Purchase orders","Goods receipts","Stock ledger","Supplier bills & ledger","Supplier returns","Supplier credit notes"] as const).map(t=><button key={t} className={tab===t?"platform-tab active":"platform-tab"} onClick={()=>setTab(t)}>{t==="Requisitions"?<ClipboardList size={15}/>:t==="Purchase orders"?<Truck size={15}/>:<PackageCheck size={15}/>} {t}</button>)}</div>
  <div className="supply-summary"><div><span>Requisitions</span><strong>{requisitions.length}</strong></div><div><span>Purchase orders</span><strong>{orders.length}</strong></div><div><span>Posted receipts</span><strong>{receipts.filter(r=>r.status==="posted").length}</strong></div><div><span>Stock positions</span><strong>{stock.length}</strong></div></div>
  {tab==="Requisitions"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Purchase requisitions</h3><p>Capture internal demand before purchasing.</p></div></div>
   <form className="platform-form" onSubmit={createRequisition}><strong>Raise requisition</strong><div className="platform-form-grid"><label>Company<select required value={req.company_id} onChange={e=>setReq({...req,company_id:e.target.value})}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Required by<input type="date" value={req.required_date} onChange={e=>setReq({...req,required_date:e.target.value})}/></label><label>Purpose<input required value={req.purpose} onChange={e=>setReq({...req,purpose:e.target.value})}/></label></div><button className="button button-gold" disabled={busy}><Plus size={14}/> Submit requisition</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Requisition</th><th>Company</th><th>Requested</th><th>Required</th><th>Purpose</th><th>Status</th></tr></thead><tbody>{requisitions.map(r=><tr key={r.id}><td>{r.requisition_no}</td><td>{companyName(r.company_id)}</td><td>{r.request_date}</td><td>{r.required_date||"—"}</td><td>{r.purpose||"—"}</td><td>{r.status}</td></tr>)}{!requisitions.length&&<tr><td colSpan={6}>No requisitions yet.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Purchase orders"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Purchase orders</h3><p>Multi-line draft purchase orders with per-item quantities, prices and tax calculations.</p></div></div>
   <form className="platform-form" onSubmit={createPO}><strong>Create purchase order</strong><div className="platform-form-grid">
    <label>Company<select required value={po.company_id} onChange={e=>{setPo({...po,company_id:e.target.value,supplier_id:""});setPoLines([]);}}><option value="">Select company</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Supplier<select required value={po.supplier_id} onChange={e=>setPo({...po,supplier_id:e.target.value})}><option value="">Select supplier</option>{eligibleSuppliers.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label>Item<select value={po.item_id} onChange={e=>{const i=items.find(x=>x.id===e.target.value);setPo({...po,item_id:e.target.value,unit_price:String(i?.standard_cost??0)});}}><option value="">Select item to add</option>{items.map(i=><option key={i.id} value={i.id}>{i.sku} · {i.name}</option>)}</select></label>
    <label>Quantity<input type="number" min="0.0001" step="0.0001" required value={po.quantity} onChange={e=>setPo({...po,quantity:e.target.value})}/></label>
    <label>Unit price<input type="number" min="0" step="0.0001" required value={po.unit_price} onChange={e=>setPo({...po,unit_price:e.target.value})}/></label>
    <label>Tax rate (%)<input type="number" min="0" max="100" step="0.01" value={po.tax_rate} onChange={e=>setPo({...po,tax_rate:e.target.value})}/></label>
    <label>Currency<input minLength={3} maxLength={3} value={po.currency} onChange={e=>setPo({...po,currency:e.target.value.toUpperCase()})}/></label>
    <label>Expected delivery<input type="date" value={po.expected_date} onChange={e=>setPo({...po,expected_date:e.target.value})}/></label>
   </div><button type="button" className="button button-light" disabled={busy||!po.item_id} onClick={addPOLine}><Plus size={14}/> Add item line</button>
   {poLines.length>0&&<div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Line</th><th>Item</th><th>Quantity</th><th>Unit price</th><th>Tax %</th><th>Line total</th><th>Action</th></tr></thead><tbody>{poLines.map((line,index)=><tr key={index}><td>{index+1}</td><td>{itemName(line.item_id)}</td><td>{Number(line.quantity).toLocaleString()}</td><td>{money(Number(line.unit_price),po.currency)}</td><td>{line.tax_rate}%</td><td>{money(Number(line.quantity)*Number(line.unit_price)*(1+Number(line.tax_rate)/100),po.currency)}</td><td><button type="button" className="text-button" disabled={busy} onClick={()=>setPoLines(current=>current.filter((_,i)=>i!==index))}>Remove</button></td></tr>)}</tbody></table></div>}
   <button className="button button-gold" disabled={busy||(!poLines.length&&!po.item_id)}><Plus size={14}/> Save draft purchase order ({poLines.length+(po.item_id?1:0)} lines)</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>PO</th><th>Supplier</th><th>Company</th><th>Order date</th><th>Total</th><th>Status</th><th>Action</th></tr></thead><tbody>{orders.map(o=><tr key={o.id}><td><strong>{o.po_no}</strong><small>{orderLines(o.id).map(l=>itemName(l.item_id)).join(", ")}</small></td><td>{supplierName(o.supplier_id)}</td><td>{companyName(o.company_id)}</td><td>{o.order_date}</td><td>{money(Number(o.total),o.currency)}</td><td>{o.status}</td><td>{o.status==="draft"?<button className="text-button" disabled={busy} onClick={()=>void setPOStatus(o,"approved")}>Approve</button>:o.status==="approved"||o.status==="partially_received"?<span>Receiving enabled</span>:"—"}</td></tr>)}{!orders.length&&<tr><td colSpan={7}>No purchase orders yet.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Goods receipts"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Goods receiving</h3><p>Post approved purchase order receipts into warehouse stock. Over-receipt is blocked.</p></div></div>
   <form className="platform-form" onSubmit={createReceipt}><strong>Receive purchase order</strong><div className="platform-form-grid">
    <label>Approved purchase order<select required value={receipt.purchase_order_id} onChange={e=>{setReceipt({...receipt,purchase_order_id:e.target.value,purchase_order_line_id:"",warehouse_id:"",unit_cost:"0",lot_id:"",bin_id:"",serial_numbers:""});}}><option value="">Select purchase order</option>{orders.filter(o=>["approved","partially_received","open"].includes(o.status)).map(o=><option key={o.id} value={o.id}>{o.po_no} · {supplierName(o.supplier_id)}</option>)}</select></label>
    <label>Purchase order item line<select required value={receipt.purchase_order_line_id} onChange={e=>{const line=lines.find(x=>x.id===e.target.value);setReceipt({...receipt,purchase_order_line_id:e.target.value,unit_cost:String(line?.unit_price??0),lot_id:"",bin_id:"",serial_numbers:""});}}><option value="">Select PO item line</option>{(receiptOrder?orderLines(receiptOrder.id):[]).map(line=><option key={line.id} value={line.id}>{line.line_no}. {itemName(line.item_id)} · ordered {line.quantity} · received {receipts.filter(r=>r.purchase_order_id===receiptOrder?.id&&r.status==="posted").length? "partial / posted":"not yet received"}</option>)}</select></label>
    <label>Warehouse<select required value={receipt.warehouse_id} onChange={e=>setReceipt({...receipt,warehouse_id:e.target.value})}><option value="">Select warehouse</option>{eligibleWarehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
    <label>Received date<input required type="date" value={receipt.received_date} onChange={e=>setReceipt({...receipt,received_date:e.target.value})}/></label>
    <label>Received quantity<input required type="number" min="0.0001" step="0.0001" value={receipt.quantity} onChange={e=>setReceipt({...receipt,quantity:e.target.value})}/></label>
    <label>Unit cost<input required type="number" min="0" step="0.0001" value={receipt.unit_cost} onChange={e=>setReceipt({...receipt,unit_cost:e.target.value})}/></label>
    {receiptItem?.tracking_method==="lot"||receiptItem?.tracking_method==="lot_serial"?<label>Batch / lot<select required value={receipt.lot_id} onChange={e=>setReceipt({...receipt,lot_id:e.target.value})}><option value="">Select active lot</option>{eligibleReceiptLots.map(l=><option key={l.id} value={l.id}>{l.lot_number}{l.expiry_date?" · Expires "+l.expiry_date:""}</option>)}</select></label>:null}
    <label>Warehouse bin<select value={receipt.bin_id} onChange={e=>setReceipt({...receipt,bin_id:e.target.value})}><option value="">Warehouse default</option>{eligibleReceiptBins.map(b=><option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}</select></label>
    {receiptItem?.tracking_method==="serial"||receiptItem?.tracking_method==="lot_serial"?<label>Serial numbers (comma-separated)<input required value={receipt.serial_numbers} onChange={e=>setReceipt({...receipt,serial_numbers:e.target.value})} placeholder="SN-001, SN-002"/></label>:null}
   </div><button className="button button-gold" disabled={busy||!orders.length||!warehouses.length}><PackageCheck size={14}/> Post goods receipt</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Receipt</th><th>PO</th><th>Warehouse</th><th>Date</th><th>Status</th></tr></thead><tbody>{receipts.map(r=><tr key={r.id}><td>{r.receipt_no}</td><td>{orders.find(o=>o.id===r.purchase_order_id)?.po_no||"PO"}</td><td>{warehouseName(r.warehouse_id)}</td><td>{r.received_date}</td><td>{r.status}</td></tr>)}{!receipts.length&&<tr><td colSpan={5}>No goods receipts yet.</td></tr>}</tbody></table></div>
  </section>}
  {tab==="Supplier credit notes"&&<SupplierCreditNotes/>}
  {tab==="Supplier returns"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Supplier returns</h3><p>Record goods physically returned to a supplier. Stock is reduced through the immutable inventory movement ledger.</p></div></div>
   <form className="platform-form" onSubmit={createSupplierReturn}><strong>Post return to supplier</strong><div className="platform-form-grid">
    <label>Company<select required value={returnDraft.company_id} onChange={e=>setReturnDraft({...returnDraft,company_id:e.target.value,supplier_id:"",warehouse_id:"",item_id:"",lot_id:"",bin_id:"",serial_ids:[]})}><option value="">Select company</option>{companies.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label>Supplier<select required value={returnDraft.supplier_id} onChange={e=>setReturnDraft({...returnDraft,supplier_id:e.target.value})}><option value="">Select supplier</option>{suppliers.filter(s=>s.company_id===returnDraft.company_id).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label>Warehouse<select required value={returnDraft.warehouse_id} onChange={e=>setReturnDraft({...returnDraft,warehouse_id:e.target.value,item_id:"",lot_id:"",bin_id:"",serial_ids:[]})}><option value="">Select warehouse</option>{warehouses.filter(w=>w.company_id===returnDraft.company_id).map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
    <label>Item<select required value={returnDraft.item_id} onChange={e=>{const i=items.find(x=>x.id===e.target.value);const b=stock.find(x=>x.item_id===e.target.value&&x.warehouse_id===returnDraft.warehouse_id);setReturnDraft({...returnDraft,item_id:e.target.value,unit_cost:String(b?.average_cost??i?.standard_cost??0),lot_id:"",bin_id:"",serial_ids:[]});}}><option value="">Select item</option>{items.map(i=><option key={i.id} value={i.id}>{i.sku} · {i.name}</option>)}</select></label>
    <label>Quantity<input required type="number" min="0.0001" step="0.0001" max={stock.find(s=>s.item_id===returnDraft.item_id&&s.warehouse_id===returnDraft.warehouse_id)?.quantity_on_hand??undefined} value={returnDraft.quantity} onChange={e=>setReturnDraft({...returnDraft,quantity:e.target.value})}/></label>
    <label>Unit cost<input required type="number" min="0" step="0.0001" value={returnDraft.unit_cost} onChange={e=>setReturnDraft({...returnDraft,unit_cost:e.target.value})}/></label>
    <label>Return date<input required type="date" value={returnDraft.return_date} onChange={e=>setReturnDraft({...returnDraft,return_date:e.target.value})}/></label>
    <label>Reason<input required value={returnDraft.reason} onChange={e=>setReturnDraft({...returnDraft,reason:e.target.value})} placeholder="Damaged / incorrect / excess goods"/></label>
    {returnItem?.tracking_method==="lot"||returnItem?.tracking_method==="lot_serial"?<label>Batch / lot<select required value={returnDraft.lot_id} onChange={e=>setReturnDraft({...returnDraft,lot_id:e.target.value,serial_ids:[]})}><option value="">Select lot</option>{returnLots.map(l=><option key={l.id} value={l.id}>{l.lot_number}</option>)}</select></label>:null}
    <label>Warehouse bin<select value={returnDraft.bin_id} onChange={e=>setReturnDraft({...returnDraft,bin_id:e.target.value,serial_ids:[]})}><option value="">Warehouse default</option>{returnBins.map(b=><option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}</select></label>
    {returnItem?.tracking_method==="serial"||returnItem?.tracking_method==="lot_serial"?<label>Serial numbers<select multiple required value={returnDraft.serial_ids} onChange={e=>setReturnDraft({...returnDraft,serial_ids:Array.from(e.target.selectedOptions).map(o=>o.value)})}>{returnSerials.map(x=><option key={x.id} value={x.id}>{x.serial_number}</option>)}</select><small>Select exactly the supplier return quantity.</small></label>:null}
   </div><p className="platform-footnote">Available quantity: {Number(stock.find(s=>s.item_id===returnDraft.item_id&&s.warehouse_id===returnDraft.warehouse_id)?.quantity_on_hand??0).toLocaleString()}</p><button className="button button-gold" disabled={busy}><PackageCheck size={14}/> Post supplier return</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Date</th><th>Return reference / supplier / reason</th><th>Item</th><th>Warehouse</th><th>Quantity</th><th>Unit cost</th></tr></thead><tbody>{returns.map(r=><tr key={r.id}><td>{new Date(r.movement_date).toLocaleDateString()}</td><td>{r.notes||"Supplier return"}</td><td>{itemName(r.item_id)}</td><td>{warehouseName(r.warehouse_id)}</td><td>{r.quantity}</td><td>{Number(r.unit_cost??0).toFixed(4)}</td></tr>)}{!returns.length&&<tr><td colSpan={6}>No supplier returns recorded.</td></tr>}</tbody></table></div>
   <p className="platform-footnote">This workflow posts an atomic stock issue with lot, bin and serial traceability. It does not create a supplier credit note or change the supplier bill balance; financial credit notes must be entered and reconciled separately.</p>
  </section>}
  {tab==="Supplier bills & ledger"&&<section className="panel platform-panel">
   <div className="panel-heading"><div><h3>Supplier bills & vendor ledger</h3><p>Register supplier invoices, track outstanding balances and review posted payments from the Finance settlement register.</p></div></div>
   <form className="platform-form" onSubmit={createSupplierBill}><strong>Record supplier bill</strong><div className="platform-form-grid">
    <label>Company<select required value={billDraft.company_id} onChange={e=>{setBillDraft({...billDraft,company_id:e.target.value,supplier_id:""});setBillMatchLines([]);setBillLineDraft({receipt_line_id:"",quantity:"1",unit_price:"0",tax_rate:"0"});}}><option value="">Select company</option>{companies.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label>Supplier<select required value={billDraft.supplier_id} onChange={e=>{setBillDraft({...billDraft,supplier_id:e.target.value});setBillMatchLines([]);setBillLineDraft({receipt_line_id:"",quantity:"1",unit_price:"0",tax_rate:"0"});}}><option value="">Select supplier</option>{suppliers.filter(s=>s.company_id===billDraft.company_id).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label>Internal bill number<input value={billDraft.bill_no} onChange={e=>setBillDraft({...billDraft,bill_no:e.target.value})} placeholder="Auto-generated if blank"/></label>
    <label>Supplier invoice number<input value={billDraft.supplier_invoice_no} onChange={e=>setBillDraft({...billDraft,supplier_invoice_no:e.target.value})}/></label>
    <label>Bill date<input required type="date" value={billDraft.bill_date} onChange={e=>setBillDraft({...billDraft,bill_date:e.target.value})}/></label>
    <label>Due date<input type="date" value={billDraft.due_date} onChange={e=>setBillDraft({...billDraft,due_date:e.target.value})}/></label>
    <label>Currency<input required minLength={3} maxLength={3} value={billDraft.currency} onChange={e=>setBillDraft({...billDraft,currency:e.target.value.toUpperCase()})}/></label>
   </div>
   <div className="platform-form-grid">
    <label>Posted goods receipt / PO line<select value={billLineDraft.receipt_line_id} onChange={e=>{const id=e.target.value;const rl=receiptLines.find(x=>x.id===id);const pol=rl?lines.find(x=>x.id===rl.purchase_order_line_id):undefined;setBillLineDraft({...billLineDraft,receipt_line_id:id,unit_price:String(pol?.unit_price??0),tax_rate:String(pol?.tax_rate??0)});}}><option value="">Select posted receipt line</option>{eligibleBillReceiptLines.map(rl=>{const gr=receipts.find(r=>r.id===rl.goods_receipt_id);const pol=lines.find(l=>l.id===rl.purchase_order_line_id);const order=pol?orders.find(o=>o.id===pol.purchase_order_id):undefined;return <option key={rl.id} value={rl.id}>{gr?.receipt_no} · {order?.po_no} · {itemName(pol?.item_id??"")} · received {rl.quantity}</option>;})}</select></label>
    <label>Invoice quantity<input required type="number" min="0.0001" step="0.0001" value={billLineDraft.quantity} onChange={e=>setBillLineDraft({...billLineDraft,quantity:e.target.value})}/></label>
    <label>Invoice unit price<input required type="number" min="0" step="0.0001" value={billLineDraft.unit_price} onChange={e=>setBillLineDraft({...billLineDraft,unit_price:e.target.value})}/></label>
    <label>Tax rate %<input required type="number" min="0" max="100" step="0.01" value={billLineDraft.tax_rate} onChange={e=>setBillLineDraft({...billLineDraft,tax_rate:e.target.value})}/></label>
   </div>
   <button type="button" className="button button-light" disabled={busy||!billLineDraft.receipt_line_id} onClick={addBillMatchLine}><Plus size={14}/> Add invoice line</button>
   {billMatchLines.length>0&&<div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Receipt / PO</th><th>Item</th><th>Qty</th><th>Unit price</th><th>Tax</th><th>Line total</th><th>Action</th></tr></thead><tbody>{billMatchLines.map((line,index)=>{const rl=receiptLines.find(x=>x.id===line.goods_receipt_line_id);const gr=rl?receipts.find(x=>x.id===rl.goods_receipt_id):undefined;const pol=rl?lines.find(x=>x.id===rl.purchase_order_line_id):undefined;const order=pol?orders.find(x=>x.id===pol.purchase_order_id):undefined;const total=Number(line.billed_quantity)*Number(line.unit_price)*(1+Number(line.tax_rate)/100);return <tr key={line.goods_receipt_line_id}><td>{gr?.receipt_no} · {order?.po_no}</td><td>{itemName(pol?.item_id??"")}</td><td>{line.billed_quantity}</td><td>{money(Number(line.unit_price),billDraft.currency)}</td><td>{line.tax_rate}%</td><td>{money(total,billDraft.currency)}</td><td><button type="button" className="text-button" disabled={busy} onClick={()=>setBillMatchLines(current=>current.filter((_,i)=>i!==index))}>Remove</button></td></tr>;})}</tbody></table></div>}
   <p className="platform-footnote">Three-way match verifies supplier, company, currency, approved PO, posted receipt quantity, unit price tolerance and tax rate before creating an open payable.</p>
   <button className="button button-gold" disabled={busy||!billMatchLines.length||!billDraft.supplier_invoice_no.trim()}><Plus size={14}/> Match and save supplier invoice</button></form>
   <div className="supply-summary"><div><span>Open bills</span><strong>{bills.filter(b=>Number(b.balance_due)>0).length}</strong></div><div><span>Outstanding (by currency)</span><strong>{[...new Set(bills.map(b=>b.currency))].map(code=>code+" "+bills.filter(b=>b.currency===code).reduce((s,b)=>s+Number(b.balance_due),0).toFixed(2)).join(" · ")||"0"}</strong></div><div><span>Posted supplier payments</span><strong>{settlements.length}</strong></div></div>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Bill</th><th>Supplier</th><th>Company</th><th>Bill / Due</th><th>Total</th><th>Outstanding</th><th>Status / match</th><th>Payments</th></tr></thead><tbody>{bills.map(b=>{const paid=settlements.filter(s=>s.supplier_bill_id===b.id);return <tr key={b.id}><td><strong>{b.bill_no}</strong><small>{b.supplier_invoice_no||"—"}</small></td><td>{supplierName(b.supplier_id)}</td><td>{companyName(b.company_id)}</td><td>{b.bill_date}<small>Due {b.due_date||"—"}</small></td><td>{money(Number(b.total),b.currency)}</td><td>{money(Number(b.balance_due),b.currency)}</td><td>{b.status}<small>{b.match_status||"unmatched"}</small></td><td>{paid.length} · {money(paid.reduce((s,p)=>s+Number(p.amount),0),b.currency)}</td></tr>})}{!bills.length&&<tr><td colSpan={8}>No supplier bills recorded.</td></tr>}</tbody></table></div>
   <p className="platform-footnote">Supplier bill balances are updated by Finance settlement posting. Supplier invoices are matched to posted receipt quantities and approved purchase order prices before they become open payables.</p>
  </section>}
  {tab==="Stock ledger"&&<section className="panel platform-panel"><div className="panel-heading"><div><h3>Live stock balances</h3><p>Available, quarantined and scrapped quantities updated by posted stock movements.</p></div></div>
   <form className="platform-form" onSubmit={releaseQuarantinedStock}><strong>Release inspected quarantined stock</strong><div className="platform-form-grid"><label>Warehouse<select required value={quarantineDraft.warehouse_id} onChange={e=>setQuarantineDraft({...quarantineDraft,warehouse_id:e.target.value,item_id:""})}><option value="">Select warehouse</option>{warehouses.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label><label>Item<select required value={quarantineDraft.item_id} onChange={e=>setQuarantineDraft({...quarantineDraft,item_id:e.target.value})}><option value="">Select quarantined item</option>{stock.filter(s=>s.warehouse_id===quarantineDraft.warehouse_id&&s.quantity_quarantined>0).map(s=><option key={s.item_id} value={s.item_id}>{itemName(s.item_id)} · Quarantined {s.quantity_quarantined}</option>)}</select></label><label>Release quantity<input type="number" min="0.0001" step="0.0001" max={stock.find(s=>s.item_id===quarantineDraft.item_id&&s.warehouse_id===quarantineDraft.warehouse_id)?.quantity_quarantined??undefined} required value={quarantineDraft.quantity} onChange={e=>setQuarantineDraft({...quarantineDraft,quantity:e.target.value})}/></label></div><button className="button button-gold" disabled={busy||!quarantineDraft.item_id}>Release to available stock</button></form>
   <div className="data-table-wrap"><table className="project-data-table"><thead><tr><th>Item</th><th>Warehouse</th><th>Available</th><th>Quarantined</th><th>Cumulative scrapped</th><th>Average cost</th></tr></thead><tbody>{stock.map(s=><tr key={s.item_id+s.warehouse_id}><td>{itemName(s.item_id)}</td><td>{warehouseName(s.warehouse_id)}</td><td>{Number(s.quantity_on_hand).toLocaleString()}</td><td>{Number(s.quantity_quarantined).toLocaleString()}</td><td>{Number(s.quantity_scrapped).toLocaleString()}</td><td>{Number(s.average_cost).toFixed(4)}</td></tr>)}{!stock.length&&<tr><td colSpan={6}>No stock balances yet. Post a goods receipt to begin.</td></tr>}</tbody></table></div>
  </section>}
  <p className="platform-footnote">Goods receipt posting, stock movement creation and stock balance update run together inside PostgreSQL. Supplier bill balances are linked to Finance settlements. Stock ledger rows are immutable; corrections must use a reversing or correcting movement. Purchase orders now support multiple item lines; supplier invoice three-way matching remains in the next procurement delivery.</p>
 </section>;
}
