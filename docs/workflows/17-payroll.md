# 17. Payroll

**Who:** payroll officer (prepares), hospital director (approves). A hospital can add a check by a third person.

```mermaid
flowchart TD
  A[Changes of the month: overtime, advances, absences] --> B[Pay run calculated]
  B --> C[Sent for approval] --> E[Director approves]
  C -.->|Only with 3 steps| D[Checked by another person] -.-> E
  E -->|Wrong| A
  E --> F[Payment files or cash] --> G[Payslips]
  E --> H[Social security and tax declarations]
  E --> I[Accounts]
```

## Steps

1. **Staff pay files**, `/workforce/hr/payroll/staff`: base salary, grade and bank details of each person.
2. **Overtime**, `/workforce/hr/payroll/overtime`, **Advances**, `/workforce/hr/payroll/advances`, and **Deductions**, `/workforce/hr/payroll/deductions`: record and approve the changes.
3. **Monthly payroll**, `/workforce/hr/payroll/runs`: calculate the month and read the differences.
4. **Approvals**, `/workforce/hr/payroll/approvals`: the hospital director approves the run, or sends it back with a reason. With 3 steps, another person who may approve payroll checks it first. The person who prepared the run never checks or approves it.
5. **Payment files**, `/workforce/hr/payroll/payments`: make the bank or mobile money file, or the cash list.
6. **Payslips**, `/workforce/hr/payroll/payslips`: print them. Each person can also read their own approved payslips.
7. **Declarations**, `/workforce/hr/payroll/declarations`: record the filing.

People who start or leave during the month: `/workforce/hr/payroll/part-month`. Final pay: `/workforce/hr/payroll/settlement`.

## What the system does by itself

- Calculates pay with the approved rules, and keeps the rules used with the run.
- Holds an approver's own pay for another approver.
- Never lets a person approve their own overtime, allowance or advance.
- Keeps an approved run unchanged. A correction goes in a later run.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| No approved pay rules | The rules are entered by one person and approved by another. |
| A person has no pay file | Complete the pay file, then calculate again. |
| The bank layout was not tested | Test it with the bank first on **Bank layouts**, `/workforce/hr/payroll/bank-layouts`. |
| The advance is too high | Lower it, or spread it, within the limits set. |

## Settings

| Setting | Default |
| --- | --- |
| `pay_day_of_month`, `payroll_cutoff_day` | 28, 20 |
| `thirteenth_month_enabled` | 0 (no) |
| `pay_run_approval_steps` | 2 (officer, director). 3 adds a check in between |
| `advance_max_months`, `advance_max_percent_of_base` | 12, 33 |
| `bank_layout_requires_bank_test` | 1 (yes) |
| `cash_payment_allowed` | 1 (yes) |
| `payslip_language` | both languages |

The social security and tax rates are starting values. The hospital's accountant confirms them before the first pay run.

## Not built

- Sending the money or the declarations by computer. The files are taken to the bank, the operator or the office.

## For developers

`services/hr-payroll-core/src/main/java/org/medicuria/hr/PayrollService.java`, `apps/web/components/hr/pay`.
