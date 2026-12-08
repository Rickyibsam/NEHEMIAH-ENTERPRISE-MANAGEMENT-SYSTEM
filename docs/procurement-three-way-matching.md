# Supplier invoice three-way matching

The Procurement workspace supports multi-line purchase orders and line-level goods receipts. Supplier invoices are created only through the authenticated three-way matching RPC.

## Matching sequence

1. Create a purchase order with one or more item lines.
2. Approve the purchase order.
3. In Goods Receipts, select the purchase order and the specific item line being received. Each goods receipt is posted into the stock ledger.
4. In Supplier Bills & Ledger, select the company and supplier, enter the supplier invoice number, then add one or more posted receipt lines.
5. Submit the invoice for matching. The database validates supplier, company, currency, purchase-order status, receipt-to-order linkage, remaining received quantity, PO unit price (default tolerance 0.01 currency units), tax rate, and duplicate supplier invoice number.
6. A successful match creates an open supplier payable with its matched invoice lines and calculated total. Finance settlement posting remains the controlled payment step.

## Database controls

- `supplier_bill_lines` stores the goods-receipt and purchase-order line references, billed quantity, unit price, tax rate, subtotal, tax and total.
- `supplier_bills.match_status` tracks `unmatched`, `matched` or `exception`.
- `create_supplier_bill_three_way_match` is an authenticated, permission-checked, transaction-safe RPC.
- Supplier invoice lines are read through tenant/company-scoped RLS. Direct line writes are not exposed by an insert/update RLS policy; writes occur through the checked RPC.
- The RPC locks the relevant receipt and purchase-order lines while checking remaining unbilled received quantities.

## Operational note

The matching workflow does not fabricate suppliers, purchase orders, receipts or invoices. It requires real approved purchasing and posted receiving records in the selected company. Price/tax exceptions must be resolved against the approved PO before the invoice can be recorded.
