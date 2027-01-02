package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingLedgerPort.AllocationView;
import org.medicuria.operations.billing.BillingLedgerPort.ClaimSettlementView;
import org.medicuria.operations.billing.BillingLedgerPort.EncounterChargesView;
import org.medicuria.operations.billing.BillingLedgerPort.InvoiceView;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M19 HTTP surface. Every route is authenticated by the operations SecurityFilterChain, admitted through
 * {@link BillingAdmission} (current workforce grant) and authorised by an m19:* permission inside the service.
 * Every POST needs an {@code Idempotency-Key} header (UUID).
 */
@RestController
@RequestMapping("/api/v1/operations/M19/billing")
public final class BillingApi {
 private final BillingAdmission admission;
 private final BillingConfigService config;
 private final BillingService billing;
 private final CashierService cashier;
 private final BillingPrintService print;
 private final PaymentClearance clearance;
 private final ServicePayments servicePayments;
 public BillingApi(BillingAdmission admission,BillingConfigService config,BillingService billing,CashierService cashier,BillingPrintService print,PaymentClearance clearance,ServicePayments servicePayments){
  this.admission=admission;this.config=config;this.billing=billing;this.cashier=cashier;this.print=print;this.clearance=clearance;this.servicePayments=servicePayments;
 }
 private OperationWorkflow.Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private Cmd cmd(Jwt jwt,String key){
  OperationWorkflow.Actor a=actor(jwt);
  try{return new Cmd(a,key==null?null:UUID.fromString(key));}catch(IllegalArgumentException e){throw BillingException.bad("idempotency_key_required");}
 }
 private static UUID id(String s){try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw BillingException.bad("invalid_id");}}

 // ---- configuration (maker-checker)
 /** Read-only price of each laboratory test (drawing 6-laboratory.html, Test Catalog "Price"): ACTIVE LAB_TEST mapping joined to its ACTIVE,
  * currently effective tariff price. Open to m19:lab_price_read (a narrow grant for laboratory jobs) so the laboratory sees prices without the whole billing read (m19:read). */
 @GetMapping("/director-fees") public List<Map<String,Object>> directorFees(@AuthenticationPrincipal Jwt jwt){return config.directorFees(actor(jwt));}
 @GetMapping("/tariff-prices") public List<Map<String,Object>> tariffPrices(@AuthenticationPrincipal Jwt jwt){return config.tariffPrices(actor(jwt));}
 @GetMapping("/lab-test-prices") public List<Map<String,Object>> labTestPrices(@AuthenticationPrincipal Jwt jwt){return config.labTestPrices(actor(jwt));}
 /** Selling price of each medicine, for the pharmacy's medicine list. Open to m19:medicine_price_read (a narrow grant for pharmacy jobs) or m19:read. */
 @GetMapping("/medicine-prices") public List<Map<String,Object>> medicinePrices(@AuthenticationPrincipal Jwt jwt){return config.medicinePrices(actor(jwt));}
 /** Payment state of one ordered laboratory test (item: the order item id). */
 @GetMapping("/lab-payment") public Map<String,Object> labPayment(@RequestParam String item,@AuthenticationPrincipal Jwt jwt){return servicePayments.labTest(actor(jwt),id(item));}
 /** Laboratory money report for a window (ISO instants, at most 366 days). */
 @GetMapping("/lab-money") public List<Map<String,Object>> labMoney(@RequestParam String from,@RequestParam String to,@AuthenticationPrincipal Jwt jwt){
  try{return config.labMoney(actor(jwt),java.time.Instant.parse(from),java.time.Instant.parse(to));}catch(java.time.format.DateTimeParseException e){throw BillingException.bad("invalid_window");}
 }
 // The price list and the long configuration lists by page: search, filters, a cursor, and the number of lines.
 @org.springframework.beans.factory.annotation.Autowired private PriceListService prices;
 /** One page of the price list. {@code q}: words of the code, the English or the French name, accents ignored. {@code after}: nextCursor of the page before. */
 @GetMapping("/price-list") public Map<String,Object> priceList(@RequestParam(required=false) String q,@RequestParam(required=false) String group,@RequestParam(required=false) String status,
  @RequestParam(required=false) String chargeCode,@RequestParam(required=false) String sourceKind,@RequestParam(required=false) String currency,@RequestParam(defaultValue="false") boolean inForce,
  @RequestParam(required=false) String sort,@RequestParam(required=false) String dir,@RequestParam(defaultValue="50") int limit,@RequestParam(required=false) String after,@AuthenticationPrincipal Jwt jwt){
  return prices.page(actor(jwt),new PriceListService.Query(q,group,status,chargeCode,sourceKind,currency,inForce,sort,dir,limit,after));}
 /** The next code, the usual income account and an item of the same name, for a new item of a group. */
 /** The words of an item in use (name, French name, group, unit) change by a proposal that another person decides (V1890). */
 @GetMapping("/price-list/item-changes") public List<Map<String,Object>> itemChanges(@AuthenticationPrincipal Jwt jwt){return config.itemChanges(actor(jwt));}
 @PostMapping("/price-list/items/{key}/change") public Map<String,Object> proposeItemChange(@PathVariable String key,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return config.proposeItemChange(cmd(jwt,k),key,body);}
 @PostMapping("/price-list/item-changes/{id}/decision") public Map<String,Object> decideItemChange(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return config.decideItemChange(cmd(jwt,k),id(id),body);}
 @GetMapping("/price-list/new-item") public Map<String,Object> newItem(@RequestParam String group,@RequestParam(required=false) String name,@AuthenticationPrincipal Jwt jwt){return prices.newItem(actor(jwt),group,name);}
 @GetMapping("/config/{kind}/page") public Map<String,Object> configPage(@PathVariable String kind,@RequestParam(required=false) String q,@RequestParam(required=false) String status,
  @RequestParam(defaultValue="50") int limit,@RequestParam(required=false) String after,@AuthenticationPrincipal Jwt jwt){return prices.configPage(actor(jwt),kind,q,status,limit,after);}
 @GetMapping("/config/{kind}") public List<Map<String,Object>> listConfig(@PathVariable String kind,@AuthenticationPrincipal Jwt jwt){return config.list(actor(jwt),kind);}
 @PostMapping("/config/{kind}") public Map<String,Object> createConfig(@PathVariable String kind,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return config.create(cmd(jwt,k),kind,body);}
 @PostMapping("/config/{kind}/{key}/approve") public Map<String,Object> approveConfig(@PathVariable String kind,@PathVariable String key,@RequestBody(required=false) Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return config.approve(cmd(jwt,k),kind,key,body);}
 @PostMapping("/config/{kind}/{key}/retire") public Map<String,Object> retireConfig(@PathVariable String kind,@PathVariable String key,@RequestBody(required=false) Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return config.retire(cmd(jwt,k),kind,key,body);}

 // ---- accounts and charges
 @PostMapping("/accounts") public Map<String,Object> openAccount(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.openAccount(cmd(jwt,k),body);}
 @GetMapping("/accounts") public List<Map<String,Object>> accounts(@RequestParam(required=false) String status,@RequestParam(required=false) String q,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){return billing.accounts(actor(jwt),status,q,offset,limit);}
 @GetMapping("/accounts/{id}") public Map<String,Object> account(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return billing.openedAccount(actor(jwt),id(id));}
 @PostMapping("/accounts/{id}/close") public Map<String,Object> closeAccount(@PathVariable String id,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.closeAccount(cmd(jwt,k),id(id));}
 @PostMapping("/accounts/{id}/discount-requests") public Map<String,Object> wholeBillDiscount(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.requestWholeBillDiscount(cmd(jwt,k),id(id),body);}
 @PostMapping("/charges") public Map<String,Object> capture(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.capture(cmd(jwt,k),body);}
 @PostMapping("/charges/{id}/discount") public Map<String,Object> discount(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.requestDiscount(cmd(jwt,k),id(id),body);}
 @PostMapping("/charges/{id}/discount/decision") public Map<String,Object> discountDecision(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.decideDiscount(cmd(jwt,k),id(id),body);}
 @GetMapping("/worklists/discount-requests") public List<Map<String,Object>> discountRequests(@AuthenticationPrincipal Jwt jwt){return billing.pendingDiscounts(actor(jwt));}
 /** The billing permissions the caller holds, so the screen offers only the pages and actions that person can use. The service still checks every action. */
 @GetMapping("/me") public Map<String,Object> me(@AuthenticationPrincipal Jwt jwt){
  OperationWorkflow.Actor a=actor(jwt);
  return Map.of("permissions",a.permissions().stream().filter(p->p.startsWith("m19:")).sorted().toList());
 }
 @PostMapping("/charges/{id}/post") public Map<String,Object> post(@PathVariable String id,@RequestBody(required=false) Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.post(cmd(jwt,k),id(id),body==null?Map.of():body);}
 /** Reversing, and cancelling below, follow the hospital's second-person settings: the answer is a request (status REQUESTED) while one is needed. */
 @org.springframework.beans.factory.annotation.Autowired private CorrectionRequestService corrections;
 @PostMapping("/charges/{id}/reverse") public Object reverse(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){Cmd c=cmd(jwt,k);return corrections.ask("CHARGE_REVERSAL",c,id(id),body,()->billing.reverseCharge(c,id(id),body));}

 // ---- cashier work lists: complete and paged, with patient names for the patients listed
 @org.springframework.beans.factory.annotation.Autowired private ChargeCaptureService worklists;
 /** Everyone with a balance; {@code account} keeps one account, so a bill opened from another page is found wherever it stands in the list. */
 @GetMapping("/worklists/unpaid") public Map<String,Object> unpaid(@RequestParam(required=false) String account,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){return worklists.unpaid(actor(jwt),account==null||account.isBlank()?null:id(account),offset,limit);}
 /** Has the list of unpaid bills changed? A short mark that names nobody; the desk reads the list again only when it is another one. */
 @GetMapping("/worklists/unpaid/mark") public Map<String,Object> unpaidMark(@AuthenticationPrincipal Jwt jwt){return worklists.unpaidMark(actor(jwt));}
 @GetMapping("/worklists/uninvoiced") public Map<String,Object> uninvoiced(@RequestParam(required=false) String q,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){return worklists.uninvoiced(actor(jwt),q,offset,limit);}
 /** What each open folio owes, with deposits and the bed of an admitted patient (V499/V500). kind: ALL, UNCLEARED or INPATIENTS. */
 @GetMapping("/worklists/patient-debt") public Map<String,Object> patientDebt(@RequestParam(defaultValue="ALL") String kind,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){
  return folios.patientDebt(actor(jwt),kind,offset,limit);
 }
 // ---- inpatient folios (V499/V500): bed days, deposits and the interim bill of an admitted patient
 @org.springframework.beans.factory.annotation.Autowired private FolioService folios;
 @GetMapping("/folios/{id}") public Map<String,Object> folio(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return folios.openedFolio(actor(jwt),id(id));}
 @PostMapping("/folios/census-accrue") public Map<String,Object> censusAccrue(@RequestBody(required=false) Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  if(body!=null&&!body.isEmpty())throw BillingException.bad("unknown_field");
  return folios.censusAccrue(cmd(jwt,k));
 }
 @PostMapping("/folios/{id}/bed-accrual") public Map<String,Object> bedAccrual(@PathVariable String id,@RequestBody(required=false) Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return folios.bedAccrual(cmd(jwt,k),id(id),body);
 }
 @PostMapping("/folios/{id}/deposits") public Map<String,Object> collectDeposit(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return folios.collectDeposit(cmd(jwt,k),id(id),body);
 }
 @PostMapping("/folios/{id}/interim-bill") public Map<String,Object> interimBill(@PathVariable String id,@RequestBody(required=false) Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return folios.interimBill(cmd(jwt,k),id(id),body);
 }
 @GetMapping("/deposits") public Map<String,Object> deposits(@RequestParam(required=false) String q,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){return folios.deposits(actor(jwt),q,offset,limit);}
 /** A recorded specialty session, from the specialty service only (m19:session_capture). */
 @PostMapping("/specialty-sessions") public Map<String,Object> specialtySession(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return worklists.specialtySession(cmd(jwt,k),body);
 }
 /** A booked clinic session that does not take place, from the specialty service only (m19:session_capture). */
 @PostMapping("/specialty-sessions/cancellations") public Map<String,Object> cancelSpecialtySession(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return cancelledServices.specialtySession(cmd(jwt,k),body);
 }
 // ---- consultation fee before triage (V486): the cashier's arrivals list and the one-intent issue-and-pay
 @org.springframework.beans.factory.annotation.Autowired private ConsultationFeeService consultationFees;
 @GetMapping("/worklists/consultation-fees") public Map<String,Object> consultationFees(@RequestParam(defaultValue="PENDING") String view,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){
  if(!view.equals("PENDING")&&!view.equals("ALL"))throw BillingException.bad("invalid_view");
  return consultationFees.worklist(actor(jwt),view.equals("PENDING"),offset,limit);
 }
 @org.springframework.beans.factory.annotation.Autowired private ConsultationFeeSetup feeSetup;
 /** The consultation points and the price item set or proposed as the consultation fee of each (m19:read). */
 @GetMapping("/consultation-fees/setup") public Map<String,Object> consultationFeeSetup(@AuthenticationPrincipal Jwt jwt){return feeSetup.read(actor(jwt));}
 @PostMapping("/consultation-fees/{id}/collect") public Map<String,Object> collectConsultationFee(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return consultationFees.collect(cmd(jwt,k),id(id),body);
 }
 @GetMapping("/worklists/unpriced") public Map<String,Object> unpriced(@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){return worklists.unpriced(actor(jwt),offset,limit);}
 @org.springframework.beans.factory.annotation.Autowired private BillingGaps gaps;
 /** Before opening: active tests, examinations and medicines that have no price in force. */
 @GetMapping("/worklists/without-price") public Map<String,Object> withoutPrice(@AuthenticationPrincipal Jwt jwt){return gaps.withoutPrice(actor(jwt));}
 /** Prescriptions the doctor sent without a quantity: nothing can be charged until it is written. */
 @GetMapping("/worklists/quantity-missing") public Map<String,Object> quantityMissing(@AuthenticationPrincipal Jwt jwt){return gaps.withoutQuantity(actor(jwt));}

 // ---- invoices and disputes
 @PostMapping("/accounts/{id}/invoices") public Map<String,Object> draft(@PathVariable String id,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.draftInvoice(cmd(jwt,k),id(id));}
 /** The cashier makes posted charges or a draft payable just before taking the money (drawing 1); the payment itself is POST /payments. */
 @PostMapping("/accounts/{id}/payable-invoice") public Map<String,Object> payableInvoice(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.payableInvoice(cmd(jwt,k),id(id),body);}
 @GetMapping("/invoices") public List<Map<String,Object>> invoices(@RequestParam(required=false) String status,@RequestParam(required=false) String q,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){return billing.invoices(actor(jwt),status,q,offset,limit);}
 @GetMapping("/invoices/{id}") public Map<String,Object> invoice(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return billing.openedInvoice(actor(jwt),id(id));}
 @PostMapping("/invoices/{id}/issue") public Map<String,Object> issue(@PathVariable String id,@RequestBody(required=false) Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.issueInvoice(cmd(jwt,k),id(id),body==null?Map.of():body);}
 @PostMapping("/invoices/{id}/cancel") public Map<String,Object> cancel(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){Cmd c=cmd(jwt,k);corrections.directCancellation(c.actor());return billing.cancelInvoice(c,id(id),body);}
 @PostMapping("/invoices/{id}/disputes") public Map<String,Object> raiseDispute(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.raiseDispute(cmd(jwt,k),id(id),body);}
 @GetMapping("/disputes") public List<Map<String,Object>> disputes(@RequestParam(required=false) String invoiceId,@AuthenticationPrincipal Jwt jwt){return billing.disputes(actor(jwt),invoiceId==null?null:id(invoiceId));}
 @PostMapping("/disputes/{id}/resolve") public Map<String,Object> resolveDispute(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.resolveDispute(cmd(jwt,k),id(id),body);}
 /** All credit notes of the facility, newest first (at most 200): the programmes "Credit notes and recoveries" page reads this list. */
 @GetMapping("/credit-notes") public List<Map<String,Object>> allCreditNotes(@AuthenticationPrincipal Jwt jwt){return billing.creditNotes(actor(jwt),null);}
 @GetMapping("/invoices/{id}/credit-notes") public List<Map<String,Object>> creditNotes(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return billing.creditNotes(actor(jwt),id(id));}
 @PostMapping("/invoices/{id}/cancellation-requests") public Map<String,Object> requestCancellation(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.requestCancellation(cmd(jwt,k),id(id),body);}
 @GetMapping("/worklists/cancellation-requests") public List<Map<String,Object>> cancellationRequests(@RequestParam(required=false) String status,@AuthenticationPrincipal Jwt jwt){return billing.cancellationRequests(actor(jwt),status);}
 @PostMapping("/cancellation-requests/{id}/decision") public Map<String,Object> decideCancellation(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return billing.decideCancellation(cmd(jwt,k),id(id),body);}
 @GetMapping("/worklists/uncleared-settlements") public List<Map<String,Object>> unclearedSettlements(@AuthenticationPrincipal Jwt jwt){return billing.unclearedSettlements(actor(jwt));}

 // ---- cashier
 @PostMapping("/shifts") public Map<String,Object> openShift(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return cashier.openShift(cmd(jwt,k),body);}
 @GetMapping("/shifts") public List<Map<String,Object>> shifts(@RequestParam(required=false) String status,@RequestParam(required=false) String from,@RequestParam(required=false) String to,@AuthenticationPrincipal Jwt jwt){return cashier.shifts(actor(jwt),status,from,to);}
 @PostMapping("/shifts/{id}/submit") public Map<String,Object> submitShift(@PathVariable String id,@RequestBody(required=false) Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return cashier.submitShift(cmd(jwt,k),id(id),body==null?Map.of():body);}
 @PostMapping("/shifts/{id}/close") public Map<String,Object> closeShift(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return cashier.closeShift(cmd(jwt,k),id(id),body);}
 @PostMapping("/payments") public Map<String,Object> pay(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return cashier.pay(cmd(jwt,k),body);}
 /** One payment of a patient over several bills: one amount, one way of paying, one receipt (V1860). */
 @PostMapping("/payments/bills") public Map<String,Object> payBills(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return cashier.payBills(cmd(jwt,k),body);}
 @PostMapping("/payments/batch") public Map<String,Object> payBatch(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return cashier.payBatch(cmd(jwt,k),body);}
 @GetMapping("/payments") public List<Map<String,Object>> payments(@RequestParam(required=false) String invoiceId,@RequestParam(required=false) String status,@RequestParam(defaultValue="false") boolean unchecked,
   @RequestParam(required=false) String q,@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="200") int limit,@AuthenticationPrincipal Jwt jwt){return cashier.payments(actor(jwt),invoiceId==null?null:id(invoiceId),status,unchecked,q,offset,limit);}
 /** A transfer the checker found never reached the hospital: its amount is owed again. */
 @PostMapping("/payments/{id}/not-received") public Map<String,Object> paymentNotReceived(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return cashier.notReceived(cmd(jwt,k),id(id),body);}
 @org.springframework.beans.factory.annotation.Autowired private CancelledServices cancelledServices;
 /** Services a department cancelled after their bill was paid or covered: to refund or credit (V1330). */
 @GetMapping("/worklists/cancelled-services") public Map<String,Object> cancelledServices(@RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="50") int limit,@AuthenticationPrincipal Jwt jwt){return cancelledServices.toCorrect(actor(jwt),offset,limit);}
 /** Money received on each of the last {@code days} days and today's by hour, way to pay and category: the server's own sums, never cut at a page. */
 @GetMapping("/payments/totals") public Map<String,Object> paymentTotals(@RequestParam(defaultValue="1") int days,@RequestParam(required=false) String from,@RequestParam(required=false) String to,@AuthenticationPrincipal Jwt jwt){return cashier.totals(actor(jwt),days,from,to);}
 @GetMapping("/payments/{id}") public Map<String,Object> payment(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return cashier.payment(actor(jwt),id(id));}
 @PostMapping("/payments/{id}/lookup") public Map<String,Object> lookup(@PathVariable String id,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return cashier.lookup(cmd(jwt,k),id(id));}
 @GetMapping("/payments/{id}/receipt") public Map<String,Object> receipt(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return cashier.receipt(actor(jwt),id(id));}
 /** Direct payment with no invoice yet (advance deposit on the patient's open account, FolioService). */
 @PostMapping("/payments/manual") public Map<String,Object> manualPayment(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return folios.directPayment(cmd(jwt,k),body);}
 /** The cashier's print is a P11 copy in the one receipt register. */
 @PostMapping("/payments/{id}/receipt/print") public Map<String,Object> printReceipt(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,
  @RequestHeader(value="X-Medicuria-Hr-Token",required=false) String hrToken,@AuthenticationPrincipal Jwt jwt){
  // The receipt names its cashier: the staff register is asked with the person's own HR token before the print's transaction starts (as PrintApi does).
  // Without it the paper said "name not available", or a code on an older copy. A receipt is never refused because HR does not answer.
  if(staff!=null&&jwt!=null&&hrToken!=null)staff.ask(jwt.getSubject(),hrToken);
  return print.printReceipt(cmd(jwt,k),id(id),Body.of(body,"locale").text("locale",2));}
 @org.springframework.beans.factory.annotation.Autowired(required=false) private org.medicuria.operations.api.StaffNames staff;
 @PostMapping("/payments/{id}/refunds") public Map<String,Object> requestRefund(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return cashier.requestRefund(cmd(jwt,k),id(id),body);}
 @GetMapping("/refunds/totals") public Map<String,Object> refundTotals(@RequestParam(required=false) String from,@RequestParam(required=false) String to,@AuthenticationPrincipal Jwt jwt){return cashier.refundTotals(actor(jwt),from,to);}
 @GetMapping("/refunds") public List<Map<String,Object>> refunds(@RequestParam(required=false) String status,@RequestParam(required=false) String from,@RequestParam(required=false) String to,@AuthenticationPrincipal Jwt jwt){return cashier.refunds(actor(jwt),status,from,to);}
 @PostMapping("/refunds/{id}/decision") public Map<String,Object> decideRefund(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return cashier.decideRefund(cmd(jwt,k),id(id),body);}
 @PostMapping("/refunds/{id}/settle") public Map<String,Object> settleRefund(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return cashier.settleRefund(cmd(jwt,k),id(id),body);}

 // ---- routine payment clearance (M03 reads only /clearance/visits)
 @GetMapping("/clearance/visits/{visitRef}") public Map<String,Object> visitClearance(@PathVariable String visitRef,@RequestParam String patientRef,@AuthenticationPrincipal Jwt jwt){return clearance.visit(actor(jwt),id(visitRef),id(patientRef));}
 // ---- an unpaid inpatient's discharge waits for the cashier (V1325). The ward service reads /clearance/encounters; people read /discharges/waiting.
 @org.springframework.beans.factory.annotation.Autowired private DischargeClearance dischargeClearance;
 @GetMapping("/clearance/encounters/{encounterRef}") public Map<String,Object> dischargeAnswer(@PathVariable String encounterRef,@RequestParam String patientRef,@AuthenticationPrincipal Jwt jwt){return folios.dischargeAnswer(actor(jwt),id(encounterRef),id(patientRef));}
 @GetMapping("/discharges/waiting") public Map<String,Object> dischargesWaiting(@RequestParam(required=false) String from,@RequestParam(required=false) String to,@AuthenticationPrincipal Jwt jwt){return dischargeClearance.waiting(actor(jwt),folios.hospitalDays(actor(jwt),from,to));}
 @PostMapping("/discharges/{encounterRef}/release") public Map<String,Object> releaseDischarge(@PathVariable String encounterRef,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return dischargeClearance.release(cmd(jwt,k),id(encounterRef),body);}
 @GetMapping("/accounts/{id}/clearance") public Map<String,Object> accountClearance(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return clearance.account(actor(jwt),id(id));}
 @PostMapping("/accounts/{id}/visit") public Map<String,Object> linkVisit(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return clearance.linkVisit(cmd(jwt,k),id(id),body);}
 @PostMapping("/accounts/{id}/coverages") public Map<String,Object> requestCoverage(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return clearance.requestCoverage(cmd(jwt,k),id(id),body);}
 @PostMapping("/coverages/{id}/decision") public Map<String,Object> decideCoverage(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return clearance.decideCoverage(cmd(jwt,k),id(id),body);}
 @PostMapping("/coverages/{id}/revoke") public Map<String,Object> revokeCoverage(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return clearance.revokeCoverage(cmd(jwt,k),id(id),body);}
 @PostMapping("/payments/{id}/verification") public Map<String,Object> verifyPayment(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return clearance.verifyPayment(cmd(jwt,k),id(id),body);}
 @GetMapping("/worklists/coverage-requests") public List<Map<String,Object>> coverageRequests(@RequestParam(required=false) String status,@AuthenticationPrincipal Jwt jwt){return clearance.coverageRequests(actor(jwt),status);}

 // ---- ledger reads
 @GetMapping("/ledger/cash-and-bank") public List<Map<String,Object>> cashAndBank(@AuthenticationPrincipal Jwt jwt){return billing.cashAndBank(actor(jwt));}
 @GetMapping("/ledger/trial-balance") public List<Map<String,Object>> trialBalance(@RequestParam(required=false) String from,@RequestParam(required=false) String to,@AuthenticationPrincipal Jwt jwt){return billing.trialBalance(actor(jwt),from,to);}
 @GetMapping("/ledger/journals") public List<Map<String,Object>> journals(@RequestParam(required=false) String sourceType,@RequestParam(required=false) String sourceId,
   @RequestParam(required=false) String kind,@RequestParam(required=false) String accountCode,@RequestParam(required=false) String from,@RequestParam(required=false) String to,
   @RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="200") int limit,@AuthenticationPrincipal Jwt jwt){
  return billing.journals(actor(jwt),sourceType,sourceId==null?null:id(sourceId),kind==null||kind.isBlank()?null:kind,accountCode==null||accountCode.isBlank()?null:accountCode,from,to,offset,limit);
 }
 /** Staff check of a printed copy (document number and verification code), or the most recent copies when no number is given. */
 @GetMapping("/verify") public Map<String,Object> verify(@RequestParam(required=false) String doc,@RequestParam(required=false) String sig,@RequestParam(defaultValue="20") int limit,@RequestParam(defaultValue="0") int offset,@AuthenticationPrincipal Jwt jwt){return print.verify(actor(jwt),doc,sig,limit,offset);}

 // ---- M20 ledger interface over HTTP (same operations as {@link BillingLedgerPort})
 @GetMapping("/ledger/invoices/{id}") public InvoiceView ledgerInvoice(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return billing.openedLedgerInvoice(actor(jwt),id(id));}
 @GetMapping("/ledger/accounts/{id}/invoices") public List<InvoiceView> ledgerInvoices(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return billing.invoicesForAccount(actor(jwt),id(id));}
 @GetMapping("/ledger/invoices/{id}/allocations") public List<AllocationView> allocations(@PathVariable String id,@AuthenticationPrincipal Jwt jwt){return billing.allocationsForInvoice(actor(jwt),id(id));}
 @PostMapping("/ledger/invoices/{id}/allocations") public AllocationView allocate(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  Body b=Body.of(body,"payerRef","claimRef","amountMinor","businessKey");
  Cmd c=cmd(jwt,k);
  // The insurance service bills its own agreed share here. A person bills on the invoice, where the share is compared with the agreement (AgreedShare).
  c.actor().require("m19:payer");
  return billing.allocatePayerShare(c,id(id),b.text("payerRef",120),b.optText("claimRef",120),b.minor("amountMinor"),b.text("businessKey",120));
 }
 @PostMapping("/ledger/allocations/{id}/settle") public AllocationView settle(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return billing.settlePayerShare(cmd(jwt,k),id(id),Body.of(body,"settlementRef").text("settlementRef",160));
 }
 @PostMapping("/ledger/allocations/{id}/release") public AllocationView release(@PathVariable String id,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return billing.releasePayerShare(cmd(jwt,k),id(id),Body.of(body,"reason").text("reason",240));
 }
 @GetMapping("/ledger/encounters/{encounterRef}/charges") public EncounterChargesView ledgerCharges(@PathVariable String encounterRef,@AuthenticationPrincipal Jwt jwt){return billing.chargesForEncounter(actor(jwt),id(encounterRef));}
 /** M20: a refused claim is given up; its live payer shares go back to the patient (service-to-service only). */
 @PostMapping("/ledger/claims/{claimRef}/write-off") public Map<String,Object> writeOffClaim(@PathVariable String claimRef,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  return billing.writeOffClaim(cmd(jwt,k),claimRef,Body.of(body,"reason").text("reason",240));
 }
 @PostMapping("/ledger/claims/{claimRef}/settlements") public ClaimSettlementView settleClaim(@PathVariable String claimRef,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  Body b=Body.of(body,"amountMinor","currency","paymentRef","encounterRef","payerRef","patientRef","visitCode");
  return billing.settleClaim(cmd(jwt,k),claimRef,b.minor("amountMinor"),b.currency("currency"),b.text("paymentRef",160),b.optUuid("encounterRef"),b.optText("payerRef",120),b.optUuid("patientRef"),b.optText("visitCode",8));
 }
 /** M20, when a claim is sent: the insurer's part is billed to the insurer at once (service-to-service only). */
 @PostMapping("/ledger/claims/{claimRef}/shares") public Map<String,Object> shareClaim(@PathVariable String claimRef,@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){
  Body b=Body.of(body,"encounterRef","payerRef","amountMinor","currency");
  return billing.shareClaim(cmd(jwt,k),claimRef,b.uuid("encounterRef"),b.text("payerRef",120),b.minor("amountMinor"),b.currency("currency"));
 }
}
