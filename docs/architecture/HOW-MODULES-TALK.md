# How the modules talk to each other

What one department records must reach the next one. This page says, chain by chain, what leaves, who receives it, how fast, and what happens when it fails. Read from the code on 24 December 2026; the times are the shipped values, not measurements. A chain that does not work yet is under "Not connected yet", not in the tables.

## The five ways

| Way | How it works | When it fails |
|---|---|---|
| Same database | Both modules belong to one service and one save covers both | Nothing is saved, and the person is told |
| Outbox | The message is a row saved with the work itself; a relay carries it to the other service | It is tried again, less and less often. A message refused 10 times is given up and shown on the Links page |
| Reading | The receiver asks for what is new every few seconds and stores it once | The next round asks again and looks back a little |
| Live question | One service asks another at the moment the answer is needed | The page says what could not be read, or a hospital setting decides whether work goes on |
| Page refresh | An open list reads itself again every 30 seconds unless the table says otherwise | The last list stays and the page goes on asking |

Two rules hold everywhere. A repeated message makes no duplicate. "Could not be read" is never shown as "none".

A third rule is the target and is not reached yet: a module never uses the tables or inner code of another one. On 28 December 2026, `registers/module-boundaries-baseline.json` still lists 239 breaches: 139 where a module uses another module's tables, 97 where it uses its inner code, and 3 database rights across services. The automatic check refuses a new one, so the list can only get shorter.

## Laboratory

| What leaves | Who receives | How fast | When it fails |
|---|---|---|---|
| Doctor's order, or its cancellation | Laboratory lists, ward samples | At once | Nothing is saved |
| Order returned, sample rejected | Ordering doctor | Seconds | Tried again; then on the Links page |
| Result ready or corrected | Ordering and responsible doctor, nurses on duty at the present bed | Seconds | Tried again |
| Critical value | The doctors who follow the patient | Seconds | Tried until somebody acknowledges it |
| Critical value nobody acknowledged | Doctors on duty, or the role the hospital chose | After 30 minutes (setting) | The next round, one minute later |

## Imaging and blood

| What leaves | Who receives | How fast | When it fails |
|---|---|---|---|
| Imaging request or cancellation | Imaging lists | At once | Nothing is saved |
| Imaging request | Worklist of the machine | By a worker | Tried again; a cancelled request is withdrawn |
| Critical finding | Ordering and responsible doctor | Seconds | Tried until acknowledged |
| Report verified or changed | Doctors and nurses on duty at the present bed | Seconds | Tried again |
| Blood request | Blood bank; an urgent one also sends a message | At once | Nothing is saved |
| Blood request refused | Requesting doctor | Seconds | The request stays; the missing message is in the log |

## Medicines

| What leaves | Who receives | How fast | When it fails |
|---|---|---|---|
| Prescription, change, hold, stop | Pharmacy queue | 5 to 20 seconds, stops first | Tried for ever when the pharmacy cannot be reached. A refused order is on the "Not received" list and is repaired by a person |
| Prescription | Medicine round of the nurse | At once | Nothing is saved |
| Dose not given, concern, side effect | Doctor on duty or prescriber | Seconds | Tried for ever |
| Question of the pharmacist | Prescriber | Seconds | 10 tries, then the Links page |
| Allergy | Prescriptions in force are checked again | At once | What cannot be checked stays "to reassess" |
| Allergy | Pharmacy asks for it before releasing | At once | "Could not be read", never "none" |

## Ward, triage and theatre

| What leaves | Who receives | How fast | When it fails |
|---|---|---|---|
| Vital sign past a critical limit | Responsible doctor, or doctors on duty | Seconds, with reminders | Tried for ever |
| Triage escalation or emergency arrival | Doctors on duty, urgent jobs | Seconds | Tried again |
| Reassessment due | Triage nurses, unless the patient was seen | On time | Tried again |
| Nursing task due | The nurse named on it | Lead time is a setting | The next round. The Links page shows when each timer last ran |
| Case for theatre, ward ready | Theatre team | Seconds | Tried again |
| Change of bed or ward | Bed board, nurses' patients, result messages | At once | Nothing is saved |
| End of stay or death | Medicines, visit and bed | At once, in one save | Nothing is saved |

