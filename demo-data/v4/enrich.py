"""Extend the existing hospital fixture with linked domain detail; no production writes."""
from datetime import datetime, timedelta, date
from clinical_content import PROFILES


def enrich(data, index, add, clock, at, shift, practitioner, depts):
    names = {value: key for key, value in depts.items()}
    for number, note in enumerate(data['consultations']):
        encounter = index[note['encounter_id']][1]
        patient = index[encounter['patient_id']][1]
        department = names[encounter['department_id']]
        concern, assessment, fields = PROFILES[department]
        duration = 1+(number*7)%28
        history = ['intermittent symptoms', 'symptoms affecting usual activities', 'improvement since earlier review',
                   'persistent symptoms since initial assessment', 'new concern after a symptom-free interval'][number%5]
        note['subjective'] = (f"SYNTHETIC {patient['name']} ({patient['mrn']}), {department}: {concern}; "
            f"{history} for {duration} days. History recorded in {patient['language']}; "
            f"encounter reference {encounter['id']}. This is a fictional chart.")
        note['assessment'] = f"SYNTHETIC provisional assessment: {assessment}. Findings require qualified review; no clinical diagnosis is certified."
        if note['status'] != 'amended':
            note['plan'] = f"Synthetic {department} plan: review the recorded specialty observations, reconcile outstanding orders, and arrange follow-up in {7+(number%4)*7} days. Workflow demonstration only."
        # Explicit coverage assignments, not implicit staff credentials.
        employee = index[note['practitioner_id']][1]['employee_id']
        if not any(a['employee_id']==employee and a['department_id']==encounter['department_id'] for a in data['department_assignments']):
            add('department_assignments', employee_id=employee, department_id=encounter['department_id'], assignment_role='synthetic_cross_cover_no_credential')
    for diagnosis in data['diagnoses']:
        encounter = index[diagnosis['encounter_id']][1]
        dept = names[encounter['department_id']]
        diagnosis.update(description=PROFILES[dept][1], code_system='urn:medicuria:synthetic:diagnosis:v1',
                         code='DEMO-'+str(list(depts).index(dept)+1).zfill(3))
    for number, episode in enumerate(data['specialty_episodes']):
        encounter = index[episode['encounter_id']][1]
        concern, assessment, fields = PROFILES[names[episode['department_id']]]
        notes = [n for n in data['consultations'] if n['encounter_id']==encounter['id']]
        status = 'draft' if notes and all(n['status']=='draft' for n in notes) else 'final'
        episode['summary'] = f"SYNTHETIC {names[episode['department_id']]}: {concern}; {assessment}; structured findings linked below."
        assessed = shift(episode['started_at'], 10)
        identifier = add('specialty_assessments', episode_id=episode['id'], encounter_id=encounter['id'], department_id=episode['department_id'],
            practitioner_id=encounter['practitioner_id'], status=status, complaint=concern, assessment=assessment,
            reviewed_at=assessed, schema_version='synthetic-v1-not-approved-clinical-form')
        for field_number, definition in enumerate(fields.split(';')):
            code, unit, options = definition.split('|')
            value = options.split(',')[(number+field_number)%len(options.split(','))]
            try: numeric = float(value) if unit else None
            except ValueError: numeric = None
            add('specialty_observations', assessment_id=identifier, field_code=code, value_numeric=numeric,
                value_text=value if numeric is None else None, unit=unit or None, observed_at=assessed)
    # The generic earlier laboratory placeholders must respect the actual diagnostic department.
    laboratory_profiles = {
        'Phlebotomy': ('Collection integrity review','Collection integrity',None,'Label and container checked (synthetic)','qualitative','blood'),
        'Clinical Chemistry': ('Glucose assay','Glucose',5.2,None,'mmol/L','blood'),
        'Microbiology': ('Microscopy review','Microscopy',None,'No organisms seen in this fictional specimen','qualitative','urine'),
        'Hematology Laboratory': ('Full blood count','Haemoglobin',12.4,None,'g/dL','blood'),
        'Histopathology': ('Tissue examination','Tissue description',None,'Fictional microscopic description; not a clinical interpretation','qualitative','tissue'),
        'Blood Bank': ('Blood group review','Blood group',None,'Synthetic group review; not crossmatch clearance','qualitative','blood'),
        'Molecular Diagnostics': ('Synthetic molecular assay','Assay finding',None,'Not detected (synthetic)','qualitative','swab'),
        'Specimen Reception': ('Specimen acceptance review','Acceptance',None,'Container accepted (synthetic)','qualitative','blood'),
    }
    for order in data['lab_orders']:
        if order['test_name']=='Full blood count': order['department_id']=depts['Hematology Laboratory']
        if not order['test_name'].startswith('Synthetic '): continue
        test, analyte, numeric, text, unit, specimen_type = laboratory_profiles[names[order['department_id']]]
        order['test_name']=test
        for specimen in data['specimens']:
            if specimen['lab_order_id']==order['id']: specimen['specimen_type']=specimen_type
        for result in data['lab_results']:
            if result['lab_order_id']==order['id']:
                result.update(analyte=analyte,value_numeric=numeric,value_text=text,unit=unit)
    # Procurement: order -> accepted/rejected quantities -> lot receipt -> invoice -> payment -> ledger.
    received_number = 0
    for number, po in enumerate(data['purchase_orders']):
        if po['status'] not in ('partially_received','received'): continue
        accepted_total = 40 if po['status']=='partially_received' else po['quantity']
        quantity_parts = [20,20] if accepted_total==40 else [60,40]
        batch = add('stock_batches',stock_item_id=po['stock_item_id'],supplier_id=po['supplier_id'],lot=f"DEMO-PURCHASE-LOT-{number+1:03}",
            expires_on=(clock.date()+timedelta(days=180)).isoformat(),quantity_on_hand=accepted_total,status='available')
        receipts=[]
        price=po['amount_fcfa']//po['quantity']
        for part,quantity in enumerate(quantity_parts):
            received=shift(po['ordered_at'],0,2+part)
            move=add('stock_movements',stock_batch_id=batch,quantity_delta=quantity,reason=f"Synthetic receipt of purchase order {po['id']}",recorded_at=received)
            rejected=5 if received_number%3==0 and part==0 else 0
            receipt=add('goods_receipts',purchase_order_id=po['id'],stock_batch_id=batch,stock_movement_id=move,
                receipt_number=f"DEMO-GRN-{number+1:03}-{part+1}",quantity_accepted=quantity,quantity_rejected=rejected,received_at=received,
                status='partially_accepted' if rejected else 'accepted')
            receipts.append((receipt,quantity))
        total=accepted_total*price
        state=['unpaid','partially_paid','paid','disputed'][received_number%4]
        posted=total if state=='paid' else total//2 if state=='partially_paid' else 0
        issued=shift(po['ordered_at'],0,4)
        inv=add('supplier_invoices',purchase_order_id=po['id'],supplier_id=po['supplier_id'],invoice_number=f"DEMO-SUP-INV-{number+1:03}",
            issued_at=issued,total_fcfa=total,balance_fcfa=total-posted,status=state)
        for receipt,quantity in receipts:
            add('supplier_invoice_lines',supplier_invoice_id=inv,goods_receipt_id=receipt,quantity=quantity,unit_price_fcfa=price,amount_fcfa=quantity*price)
        for account,debit,credit in [('DEMO_INVENTORY',total,0),('DEMO_SUPPLIER_PAYABLE',0,total)]:
            add('procurement_ledger',purchase_order_id=po['id'],supplier_invoice_id=inv,account=account,debit_fcfa=debit,credit_fcfa=credit,posted_at=issued)
        payment_status='posted' if posted else 'pending' if received_number%2 else 'failed'
        add('supplier_payments',supplier_invoice_id=inv,amount_fcfa=posted or total,method='bank_transfer_test',status=payment_status,
            paid_at=shift(issued,0,1),reference=f"DEMO-SUP-PAY-{number+1:03}")
        if posted:
            for account,debit,credit in [('DEMO_SUPPLIER_PAYABLE',posted,0),('DEMO_BANK',0,posted)]:
                add('procurement_ledger',purchase_order_id=po['id'],supplier_invoice_id=inv,account=account,debit_fcfa=debit,credit_fcfa=credit,posted_at=shift(issued,0,1))
        received_number+=1
    # Payroll components are invented test values, never statutory Cameroon calculations.
    for number,payroll in enumerate(data['payroll']):
        allowance=15000+(number%3)*5000
        overtime=(number%4)*2000
        base=payroll['gross_fcfa']-allowance-overtime
        deductions=2000+(number%4)*1000+1000+(number%3)*500+500
        payroll.update(deduction_fcfa=deductions,net_fcfa=payroll['gross_fcfa']-deductions)
        components=[('BASIC_PAY','earning',base),('TRANSPORT_ALLOWANCE','earning',allowance),
            ('OVERTIME','earning',overtime),('ADVANCE_RECOVERY','deduction',2000+(number%4)*1000),
            ('VOLUNTARY_CONTRIBUTION','deduction',1000+(number%3)*500),('OTHER_TEST_DEDUCTION','deduction',500)]
        for code,kind,amount in components:
            if amount:
                add('payroll_components',payroll_id=payroll['id'],component_code=code,kind=kind,amount_fcfa=amount,
                    calculation_note='Invented fixture amount; not a statutory tax, pension or payroll rule')
        period_end=clock.date().replace(day=1)-timedelta(days=1)
        posted_at=datetime.combine(period_end,datetime.min.time(),clock.tzinfo).replace(hour=15).isoformat()
        if payroll['status']=='draft': continue
        payment_state='posted' if payroll['status']=='paid' else 'pending' if number%2 else 'failed'
        add('payroll_payments',payroll_id=payroll['id'],amount_fcfa=payroll['net_fcfa'],status=payment_state,method='bank_transfer_test',
            paid_at=shift(posted_at,30),reference=f"DEMO-SALARY-PAY-{number+1:03}")
        entries=[('DEMO_PAYROLL_EXPENSE',payroll['gross_fcfa'],0),('DEMO_DEDUCTION_PAYABLE',0,deductions),('DEMO_SALARY_PAYABLE',0,payroll['net_fcfa'])]
        if payment_state=='posted': entries += [('DEMO_SALARY_PAYABLE',payroll['net_fcfa'],0),('DEMO_BANK',0,payroll['net_fcfa'])]
        for account,debit,credit in entries:
            add('payroll_ledger',payroll_id=payroll['id'],account=account,debit_fcfa=debit,credit_fcfa=credit,posted_at=posted_at if account!='DEMO_BANK' else shift(posted_at,30))
