// Addresses of the payroll workspace. One catch-all page under app/workforce/hr/payroll renders the screen the first segment names.
export const PAY_BASE="/workforce/hr/payroll";
export const payHref=(...parts:(string|undefined|null)[])=>[PAY_BASE,...parts.filter((p):p is string=>!!p).map(encodeURIComponent)].join("/");

/** The menu sections of the drawing. The shell draws the menu itself; this table names the screens, their address and which roles the drawing gives them. */
export type PayRole="officer"|"accountant"|"director"|"hr"|"staff";
export const PAY_SECTIONS=[
 {slug:"runs",roles:["officer","accountant","director"]},
 {slug:"approvals",roles:["officer","accountant","director","hr"]},
 {slug:"staff",roles:["officer","accountant","director","hr"]},
 {slug:"structures",roles:["officer","accountant","director","hr"]},
 {slug:"allowances",roles:["officer","accountant","hr"]},
 {slug:"overtime",roles:["officer","accountant","hr"]},
 {slug:"changes",roles:["officer","accountant","hr"]},
 {slug:"advances",roles:["officer","accountant"]},
 {slug:"deductions",roles:["officer","accountant"]},
 {slug:"payments",roles:["officer","accountant","director"]},
 {slug:"accounts",roles:["officer","accountant"]},
 {slug:"payslips",roles:["officer","accountant","director","hr","staff"]},
 {slug:"declarations",roles:["officer","accountant","director"]},
 {slug:"reports",roles:["officer","accountant","director","hr"]},
 {slug:"settings",roles:["officer","accountant","director"]},
 {slug:"questions",roles:["officer","accountant","hr","staff"]},
 {slug:"part-month",roles:["officer","accountant","hr"]},
 {slug:"settlement",roles:["officer","accountant","director"]},
 {slug:"bank-layouts",roles:["officer","accountant"]},
 {slug:"notifications",roles:["officer","accountant","director","hr","staff"]},
 {slug:"help",roles:["officer","accountant","director","hr","staff"]},
] as const;
export type PaySlug=(typeof PAY_SECTIONS)[number]["slug"];