## Kitchen

| What leaves | Who receives | How fast | When it fails |
|---|---|---|---|
| Allergies, bed, ward, diet, corrected name | Kitchen | Seconds, newest first | Tried for ever, at most 5 minutes apart. Without a confirmed allergy list the kitchen holds the tray and says so |

## Patient record

| What leaves | Who receives | How fast | When it fails |
|---|---|---|---|
| Two records joined | Allergies and safety marks | At once | Nothing is saved |
| Two records joined, or separated again | Health programmes | Seconds | Tried again |
| Death, or a corrected death | Appointments and patient portal | About 5 seconds | Tried again, then the management is told |
| Referral reminder, ambulance request | Staff messages, transport | Up to 1 minute | An outage does not count. Refused 8 times: given up, shown on the case, and the management is told once |

## Money

| What leaves | Who receives | How fast | When it fails |
|---|---|---|---|
| Visit, test, imaging, medicine, stay | Billing reads them | 10 to 60 seconds | The next round. After 15 minutes the management is told once |
| Service cancelled | Billing: unpaid is taken off, paid goes on the cashier's list | 10 to 60 seconds | The next round |
| "Is it paid?" | Laboratory, imaging, pharmacy, discharge ask billing | At once | A hospital setting decides; by default care goes on and this is recorded |
| Charges of the visit | Insurance claim | When it is prepared | The person tries again |
| Goods received | Stock count and average cost | At once | Nothing is saved |

## Staff and access

| What leaves | Who receives | How fast | When it fails |
|---|---|---|---|
| Person leaves, is suspended or returns | Sign-in closes or opens the account | 15 seconds, at the chosen hour | Tried for ever; the staff file says "not closed yet" |
| Jobs and rights | Operations keeps a numbered copy | 15 seconds | Tried again; the health check reports it after 2 minutes |
| Published roster | Appointments, messages, ward | Up to 60 seconds | If it cannot be read, everybody with the job gets the message |
| Request and its decision | The person who decides, the person who asked | 15 seconds | Tried again for 7 days |
| Hospital name, address and seal | Pages and printed papers | The next page or print | A neutral name is used |

## Messages, activity log and statistics

| What leaves | Who receives | How fast | When it fails |
|---|---|---|---|
| Staff message | Bell of the person | 10 seconds | Up to 20 tries, then it goes to another person and to the messages page |
| Message not answered | The next person | 1 minute after the limit | The next round |
| Activity records of every service | Activity log, in strict order | 5 to 60 seconds | Never skipped: that source waits. After 15 minutes the management is told |
| Number, kind and time of events | Statistics | 30 seconds | The next round |

## Who notices when a link stops

| What stopped | Where it is seen |
|---|---|
| A message was given up, or waits too long | Links page, and one message a day to the management. It leaves the list when it is sent again, or when somebody writes how the department was told another way |
| A small worker hangs | Its health check, and the server watch, which names what stops for the hospital |
| A timer no longer runs | Links page, "Automatic reminders", with the last run |
| The staff messages themselves | Administrator pages: "Messages have not been delivered since ...". A message could not report this |

"Too long" is one setting for every link: 15 minutes as shipped.

## Not connected yet

| Chain | Today |
|---|---|
| Laboratory results to the health programmes | Off until the connection is set; the Links page says "not connected" |
| Insurance claims to the health programmes | Off until the connection is set |
| Queue calls by SMS | Off until the hospital has a sender |
| Appointments booked, moved or cancelled, to the patient | No sender runs |
| Billing events to programs outside the hospital | No receiver is set as shipped |
| Use in laboratory, theatre and imaging, to the hospital stores | Recorded by hand |
| Offline entries, to the department | Accepted, then confirmed by a person |

## When you change a chain

Change the contract first. Save the message in the same transaction as the work. Give every message a number that stays the same when it is repeated. Say what happens after the last try, and who is told. Then correct this page in the same change.
