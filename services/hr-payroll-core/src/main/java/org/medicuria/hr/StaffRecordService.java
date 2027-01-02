package org.medicuria.hr;

import static org.medicuria.hr.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.domain.Domain.*;

/**
 * Staff records register (V510): the drawn HR lists that had no table of their own (leave plan, short permissions, time off
 * in lieu, absence follow-up, on-call, callbacks, renewals, probation, promotions, secondments, acting, documents, permits,
 * privileges, temporary privileges, competencies, civil-status changes, dependants, premiums) and the staff-file entries
 * (notes, attachment references, family, education, skills, previous jobs, courses).
 * Each kind's fields and its steps are the drawing's own (9-hr.html collections). Every step is taken by someone other than
 * the person who recorded it (also enforced in PostgreSQL), and every write is audited in the same transaction.
 */
@Service
public class StaffRecordService {
 public record RecordRequest(String kind,UUID staffId,Map<String,String> fields){}
 public record StepRequest(long expectedVersion,String action,String note,Map<String,String> fields){}
 record Step(String action,Set<String> from,String to,Set<String> inputs){}
 record Spec(String kind,String start,Set<String> fields,Set<String> required,List<Step> steps){}
 static final Map<String,Spec> SPECS=new LinkedHashMap<>();
 private static void spec(String k,String start,Set<String> f,Set<String> r,List<Step> s){SPECS.put(k,new Spec(k,start,f,r,s));}
 static {
  spec("leave-plan","PLANNED",Set.of("from","to"),Set.of("from","to"),List.of(new Step("approve",Set.of("PLANNED"),"CONFIRMED",Set.of()),new Step("reject",Set.of("PLANNED"),"REJECTED",Set.of())));
  spec("permissions","SUBMITTED",Set.of("date","from","back","why"),Set.of("date","from","back","why"),List.of(new Step("approve",Set.of("SUBMITTED"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("back",Set.of("APPROVED"),"RETURNED",Set.of())));
  spec("time-off","SUBMITTED",Set.of("hours","date","why"),Set.of("hours","date","why"),List.of(new Step("approve",Set.of("SUBMITTED"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("taken",Set.of("APPROVED"),"TAKEN",Set.of())));
  spec("absences","FLAGGED",Set.of("date","kind","explanation"),Set.of("date","kind"),List.of(new Step("explain",Set.of("FLAGGED"),"EXPLAINED",Set.of("explanation")),new Step("ok",Set.of("EXPLAINED"),"JUSTIFIED",Set.of()),new Step("no",Set.of("EXPLAINED"),"UNJUSTIFIED",Set.of()),new Step("deduct",Set.of("UNJUSTIFIED"),"DEDUCTED",Set.of()),new Step("refer",Set.of("UNJUSTIFIED"),"DISCIPLINE",Set.of())));
  spec("oncall","PLANNED",Set.of("date","dept","hours","phone"),Set.of("date","dept","phone"),List.of(new Step("confirm",Set.of("PLANNED"),"CONFIRMED",Set.of()),new Step("done",Set.of("CONFIRMED"),"DONE",Set.of()),new Step("cancel",Set.of("PLANNED","CONFIRMED"),"CANCELLED",Set.of())));
  spec("callbacks","SUBMITTED",Set.of("date","called","hours","allowance","why"),Set.of("date","called","hours","why"),List.of(new Step("approve",Set.of("SUBMITTED"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("pay",Set.of("APPROVED"),"PAID",Set.of())));
  spec("renewals","SUBMITTED",Set.of("ends","proposal","until","why"),Set.of("ends","proposal","why"),List.of(new Step("approve",Set.of("SUBMITTED"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of())));
  spec("probation","ONGOING",Set.of("due","evaluation","outcome"),Set.of("due"),List.of(new Step("evaluate",Set.of("ONGOING"),"EVALUATED",Set.of("evaluation")),new Step("decide",Set.of("EVALUATED"),"DECIDED",Set.of("outcome"))));
  spec("promotions","SUBMITTED",Set.of("grade","base","from","why"),Set.of("grade","base","from","why"),List.of(new Step("check",Set.of("SUBMITTED"),"CHECKED",Set.of()),new Step("approve",Set.of("CHECKED"),"APPROVED",Set.of()),new Step("reject",Set.of("CHECKED"),"REJECTED",Set.of())));
  spec("secondments","REQUESTED",Set.of("kind","place","from","to"),Set.of("kind","place","from","to"),List.of(new Step("approve",Set.of("REQUESTED"),"ACTIVE",Set.of()),new Step("reject",Set.of("REQUESTED"),"REJECTED",Set.of()),new Step("return",Set.of("ACTIVE"),"RETURNED",Set.of())));
  spec("acting","APPOINTED",Set.of("role","from","to","approvals"),Set.of("role","from","to","approvals"),List.of(new Step("sign",Set.of("APPOINTED"),"ACTIVE",Set.of()),new Step("expire",Set.of("ACTIVE"),"EXPIRED",Set.of())));
  spec("documents","FILED",Set.of("class","title","ref","keep"),Set.of("class","title","ref"),List.of(new Step("verify",Set.of("FILED"),"VERIFIED",Set.of()),new Step("archive",Set.of("VERIFIED"),"ARCHIVED",Set.of())));
  spec("permits","PENDING",Set.of("number","expires"),Set.of("number","expires"),List.of(new Step("verify",Set.of("PENDING"),"VALID",Set.of()),new Step("warn",Set.of("VALID"),"EXPIRING",Set.of()),new Step("expire",Set.of("EXPIRING"),"EXPIRED",Set.of()),new Step("renew",Set.of("EXPIRING","EXPIRED"),"PENDING",Set.of("expires"))));
  spec("privileges","PENDING",Set.of("privilege","limit","until"),Set.of("privilege","until"),List.of(new Step("committee",Set.of("PENDING"),"COMMITTEE",Set.of()),new Step("approve",Set.of("COMMITTEE"),"APPROVED",Set.of()),new Step("reject",Set.of("COMMITTEE"),"REJECTED",Set.of()),new Step("suspend",Set.of("APPROVED"),"SUSPENDED",Set.of()),new Step("restore",Set.of("SUSPENDED"),"APPROVED",Set.of()),new Step("renew",Set.of("APPROVED","EXPIRED"),"PENDING",Set.of("until"))));
  spec("temporary-privileges","GRANTED",Set.of("privilege","until","why","review"),Set.of("privilege","until","why"),List.of(new Step("expire",Set.of("GRANTED"),"EXPIRED",Set.of()),new Step("review",Set.of("EXPIRED"),"REVIEWED",Set.of("review"))));
  spec("competencies","DUE",Set.of("skill","due","finding"),Set.of("skill","due"),List.of(new Step("pass",Set.of("DUE","RETRAIN"),"COMPETENT",Set.of("finding")),new Step("retrain",Set.of("DUE"),"RETRAIN",Set.of("finding"))));
  spec("civil-changes","SUBMITTED",Set.of("field","value","proof"),Set.of("field","value","proof"),List.of(new Step("approve",Set.of("SUBMITTED"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of())));
  spec("dependants","DECLARED",Set.of("name","relation","born","proof"),Set.of("name","relation","born","proof"),List.of(new Step("approve",Set.of("DECLARED"),"VERIFIED",Set.of()),new Step("reject",Set.of("DECLARED"),"REJECTED",Set.of())));
  spec("premiums","PROPOSED",Set.of("kind","amount","from"),Set.of("kind","amount","from"),List.of(new Step("approve",Set.of("PROPOSED"),"ACTIVE",Set.of()),new Step("reject",Set.of("PROPOSED"),"REJECTED",Set.of())));
  spec("note","RECORDED",Set.of("note"),Set.of("note"),List.of());
  spec("attachment","RECORDED",Set.of("file","name"),Set.of("file"),List.of());
  spec("fam","RECORDED",Set.of("a","b","c"),Set.of("a","b"),List.of());
  spec("edu","RECORDED",Set.of("a","b","c"),Set.of("a","b","c"),List.of());
  spec("skill","RECORDED",Set.of("a","b"),Set.of("a"),List.of());
  spec("past","RECORDED",Set.of("a","b","c"),Set.of("a","b"),List.of());
  spec("course","RECORDED",Set.of("a","b","c"),Set.of("a","c"),List.of());
  // V535: exit and HR-office lists (9-hr.html): retirement, redundancy, desk clearances, exit interviews, letters, data requests, offline log
  spec("retirement","FORECAST",Set.of("date","kind"),Set.of("date","kind"),List.of(new Step("notify",Set.of("FORECAST"),"NOTIFIED",Set.of()),new Step("retire",Set.of("NOTIFIED"),"RETIRED",Set.of())));
  spec("redundancy","PROPOSED",Set.of("kind","why","inspector"),Set.of("kind","why"),List.of(new Step("consult",Set.of("PROPOSED"),"CONSULTED",Set.of()),new Step("authorise",Set.of("CONSULTED"),"AUTHORISED",Set.of("inspector")),new Step("notify",Set.of("AUTHORISED"),"NOTIFIED",Set.of())));
  spec("clearances","OPEN",Set.of("desk"),Set.of("desk"),List.of(new Step("clear",Set.of("OPEN","HELD"),"CLEARED",Set.of()),new Step("hold",Set.of("OPEN"),"HELD",Set.of())));
  spec("exit-interviews","PLANNED",Set.of("date","reason","notes"),Set.of("date"),List.of(new Step("done",Set.of("PLANNED"),"DONE",Set.of())));
  spec("letters","SUBMITTED",Set.of("kind","for"),Set.of("kind","for"),List.of(new Step("approve",Set.of("SUBMITTED"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("issue",Set.of("APPROVED"),"ISSUED",Set.of())));
  spec("data-requests","LOGGED",Set.of("kind","detail"),Set.of("kind","detail"),List.of(new Step("answer",Set.of("LOGGED"),"ANSWERED",Set.of()),new Step("reject",Set.of("LOGGED"),"REJECTED",Set.of())));
  spec("sync-log","QUEUED",Set.of("what","source"),Set.of("what","source"),List.of(new Step("send",Set.of("QUEUED"),"SYNCED",Set.of()),new Step("clash",Set.of("QUEUED"),"CONFLICT",Set.of()),new Step("resolve",Set.of("CONFLICT"),"SYNCED",Set.of())));
  // V530: health, safety and welfare lists (9-hr.html): missions, occupational health visits, work accidents, blood exposures,
  // safety register, radiation dose readings, welfare. medical, exposures and dosimetry are occupational-health data (CONFIDENTIAL).
  spec("missions","SUBMITTED",Set.of("place","from","to","perdiem","spent"),Set.of("place","from","to","perdiem"),List.of(new Step("approve",Set.of("SUBMITTED"),"ORDERED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("claim",Set.of("ORDERED"),"CLAIMED",Set.of("spent")),new Step("pay",Set.of("CLAIMED"),"PAID",Set.of())));
  spec("medical","DUE",Set.of("kind","due","fitness","clinical"),Set.of("kind","due"),List.of(new Step("record",Set.of("DUE"),"DONE",Set.of("fitness"))));
  spec("accidents","REPORTED",Set.of("date","place","what"),Set.of("date","place","what"),List.of(new Step("declare",Set.of("REPORTED"),"DECLARED",Set.of()),new Step("treat",Set.of("DECLARED"),"TREATED",Set.of()),new Step("close",Set.of("TREATED"),"CLOSED",Set.of())));
  spec("exposures","REPORTED",Set.of("date","what","plan"),Set.of("date","what"),List.of(new Step("pep",Set.of("REPORTED"),"PEP",Set.of("plan")),new Step("follow",Set.of("PEP"),"FOLLOWUP",Set.of()),new Step("close",Set.of("FOLLOWUP"),"CLOSED",Set.of())));
  spec("safety","REPORTED",Set.of("kind","detail","action"),Set.of("kind","detail"),List.of(new Step("act",Set.of("REPORTED"),"ACTIONED",Set.of("action")),new Step("close",Set.of("ACTIONED"),"CLOSED",Set.of())));
  spec("dosimetry","READ",Set.of("period","dose"),Set.of("period","dose"),List.of(new Step("check",Set.of("READ"),"CHECKED",Set.of()),new Step("alert",Set.of("READ"),"ALERT",Set.of())));
  spec("welfare","PROPOSED",Set.of("kind","detail"),Set.of("kind","detail"),List.of(new Step("approve",Set.of("PROPOSED"),"APPROVED",Set.of()),new Step("reject",Set.of("PROPOSED"),"REJECTED",Set.of())));
  // V739: the remaining drawn HR lists of 9-hr.html (recruitment, training, conduct, statutory, benefits, exit and HR-office registers),
  // fields and steps exactly as drawn; maker-checker and append-only as for every staff record.
  spec("vacancies","SUBMITTED",Set.of("job","dept","count","closes","contract","reason"),Set.of("job","dept","count","closes","contract","reason"),List.of(new Step("approve",Set.of("SUBMITTED"),"OPEN",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("close",Set.of("OPEN"),"CLOSED",Set.of())));
  spec("applications","RECEIVED",Set.of("name","sex","job","phone","received","score","panel","notes"),Set.of("name","sex","job","phone","received"),List.of(new Step("short",Set.of("RECEIVED"),"SHORTLIST",Set.of()),new Step("interview",Set.of("SHORTLIST"),"INTERVIEW",Set.of()),new Step("offer",Set.of("INTERVIEW"),"OFFER",Set.of()),new Step("hire",Set.of("OFFER"),"HIRED",Set.of()),new Step("reject",Set.of("RECEIVED","SHORTLIST","INTERVIEW","OFFER"),"REJECTED",Set.of())));
  spec("training","SUBMITTED",Set.of("course","kind","date","provider","cost","valid"),Set.of("course","kind","date"),List.of(new Step("approve",Set.of("SUBMITTED"),"PLANNED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("done",Set.of("PLANNED"),"DONE",Set.of()),new Step("missed",Set.of("PLANNED"),"MISSED",Set.of())));
  spec("appraisals","SELF",Set.of("period","due","selfText","score","strengths","goals"),Set.of("period","due"),List.of(new Step("selfSend",Set.of("SELF"),"HEAD",Set.of()),new Step("review",Set.of("HEAD"),"VALIDATE",Set.of()),new Step("validate",Set.of("VALIDATE"),"ACK",Set.of()),new Step("return",Set.of("VALIDATE"),"HEAD",Set.of()),new Step("ack",Set.of("ACK"),"CLOSED",Set.of()),new Step("appeal",Set.of("ACK"),"VALIDATE",Set.of())));
  spec("discipline","QUERY",Set.of("date","nature","facts","sanction"),Set.of("date","nature","facts"),List.of(new Step("reply",Set.of("QUERY"),"REPLIED",Set.of()),new Step("hearing",Set.of("REPLIED","QUERY"),"HEARING",Set.of()),new Step("decide",Set.of("REPLIED","HEARING"),"DECIDED",Set.of()),new Step("appeal",Set.of("DECIDED"),"APPEAL",Set.of()),new Step("close",Set.of("DECIDED","APPEAL"),"CLOSED",Set.of())));
  spec("grievances","NEW",Set.of("subject","category","details","answer"),Set.of("subject","category","details"),List.of(new Step("take",Set.of("NEW"),"REVIEW",Set.of()),new Step("answer",Set.of("REVIEW","ESCALATED"),"ANSWERED",Set.of()),new Step("escalate",Set.of("ANSWERED","REVIEW"),"ESCALATED",Set.of()),new Step("close",Set.of("ANSWERED"),"CLOSED",Set.of())));
  spec("establishment","PROPOSED",Set.of("job","dept","count","grade","step"),Set.of("job","dept","count","grade"),List.of(new Step("approve",Set.of("PROPOSED"),"APPROVED",Set.of()),new Step("freeze",Set.of("APPROVED"),"FROZEN",Set.of()),new Step("thaw",Set.of("FROZEN"),"APPROVED",Set.of())));
  spec("workforce-plan","SUBMITTED",Set.of("dept","year","job","count","cost","why"),Set.of("dept","year","job","count","cost","why"),List.of(new Step("fin",Set.of("SUBMITTED"),"FINANCE",Set.of()),new Step("approve",Set.of("FINANCE"),"APPROVED",Set.of()),new Step("reject",Set.of("SUBMITTED","FINANCE"),"REJECTED",Set.of()),new Step("revise",Set.of("APPROVED","REJECTED"),"SUBMITTED",Set.of())));
  spec("job-descriptions","DRAFT",Set.of("job","dept","duties","requirements"),Set.of("job","dept","duties","requirements"),List.of(new Step("approve",Set.of("DRAFT"),"APPROVED",Set.of()),new Step("supersede",Set.of("APPROVED"),"SUPERSEDED",Set.of())));
  spec("adverts","DRAFT",Set.of("job","channel","closes","received"),Set.of("job","channel","closes"),List.of(new Step("publish",Set.of("DRAFT"),"PUBLISHED",Set.of()),new Step("close",Set.of("PUBLISHED"),"CLOSED",Set.of("received"))));
  spec("interviews","SCHEDULED",Set.of("name","job","date","panel","conflict","score","minutes"),Set.of("name","job","date","panel","conflict"),List.of(new Step("score",Set.of("SCHEDULED"),"SCORED",Set.of("score","minutes")),new Step("select",Set.of("SCORED"),"SELECTED",Set.of()),new Step("reject",Set.of("SCORED"),"REJECTED",Set.of())));
  spec("preemployment","PENDING",Set.of("name","job","identity","diploma","references","record","fitness"),Set.of("name","job","identity","diploma","references","record","fitness"),List.of(new Step("pass",Set.of("PENDING"),"PASSED",Set.of()),new Step("fail",Set.of("PENDING"),"FAILED",Set.of())));
  spec("offers","DRAFT",Set.of("name","job","base","start","expires"),Set.of("name","job","base","start","expires"),List.of(new Step("approve",Set.of("DRAFT"),"APPROVED",Set.of()),new Step("send",Set.of("APPROVED"),"SENT",Set.of()),new Step("yes",Set.of("SENT"),"ACCEPTED",Set.of()),new Step("no",Set.of("SENT"),"DECLINED",Set.of()),new Step("expire",Set.of("SENT"),"EXPIRED",Set.of())));
  spec("externals","REQUESTED",Set.of("name","kind","dept","from","to","school"),Set.of("name","kind","dept","from","to"),List.of(new Step("approve",Set.of("REQUESTED"),"ACTIVE",Set.of()),new Step("reject",Set.of("REQUESTED"),"REJECTED",Set.of()),new Step("end",Set.of("ACTIVE"),"ENDED",Set.of())));
  spec("cnps-registration","PENDING",Set.of("cnps","niu"),Set.of(),List.of(new Step("file",Set.of("PENDING"),"FILED",Set.of("cnps","niu")),new Step("verify",Set.of("FILED"),"REGISTERED",Set.of())));
  spec("payment-issues","OPEN",Set.of("amount","kind","proof"),Set.of("amount","kind"),List.of(new Step("send",Set.of("OPEN"),"SENT",Set.of("proof")),new Step("confirm",Set.of("SENT"),"CONFIRMED",Set.of()),new Step("cancel",Set.of("OPEN"),"CANCELLED",Set.of())));
  spec("journals","DRAFT",Set.of("period","gross","social","net"),Set.of("period","gross","social"),List.of(new Step("post",Set.of("DRAFT"),"POSTED",Set.of())));
  spec("cnps-declarations","COMPUTED",Set.of("period","item","amount","due","receipt"),Set.of("period","item","amount","due"),List.of(new Step("declare",Set.of("COMPUTED"),"DECLARED",Set.of()),new Step("pay",Set.of("DECLARED"),"PAID",Set.of("receipt"))));
  spec("tax-declarations","COMPUTED",Set.of("period","item","amount","due","receipt"),Set.of("period","item","amount","due"),List.of(new Step("declare",Set.of("COMPUTED"),"DECLARED",Set.of()),new Step("pay",Set.of("DECLARED"),"PAID",Set.of("receipt"))));
  spec("annual-returns","PREPARED",Set.of("year","kind","count"),Set.of("year","kind"),List.of(new Step("approve",Set.of("PREPARED"),"APPROVED",Set.of()),new Step("file",Set.of("APPROVED"),"FILED",Set.of())));
  spec("claims","ASSEMBLING",Set.of("kind","evidence"),Set.of("kind","evidence"),List.of(new Step("file",Set.of("ASSEMBLING"),"FILED",Set.of()),new Step("paid",Set.of("FILED"),"PAID",Set.of()),new Step("refused",Set.of("FILED"),"REJECTED",Set.of())));
  spec("medical-cover","SUBMITTED",Set.of("who","amount","why"),Set.of("who","amount","why"),List.of(new Step("hr",Set.of("SUBMITTED"),"HR",Set.of()),new Step("settle",Set.of("HR"),"SETTLED",Set.of()),new Step("reject",Set.of("SUBMITTED","HR"),"REJECTED",Set.of())));
  spec("attachments","PROPOSED",Set.of("kind","amount","ref"),Set.of("kind","amount","ref"),List.of(new Step("confirm",Set.of("PROPOSED"),"ACTIVE",Set.of()),new Step("end",Set.of("ACTIVE"),"ENDED",Set.of())));
  spec("bonuses","PROPOSED",Set.of("kind","dept","amount","date"),Set.of("kind","dept","amount","date"),List.of(new Step("approve",Set.of("PROPOSED"),"APPROVED",Set.of()),new Step("reject",Set.of("PROPOSED"),"REJECTED",Set.of()),new Step("pay",Set.of("APPROVED"),"PAID",Set.of())));
  spec("housing","SUBMITTED",Set.of("need","unit"),Set.of("need"),List.of(new Step("allocate",Set.of("SUBMITTED"),"ALLOCATED",Set.of("unit")),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("vacate",Set.of("ALLOCATED"),"VACATED",Set.of())));
  spec("transport","SUBMITTED",Set.of("route","shift"),Set.of("route","shift"),List.of(new Step("assign",Set.of("SUBMITTED"),"ASSIGNED",Set.of()),new Step("reject",Set.of("SUBMITTED"),"REJECTED",Set.of()),new Step("end",Set.of("ASSIGNED"),"ENDED",Set.of())));
  spec("meals","ENTITLED",Set.of("date","meal"),Set.of("date","meal"),List.of(new Step("serve",Set.of("ENTITLED"),"SERVED",Set.of()),new Step("cancel",Set.of("ENTITLED"),"CANCELLED",Set.of())));
  spec("training-plan","DRAFT",Set.of("dept","course","people","cost"),Set.of("dept","course","people","cost"),List.of(new Step("approve",Set.of("DRAFT"),"APPROVED",Set.of()),new Step("reject",Set.of("DRAFT"),"REJECTED",Set.of())));
  spec("mandatory","DUE",Set.of("course","due","valid"),Set.of("course","due"),List.of(new Step("done",Set.of("DUE","EXPIRED"),"DONE",Set.of("valid")),new Step("expire",Set.of("DONE"),"EXPIRED",Set.of())));
  spec("bonds","DRAFT",Set.of("course","amount","years"),Set.of("course","amount","years"),List.of(new Step("sign",Set.of("DRAFT"),"SERVING",Set.of()),new Step("clear",Set.of("SERVING"),"CLEARED",Set.of()),new Step("recover",Set.of("SERVING"),"RECOVERING",Set.of())));
  spec("improvement-plans","OPEN",Set.of("objectives","until","review"),Set.of("objectives","until"),List.of(new Step("pass",Set.of("OPEN"),"PASSED",Set.of("review")),new Step("fail",Set.of("OPEN"),"FAILED",Set.of("review"))));
  spec("protected-reports","RECEIVED",Set.of("kind","facts","outcome"),Set.of("kind","facts"),List.of(new Step("protect",Set.of("RECEIVED"),"PROTECTED",Set.of()),new Step("inquire",Set.of("PROTECTED"),"INVESTIGATING",Set.of()),new Step("close",Set.of("INVESTIGATING"),"CLOSED",Set.of("outcome"))));
  spec("delegate-meetings","SCHEDULED",Set.of("kind","date","subject","minutes"),Set.of("kind","date","subject"),List.of(new Step("minute",Set.of("SCHEDULED"),"MINUTED",Set.of("minutes")),new Step("close",Set.of("MINUTED"),"ACTIONED",Set.of())));
  spec("revocations","TODO",Set.of("why","access"),Set.of("why","access"),List.of(new Step("disable",Set.of("TODO"),"DISABLED",Set.of()),new Step("confirm",Set.of("DISABLED"),"CONFIRMED",Set.of())));
  spec("keys","ISSUED",Set.of("item"),Set.of("item"),List.of(new Step("return",Set.of("ISSUED"),"RETURNED",Set.of()),new Step("lost",Set.of("ISSUED"),"LOST",Set.of())));
  spec("assets","ISSUED",Set.of("item","qty"),Set.of("item","qty"),List.of(new Step("ack",Set.of("ISSUED"),"ACKED",Set.of()),new Step("return",Set.of("ACKED"),"RETURNED",Set.of()),new Step("lost",Set.of("ACKED"),"LOST",Set.of())));
  spec("deaths","RECORDED",Set.of("date","certificate","beneficiary","dues"),Set.of("date","certificate","beneficiary"),List.of(new Step("compute",Set.of("RECORDED"),"COMPUTED",Set.of("dues")),new Step("approve",Set.of("COMPUTED"),"APPROVED",Set.of()),new Step("pay",Set.of("APPROVED"),"PAID",Set.of())));
  spec("reminders","DUE",Set.of("kind","due"),Set.of("kind","due"),List.of(new Step("send",Set.of("DUE"),"SENT",Set.of()),new Step("ack",Set.of("SENT"),"ACKED",Set.of())));
  spec("hr-rules","PROPOSED",Set.of("name","value","why"),Set.of("name","value","why"),List.of(new Step("approve",Set.of("PROPOSED"),"APPROVED",Set.of()),new Step("reject",Set.of("PROPOSED"),"REJECTED",Set.of()),new Step("replace",Set.of("APPROVED"),"SUPERSEDED",Set.of())));
  spec("audit-reviews","SAMPLING",Set.of("period","sample","findings"),Set.of("period","sample"),List.of(new Step("find",Set.of("SAMPLING"),"FINDINGS",Set.of("findings")),new Step("close",Set.of("FINDINGS"),"CLOSED",Set.of())));
  spec("imports","UPLOADED",Set.of("name","kind","rows","errors"),Set.of("name","kind","rows"),List.of(new Step("validate",Set.of("UPLOADED"),"VALIDATED",Set.of("errors")),new Step("apply",Set.of("VALIDATED"),"APPLIED",Set.of()),new Step("reject",Set.of("VALIDATED"),"REJECTED",Set.of())));
 }
 /** Drawn field types (9-hr.html): dates are ISO dates, amounts and counts are numbers, a drawn list takes only its drawn codes. */
 static final Map<String,String> TYPES=new HashMap<>();
 static final Map<String,Set<String>> OPTIONS=new HashMap<>();
 static {
  TYPES.put("vacancies|count","number");
  TYPES.put("vacancies|closes","date");
  OPTIONS.put("vacancies|contract",Set.of("CDI","CDD","LOC"));
  OPTIONS.put("applications|sex",Set.of("F","M"));
  TYPES.put("applications|received","date");
  TYPES.put("applications|score","number");
  TYPES.put("oncall|date","date");
  OPTIONS.put("training|kind",Set.of("MAND","CPD"));
  TYPES.put("training|date","date");
  TYPES.put("training|cost","number");
  TYPES.put("training|valid","date");
  TYPES.put("appraisals|due","date");
  TYPES.put("appraisals|score","number");
  TYPES.put("discipline|date","date");
  OPTIONS.put("discipline|nature",Set.of("LATE","ABS","CONDUCT","PROC"));
  OPTIONS.put("discipline|sanction",Set.of("NONE","WARN","BLAME","SUSP","DISM"));
  OPTIONS.put("grievances|category",Set.of("PAY","ROSTER","CONDITIONS","RELATIONS"));
  TYPES.put("establishment|count","number");
  TYPES.put("workforce-plan|year","number");
  TYPES.put("workforce-plan|count","number");
  TYPES.put("workforce-plan|cost","number");
  OPTIONS.put("adverts|channel",Set.of("BOARD","PRESS","FNE"));
  TYPES.put("adverts|closes","date");
  TYPES.put("adverts|received","number");
  TYPES.put("interviews|date","date");
  OPTIONS.put("interviews|conflict",Set.of("NO","YES"));
  TYPES.put("interviews|score","number");
  OPTIONS.put("preemployment|identity",Set.of("OK","NA"));
  OPTIONS.put("preemployment|diploma",Set.of("OK","NA"));
  OPTIONS.put("preemployment|references",Set.of("OK","NA"));
  OPTIONS.put("preemployment|record",Set.of("OK","NA"));
  OPTIONS.put("preemployment|fitness",Set.of("FIT","PENDING"));
  TYPES.put("offers|base","number");
  TYPES.put("offers|start","date");
  TYPES.put("offers|expires","date");
  OPTIONS.put("externals|kind",Set.of("INT","TRAIN","VOL","LOC","CONS","CONTR"));
  TYPES.put("externals|from","date");
  TYPES.put("externals|to","date");
  TYPES.put("renewals|ends","date");
  OPTIONS.put("renewals|proposal",Set.of("RENEW","CDI","END"));
  TYPES.put("renewals|until","date");
  TYPES.put("probation|due","date");
  OPTIONS.put("probation|outcome",Set.of("CONFIRM","EXTEND","END"));
  OPTIONS.put("documents|class",Set.of("ID","DIP","CON","MED","DIS"));
  TYPES.put("documents|keep","date");
  OPTIONS.put("civil-changes|field",Set.of("family","marital"));
  OPTIONS.put("dependants|relation",Set.of("SPOUSE","CHILD","KIN"));
  TYPES.put("dependants|born","date");
  TYPES.put("permits|expires","date");
  TYPES.put("privileges|until","date");
  TYPES.put("temporary-privileges|until","date");
  TYPES.put("competencies|due","date");
  OPTIONS.put("premiums|kind",Set.of("NIGHT","WEEKEND","HOLIDAY"));
  TYPES.put("premiums|amount","number");
  TYPES.put("premiums|from","date");
  TYPES.put("callbacks|date","date");
  TYPES.put("callbacks|hours","number");
  TYPES.put("callbacks|allowance","number");
  TYPES.put("absences|date","date");
  OPTIONS.put("absences|kind",Set.of("LATE","ABS","ABANDON"));
  TYPES.put("time-off|hours","number");
  TYPES.put("time-off|date","date");
  TYPES.put("leave-plan|from","date");
  TYPES.put("leave-plan|to","date");
  TYPES.put("permissions|date","date");
  TYPES.put("payment-issues|amount","number");
  OPTIONS.put("payment-issues|kind",Set.of("FAILED","MISMATCH","CASH"));
  TYPES.put("journals|gross","number");
  TYPES.put("journals|social","number");
  TYPES.put("journals|net","number");
  OPTIONS.put("cnps-declarations|item",Set.of("PVID","PF","RP"));
  TYPES.put("cnps-declarations|amount","number");
  TYPES.put("cnps-declarations|due","date");
  OPTIONS.put("tax-declarations|item",Set.of("IRPP","CAC","CFC","FNE","RAV","TDL"));
  TYPES.put("tax-declarations|amount","number");
  TYPES.put("tax-declarations|due","date");
  TYPES.put("annual-returns|year","number");
  OPTIONS.put("annual-returns|kind",Set.of("DIPE","DSF","CERT","ONEFOP"));
  TYPES.put("annual-returns|count","number");
  OPTIONS.put("claims|kind",Set.of("FAMILY","MATERNITY","ACCIDENT","PENSION"));
  TYPES.put("medical-cover|amount","number");
  OPTIONS.put("attachments|kind",Set.of("COURT","UNION","OTHER"));
  TYPES.put("attachments|amount","number");
  OPTIONS.put("bonuses|kind",Set.of("13","PERF","LONG"));
  TYPES.put("bonuses|amount","number");
  TYPES.put("bonuses|date","date");
  TYPES.put("missions|from","date");
  TYPES.put("missions|to","date");
  TYPES.put("missions|perdiem","number");
  TYPES.put("missions|spent","number");
  OPTIONS.put("transport|shift",Set.of("A","N"));
  TYPES.put("meals|date","date");
  OPTIONS.put("meals|meal",Set.of("LUNCH","NIGHT"));
  TYPES.put("training-plan|people","number");
  TYPES.put("training-plan|cost","number");
  OPTIONS.put("mandatory|course",Set.of("FIRE","IPC","CPR"));
  TYPES.put("mandatory|due","date");
  TYPES.put("mandatory|valid","date");
  TYPES.put("bonds|amount","number");
  TYPES.put("bonds|years","number");
  TYPES.put("improvement-plans|until","date");
  TYPES.put("promotions|base","number");
  TYPES.put("promotions|from","date");
  OPTIONS.put("secondments|kind",Set.of("OUT","IN","MULTI"));
  TYPES.put("secondments|from","date");
  TYPES.put("secondments|to","date");
  TYPES.put("acting|from","date");
  TYPES.put("acting|to","date");
  OPTIONS.put("protected-reports|kind",Set.of("HAR","VIOL","ALERT"));
  OPTIONS.put("delegate-meetings|kind",Set.of("ELECT","MEET","INSPECT"));
  TYPES.put("delegate-meetings|date","date");
  OPTIONS.put("medical|kind",Set.of("HIRE","PERIOD","RETURN","HBV"));
  TYPES.put("medical|due","date");
  OPTIONS.put("medical|fitness",Set.of("FIT","RESTRICT","UNFIT"));
  TYPES.put("accidents|date","date");
  TYPES.put("exposures|date","date");
  OPTIONS.put("safety|kind",Set.of("HAZ","INC","PPE","COM"));
  TYPES.put("dosimetry|dose","number");
  OPTIONS.put("welfare|kind",Set.of("AWARD","BEREAVE","COUNSEL"));
  OPTIONS.put("revocations|why",Set.of("EXIT","SUSPEND","REVIEW"));
  TYPES.put("assets|qty","number");
  OPTIONS.put("redundancy|kind",Set.of("DISMISS","REDUND"));
  TYPES.put("retirement|date","date");
  OPTIONS.put("retirement|kind",Set.of("AGE","EARLY"));
  TYPES.put("deaths|date","date");
  TYPES.put("deaths|dues","number");
  OPTIONS.put("clearances|desk",Set.of("DEPT","IT","STORE","FIN","HR"));
  TYPES.put("exit-interviews|date","date");
  OPTIONS.put("exit-interviews|reason",Set.of("PAY","CAREER","PERSONAL","CONDITIONS"));
  OPTIONS.put("letters|kind",Set.of("EMP","SAL","WORK","CNPS","LEAVE","REF"));
  OPTIONS.put("reminders|kind",Set.of("LIC","CDD","PROB","PERMIT","TRAIN","MED","RET"));
  TYPES.put("reminders|due","date");
  OPTIONS.put("hr-rules|name",Set.of("REST","NOTICE","RETIRE","LICBLOCK","REMIND"));
  OPTIONS.put("data-requests|kind",Set.of("COPY","FIX","ACCESS","PURGE"));
  TYPES.put("audit-reviews|sample","number");
  OPTIONS.put("imports|kind",Set.of("STAFF","LEAVE","LOANS"));
  TYPES.put("imports|rows","number");
  TYPES.put("imports|errors","number");
  OPTIONS.put("sync-log|source",Set.of("GATE","WARD"));
 }
 private static final Set<String> NO_STAFF=Set.of("premiums","note","attachment","sync-log","vacancies","applications","establishment","workforce-plan","job-descriptions","adverts","interviews","preemployment","offers","externals","journals","cnps-declarations","tax-declarations","annual-returns","bonuses","training-plan","delegate-meetings","hr-rules","audit-reviews","imports");
 /** Kinds a member of staff may raise for themselves (POST /me/staff-records): the drawing gives them the "self" create. */
 static final Set<String> SELF_KINDS=Set.of("letters","data-requests","permissions","time-off","grievances","protected-reports","medical-cover","callbacks");
 /** Of these the person sees only what they sent themselves: a report that names them, or one entered for them, stays with who decides. */
 private static final Set<String> SENT_BY_ME=Set.of("permissions","time-off","grievances","protected-reports","medical-cover","callbacks");
 /** What the person who decides writes; the person who asks cannot fill it in. */
 private static final Set<String> ANSWERS=Set.of("answer","outcome");
 private static final int MAX_VALUE=2000;
 /** Occupational-health kinds (V530): read, recorded and stepped only with m24:confidential_read (the health service);
  *  never returned on a general list. PostgreSQL enforces the same through a restrictive policy on medicuria.hr_conf. */
 static final Set<String> CONFIDENTIAL=Set.of("medical","exposures","dosimetry");
 /** Personal matters of a colleague: read by Human Resources and by m24:staff_private_read, refused to a plain staff_read and left out of its general list. */
 static final Set<String> PRIVATE=Set.of("note","attachment","documents","fam","edu","past","civil-changes","dependants","permits","probation","appraisals",
  "improvement-plans","discipline","grievances","protected-reports","data-requests","letters","exit-interviews","redundancy","retirement","welfare","housing",
  "claims","accidents","applications","interviews","preemployment","offers");
 /** What a colleague earns, owes or is paid: payroll, Human Resources, the director and the person. */
 static final Set<String> PAY=Set.of("promotions","premiums","bonuses","attachments","bonds","payment-issues","journals","cnps-registration","cnps-declarations","tax-declarations",
  "annual-returns","medical-cover","deaths");
 /** Inputs a step may carry but does not require (the drawing's optional late fields). */
 private static final Map<String,Set<String>> OPTIONAL_INPUTS=Map.of("medical|record",Set.of("clinical"),
  // The main reason and the notes of an exit interview are written when it is recorded; without this the step was refused.
  "exit-interviews|done",Set.of("reason","notes"));
 /** V530 kinds a member of staff raises for themselves through POST /me/staff-records (the drawing's "self" create). */
 static final Set<String> HEALTH_SELF_KINDS=Set.of("missions","accidents","exposures","safety");
 /** Steps the person a record is about takes themselves (POST /me/staff-records/{id}/steps): kind|action. */
 static final Set<String> SELF_STEPS=Set.of("missions|claim","appraisals|selfSend","appraisals|ack","appraisals|appeal","discipline|reply","discipline|appeal",
  "absences|explain","assets|ack");
 /** Own steps that are nothing without the words of the person. */
 private static final Set<String> SELF_WORDS=Set.of("selfSend","reply","appeal");
 // A confidential kind needs confidential_read, or staff_read when the facility lets HR see occupational health
 // (hr_occupational_health_visible_to_hr, checked in the scoped transaction by confidentialRead below).
 private static void guard(Actor a,String kind){if(CONFIDENTIAL.contains(kind)&&!a.has(Perm.STAFF_READ)&&!onlyExposures(a,List.of(kind)))a.require(Perm.CONFIDENTIAL_READ);}
 private static final String EXPOSURES="exposures";
 /** A person with the narrow right of the medical director who asks for blood exposure reports and nothing else. */
 private static boolean onlyExposures(Actor a,Collection<String> kinds){return a.has(Perm.EXPOSURE_TREAT)&&kinds.equals(List.of(EXPOSURES));}
 /** May take the drawn steps of a confidential kind: the health service, and for blood exposures the job the hospital chose. Inside the scope. */
 private boolean treats(Actor a,String kind){return a.has(Perm.CONFIDENTIAL_READ)||kind.equals(EXPOSURES)&&DecisionRules.treatsExposures(db,a);}
 /** Recording or stepping occupational-health entries stays with confidential_read: the HR visibility setting opens reading only. */
 private static void writeGuard(Actor a,String kind){if(CONFIDENTIAL.contains(kind))a.require(Perm.CONFIDENTIAL_READ);}
 /** Inside the scope: refuses a confidential read the facility does not allow, and audits every one that is allowed. */
 private void confidentialRead(Actor a,Collection<String> kinds,UUID staff){
  List<String> conf=kinds.stream().filter(CONFIDENTIAL::contains).sorted().toList();
  if(conf.isEmpty())return;
  if(!db.confidentialAllowed(a)&&!(conf.equals(List.of(EXPOSURES))&&DecisionRules.treatsExposures(db,a)))throw new Violation("permission_denied");
  db.audit(a,UUID.randomUUID(),"STAFFRECORD",staff!=null?staff:a.id(),"READ_CONFIDENTIAL",null,"READ",1,m("kinds",String.join(",",conf)));
 }
 private final Db db;
 public StaffRecordService(Db db){this.db=db;}

 private static Spec spec(String kind){Spec s=kind==null?null:SPECS.get(kind);if(s==null)throw new Violation("invalid_kind");return s;}
 /** Keeps the filled fields of this kind. An unknown field or a wrong value is refused by name, never dropped silently. */
 private static Map<String,String> clean(Spec s,Map<String,String> in,Set<String> allowed){
  Map<String,String> out=new TreeMap<>();
  if(in!=null)for(var e:in.entrySet()){
   if(e.getValue()==null||e.getValue().isBlank())continue;
   if(!allowed.contains(e.getKey()))throw new Violation("invalid_field",List.of(e.getKey()));
   String v=e.getValue().strip();if(v.length()>MAX_VALUE)throw new Violation("invalid_field",List.of(e.getKey()));
   if(!valid(s.kind()+"|"+e.getKey(),v))throw new Violation("invalid_field",List.of(e.getKey()));
   out.put(e.getKey(),v);
  }
  return out;
 }

 /** Checks a value against its drawn type or list of options. A field without either is free text. */
 static boolean valid(String key,String v){
 String t=TYPES.get(key);
  if("date".equals(t)){try{java.time.LocalDate.parse(v);}catch(java.time.DateTimeException e){return false;}return true;}
  if("number".equals(t))return v.matches("\\d{1,13}(\\.\\d{1,4})?");
  Set<String> o=OPTIONS.get(key);return o==null||o.contains(v);
 }
 /** Adds a record in the first step of its kind. Some kinds need more than m24:staff_manage (writeGuard). */
 public Reply create(Actor a,UUID cmd,RecordRequest r){
  a.require(Perm.STAFF_MANAGE);
  Spec s=spec(r.kind());
  if(r.staffId()==null&&!NO_STAFF.contains(s.kind()))throw new Violation("invalid_field",List.of("staffId"));
  Set<String> allowed=new HashSet<>(s.fields());if(s.kind().equals("note")||s.kind().equals("attachment"))allowed.add("on");
  Map<String,String> f=clean(s,r.fields(),allowed);
  List<String> missing=s.required().stream().filter(k->!f.containsKey(k)).sorted().toList();
  if(!missing.isEmpty())throw new Violation("invalid_field",missing);
  writeGuard(a,s.kind());
  if(s.kind().equals("dosimetry")&&!f.get("dose").matches("\\d{1,4}(\\.\\d{1,3})?"))throw new Violation("invalid_field",List.of("dose"));
  return db.command(a,cmd,"STAFF_RECORD|"+s.kind(),r,()->{
   if(r.staffId()!=null&&db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=?",r.staffId()).isEmpty())throw new Violation("not_found");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_records(id,cell_id,facility_id,kind,staff_id,status,fields,requested_by,version) VALUES (?,?,?,?,?,?,?::jsonb,?,1)",
    id,a.cell(),a.facility(),s.kind(),r.staffId(),s.start(),db.encode(f),a.id());
   db.audit(a,cmd,"STAFFRECORD",id,"CREATE",null,s.start(),1,m("kind",s.kind()));
   askNext(a,cmd,s,id,s.start());
   return new Reply(201,one(id));
  });
 }

 /** One drawn step (approve, reject, confirm, evaluate...). The person who recorded the entry never takes a step on it. */
 public Reply step(Actor a,UUID cmd,UUID id,StepRequest r){
  if(!a.has(Perm.RECRUITMENT_DECIDE)&&!a.has(Perm.PAYROLL_PREPARE)&&!a.has(Perm.EXPOSURE_TREAT))a.require(Perm.STAFF_APPROVE);
  return db.command(a,cmd,"STAFF_RECORD_STEP|"+id,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT * FROM medicuria_hr.staff_records WHERE id=? FOR UPDATE",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   if(((Number)x.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   Spec s=spec((String)x.get("kind"));
   // Whoever raised a record takes no step on it; only the mission claim is theirs (the database says the same, V530).
   if(a.id().equals(x.get("requestedBy"))&&!(s.kind()+"|"+r.action()).equals("missions|claim"))throw new Violation("decider_must_be_independent");
   // Nobody decides a record about themselves: refuse when the caller is the staff member the record is about (self steps excepted).
   if(x.get("staffId")!=null&&!SELF_STEPS.contains(s.kind()+"|"+r.action())&&!db.rows("SELECT 1 FROM medicuria_hr.staff WHERE id=? AND user_ref=?",x.get("staffId"),a.id()).isEmpty())throw new Violation("decider_must_be_independent");
   if(CONFIDENTIAL.contains(s.kind())&&!treats(a,s.kind()))throw new Violation("permission_denied");
   if(DecisionRules.recruitmentStep(s.kind(),r.action()))DecisionRules.requireRecruitment(db,a);
   else if(!takesStep(a,s.kind(),r.action())&&!(s.kind().equals(EXPOSURES)&&treats(a,EXPOSURES)))throw new Violation("permission_denied");
   String from=(String)x.get("status");
   Step st=s.steps().stream().filter(p->p.action().equals(r.action())&&p.from().contains(from)).findFirst().orElseThrow(()->new Violation("invalid_transition"));
   Set<String> takes=new HashSet<>(st.inputs());takes.addAll(OPTIONAL_INPUTS.getOrDefault(s.kind()+"|"+st.action(),Set.of()));
   Map<String,String> add=clean(s,r.fields(),takes);
   List<String> missing=st.inputs().stream().filter(k->!add.containsKey(k)).sorted().toList();
   if(!missing.isEmpty())throw new Violation("invalid_field",missing);
   @SuppressWarnings("unchecked") Map<String,Object> old=(Map<String,Object>)x.get("fields");
   Map<String,Object> merged=new TreeMap<>(old);
   for(var e:add.entrySet()){
    // a value already recorded is never changed: a renewal or later step adds a dated key instead
    String k=merged.containsKey(e.getKey())?e.getKey()+"@"+(((Number)x.get("version")).longValue()+1):e.getKey();
    merged.put(k,e.getValue());
   }
   String note=r.note()==null||r.note().isBlank()?null:r.note().strip();
   if(note!=null&&note.length()>300)throw new Violation("invalid_field",List.of("note"));
   db.jdbc.update("UPDATE medicuria_hr.staff_records SET status=?,fields=?::jsonb,last_actor=?,last_action=?,last_note=?,last_at=clock_timestamp(),version=version+1 WHERE id=?",
    st.to(),db.encode(merged),a.id(),st.action(),note,id);
   db.audit(a,cmd,"STAFFRECORD",id,st.action().toUpperCase(Locale.ROOT),from,st.to(),r.expectedVersion()+1,m("kind",s.kind()));
   if(DecisionNotices.RECORDS.containsKey(s.kind())&&Set.of("approve","reject").contains(st.action()))
    DecisionNotices.tell(db,a,cmd,DecisionNotices.RECORDS.get(s.kind()),st.action().equals("approve"),"/workforce/hr/list/"+s.kind()+"/"+id,x.get("requestedBy"));
   askNext(a,cmd,s,id,st.to());
   return new Reply(200,one(id));
  });
 }
 /** Tells whoever takes the next decision on a recruitment request that it waits; the staffing plan first goes to the finance check. */
 private void askNext(Actor a,UUID cmd,Spec s,UUID id,String status){
  DecisionNotices.Matter what=DecisionNotices.RECORDS.get(s.kind());
  if(what==null)return;
  Collection<DecisionNotices.Job> jobs=s.steps().stream().anyMatch(p->p.action().equals("approve")&&p.from().contains(status))?DecisionRules.recruitmentJobs(db)
   :s.steps().stream().anyMatch(p->p.action().equals("fin")&&p.from().contains(status))?List.of(DecisionNotices.Job.PAYROLL,DecisionNotices.Job.HR):List.of();
  DecisionNotices.ask(db,a,cmd,what,id,"/workforce/hr/list/"+s.kind()+"/"+id,jobs,DecisionNotices.RECRUITMENT);
 }
 /** A step that is no recruitment decision needs m24:staff_approve; the finance check of the staffing plan is also payroll's, as drawn. */
 private static boolean takesStep(Actor a,String kind,String action){
  return a.has(Perm.STAFF_APPROVE)||a.has(Perm.PAYROLL_PREPARE)&&kind.equals("workforce-plan")&&action.equals("fin");
 }
 /**
  * Adds "may" to each row: the steps the reader can take on it now, by the same rules as step(). The screen shows only those buttons.
  * "own" is true on a record about the reader; its steps are then those of stepMine().
  */
 private void addMay(Actor a,List<Map<String,Object>> rows){
  Set<String> self=new HashSet<>();
  for(var o:db.rows("SELECT id FROM medicuria_hr.self_staff()"))self.add(String.valueOf(o.get("id")));
  boolean recruitment=DecisionRules.decidesRecruitment(db,a);
  for(var x:rows){
   String kind=(String)x.get("kind");Spec s=SPECS.get(kind);
   boolean about=x.get("staffId")!=null&&self.contains(x.get("staffId").toString()),raised=a.id().equals(x.get("requestedBy"));
   x.put("own",about);
   if(about)x.put("may",s==null||!a.has(Perm.SELF_PROFILE)?List.of():s.steps().stream()
    .filter(p->p.from().contains(x.get("status"))&&SELF_STEPS.contains(kind+"|"+p.action())&&(!raised||p.action().equals("claim"))).map(Step::action).toList());
   else x.put("may",s==null||raised||CONFIDENTIAL.contains(kind)&&!treats(a,kind)?List.of():s.steps().stream()
    .filter(p->p.from().contains(x.get("status"))&&(DecisionRules.recruitmentStep(kind,p.action())?recruitment:takesStep(a,kind,p.action())||kind.equals(EXPOSURES)&&treats(a,kind))).map(Step::action).toList());
  }
 }

 /** A request a person raises for themselves (letter, data access): the staff member is the caller's own linked record,
  *  never one given in the body. The steps are then taken by someone else, as for every record. */
 public Reply createMine(Actor a,UUID cmd,RecordRequest r){
  a.require(Perm.SELF_PROFILE);
  Spec s=spec(r==null?null:r.kind());
  if(!SELF_KINDS.contains(s.kind())&&!HEALTH_SELF_KINDS.contains(s.kind()))throw new Violation("invalid_kind");
  Set<String> mine=new HashSet<>(s.fields());mine.removeAll(ANSWERS);
  Map<String,String> f=clean(s,r.fields(),mine);
  List<String> missing=s.required().stream().filter(k->!f.containsKey(k)).sorted().toList();
  if(!missing.isEmpty())throw new Violation("invalid_field",missing);
  return db.command(a,cmd,"STAFF_RECORD_SELF|"+s.kind(),r,()->{
   List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
   if(own.isEmpty())throw new Violation("staff_record_not_linked");
   UUID staff=UUID.fromString(String.valueOf(own.getFirst().get("id")));
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO medicuria_hr.staff_records(id,cell_id,facility_id,kind,staff_id,status,fields,requested_by,version) VALUES (?,?,?,?,?,?,?::jsonb,?,1)",
    id,a.cell(),a.facility(),s.kind(),staff,s.start(),db.encode(f),a.id());
   db.audit(a,cmd,"STAFFRECORD",id,"CREATE_SELF",null,s.start(),1,m("kind",s.kind()));
   // A blood exposure is urgent (medicine within hours): the job the hospital chose hears of it at once.
   if(s.kind().equals(EXPOSURES))DecisionNotices.ask(db,a,cmd,DecisionNotices.EXPOSURE,id,"/workforce/hr/list/exposures/"+id,DecisionRules.exposureJobs(db));
   return new Reply(201,one(id));
  });
 }
 /** The caller's own records of the self kinds (letters, data requests), their health records and, read-only, their training history (2-doctor profile). */
 public Map<String,Object> listMine(Actor a){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   List<Map<String,Object>> own=db.rows("SELECT id FROM medicuria_hr.self_staff()");
   if(own.isEmpty())return db.pageOf(List.of(),0,100,0);
   List<Map<String,Object>> items=db.rows(SELECT+" FROM medicuria_hr.staff_records r LEFT JOIN medicuria_hr.staff s ON s.id=r.staff_id LEFT JOIN medicuria_hr.departments d ON d.id=s.department_id WHERE r.staff_id=? AND r.kind = ANY(?) AND (r.requested_by=? OR NOT (r.kind = ANY(?))) ORDER BY r.created_at DESC,r.id LIMIT 100",
    UUID.fromString(String.valueOf(own.getFirst().get("id"))),mineKinds(),a.id(),SENT_BY_ME.toArray(new String[0]));
   return db.pageOf(items,0,100,items.size());
  });
 }

 private static String[] mineKinds(){Set<String> k=new TreeSet<>(SELF_KINDS);k.addAll(HEALTH_SELF_KINDS);k.add("medical");k.add("dosimetry");k.add("training");return k.toArray(new String[0]);}
 /** A step the person takes on their own record: a claim, an answer, an acknowledgement or an appeal. Decisions stay with someone else. */
 public Reply stepMine(Actor a,UUID cmd,UUID id,StepRequest r){
  a.require(Perm.SELF_PROFILE);
  return db.command(a,cmd,"STAFF_RECORD_SELF_STEP|"+id,r,()->{
   List<Map<String,Object>> rows=db.rows("SELECT r.* FROM medicuria_hr.staff_records r WHERE r.id=? AND r.staff_id IN (SELECT id FROM medicuria_hr.self_staff()) FOR UPDATE OF r",id);
   if(rows.isEmpty())throw new Violation("not_found");
   Map<String,Object> x=rows.getFirst();
   Spec s=spec((String)x.get("kind"));
   if(r==null||!SELF_STEPS.contains(s.kind()+"|"+r.action()))throw new Violation("invalid_transition");
   if(((Number)x.get("version")).longValue()!=r.expectedVersion())throw new Violation("stale_version");
   String from=(String)x.get("status");
   Step st=s.steps().stream().filter(p->p.action().equals(r.action())&&p.from().contains(from)).findFirst().orElseThrow(()->new Violation("invalid_transition"));
   // Whoever raised a record cannot also answer it; only the mission claim is theirs (the database says the same, V530).
   if(a.id().equals(x.get("requestedBy"))&&!st.action().equals("claim"))throw new Violation("decider_must_be_independent");
   String note=r.note()==null||r.note().isBlank()?null:r.note().strip();
   if(note==null?SELF_WORDS.contains(st.action()):note.length()>300)throw new Violation("invalid_field",List.of("note"));
   Map<String,String> add=clean(s,r.fields(),st.inputs());
   List<String> missing=st.inputs().stream().filter(k->!add.containsKey(k)).sorted().toList();
   if(!missing.isEmpty())throw new Violation("invalid_field",missing);
   @SuppressWarnings("unchecked") Map<String,Object> merged=new TreeMap<>((Map<String,Object>)x.get("fields"));
   for(var e:add.entrySet())merged.put(merged.containsKey(e.getKey())?e.getKey()+"@"+(((Number)x.get("version")).longValue()+1):e.getKey(),e.getValue());
   db.jdbc.update("UPDATE medicuria_hr.staff_records SET status=?,fields=?::jsonb,last_actor=?,last_action=?,last_note=?,last_at=clock_timestamp(),version=version+1 WHERE id=?",
    st.to(),db.encode(merged),a.id(),st.action(),note,id);
   db.audit(a,cmd,"STAFFRECORD",id,st.action().toUpperCase(Locale.ROOT)+"_SELF",from,st.to(),r.expectedVersion()+1,m("kind",s.kind()));
   return new Reply(200,one(id));
  });
 }
 /** HR's fitness-only view of medical visits (staff_read): visit kind, due date, status and fitness, never the clinical note. */
 public Map<String,Object> fitness(Actor a,UUID staff){
  a.require(Perm.STAFF_READ);
  return db.scoped(a,()->{
   List<Map<String,Object>> items=db.rows("SELECT * FROM medicuria_hr.medical_fitness(?)",staff);
   return db.pageOf(items,0,500,items.size());
  });
 }
 /**
  * One page of records. Private and pay kinds are refused to those without the right, left out of a list without a kind, and reading them for
  * somebody else is audited.
  */
 public Map<String,Object> list(Actor a,String kind,UUID staff,String status,int page,int size){
  if(page<0||size<1||size>100)throw new Violation("invalid_pagination");
  List<String> kinds=kind==null||kind.isBlank()?List.of():Arrays.stream(kind.split(",")).map(String::trim).filter(k->!k.isEmpty()).toList();
  if(!onlyExposures(a,kinds))a.require(Perm.STAFF_READ);
  for(String k:kinds){spec(k);guard(a,k);}
  return db.scoped(a,()->{
   confidentialRead(a,kinds,staff);
   String seen=String.join(",",kinds.stream().filter(k->PRIVATE.contains(k)||PAY.contains(k)).sorted().toList());
   boolean own=staff!=null&&db.ownRecord(staff);
   // The person reads their own records, except the notes and protected reports Human Resources keeps.
   if(!a.readsPrivate()&&kinds.stream().anyMatch(PRIVATE::contains)&&(!own||kinds.contains("note")||kinds.contains("protected-reports")))throw new Violation("permission_denied");
   if(!a.readsPay()&&!own&&kinds.stream().anyMatch(PAY::contains))throw new Violation("permission_denied");
   if(kinds.isEmpty()?a.readsPrivate()&&!own:!seen.isEmpty()&&!own)db.auditPrivateRead(a,staff,kinds.isEmpty()?"records":seen);
   List<Object> args=new ArrayList<>();StringBuilder w=new StringBuilder(" WHERE true");
   if(!kinds.isEmpty()){w.append(" AND r.kind = ANY(?)");args.add(kinds.toArray(new String[0]));}
   // occupational-health entries never appear on a general (unfiltered) list, even for the health service
   else{Set<String> hidden=new TreeSet<>(CONFIDENTIAL);if(!a.readsPrivate())hidden.addAll(PRIVATE);if(!a.readsPay())hidden.addAll(PAY);w.append(" AND NOT (r.kind = ANY(?))");args.add(hidden.toArray(new String[0]));}
   if(staff!=null){w.append(" AND r.staff_id=?");args.add(staff);}
   if(status!=null){w.append(" AND r.status=?");args.add(status);}
   String f=" FROM medicuria_hr.staff_records r LEFT JOIN medicuria_hr.staff s ON s.id=r.staff_id LEFT JOIN medicuria_hr.departments d ON d.id=s.department_id";
   long total=db.jdbc.queryForObject("SELECT count(*)"+f+w,Long.class,args.toArray());
   args.add(size);args.add((long)page*size);
   List<Map<String,Object>> rows=db.rows(SELECT+f+w+" ORDER BY r.created_at DESC,r.id LIMIT ? OFFSET ?",args.toArray());
   addMay(a,rows);
   return db.pageOf(rows,page,size,total);
  });
 }
 /** One record by its id, for a link or a notice: the same rights, masking and audit as the list of its kind. The person also opens their own. */
 public Map<String,Object> get(Actor a,UUID id){
  a.require(Perm.SELF_PROFILE);
  return db.scoped(a,()->{
   Map<String,Object> x=one(id);
   String kind=(String)x.get("kind");UUID staff=(UUID)x.get("staffId");
   boolean own=staff!=null&&db.ownRecord(staff);
   if(own&&Arrays.asList(mineKinds()).contains(kind)&&(!SENT_BY_ME.contains(kind)||a.id().equals(x.get("requestedBy")))){addMay(a,List.of(x));return x;}
   if(!onlyExposures(a,List.of(kind)))a.require(Perm.STAFF_READ);
   guard(a,kind);confidentialRead(a,List.of(kind),staff);
   if(PRIVATE.contains(kind)){if(!a.readsPrivate()&&(!own||kind.equals("note")||kind.equals("protected-reports")))throw new Violation("permission_denied");}
   if(PAY.contains(kind)&&!a.readsPay()&&!own)throw new Violation("permission_denied");
   if(!own&&(PRIVATE.contains(kind)||PAY.contains(kind)))db.auditPrivateRead(a,staff,kind);
   addMay(a,List.of(x));
   return x;
  });
 }
 private static final String SELECT="SELECT r.id,r.kind,r.staff_id,r.status,r.fields,r.requested_by,r.last_actor,r.last_action,r.last_note,r.last_at,r.version,r.created_at,"+
  "s.staff_number,s.given_name,s.family_name,d.code AS department_code";
 private Map<String,Object> one(UUID id){
  return db.one(SELECT+" FROM medicuria_hr.staff_records r LEFT JOIN medicuria_hr.staff s ON s.id=r.staff_id LEFT JOIN medicuria_hr.departments d ON d.id=s.department_id WHERE r.id=?",id);
 }
}
