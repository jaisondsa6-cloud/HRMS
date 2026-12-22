# Restaurant HRMS — Complete Development Starter

Dark charcoal + gold React application for a restaurant HR and payroll workflow.

## Included modules
- Overview dashboard
- Employee master: add, edit, search
- Daily attendance entry with one-tap status buttons, individual or bulk marking, live daily summaries, department filtering, employee monthly summaries, team calendars, and paginated all-time attendance history
- Leave register: create, approve, reject
- Employee advances: record and edit advances, view outstanding balances, and enter monthly payroll recoveries. Employee and issue date are locked when payroll recovery history exists for that employee
- Payroll preview using calendar days in the selected month, with a manual paid/unpaid status and payment date per employee
- Payroll history: enter and edit actual past payroll figures without recalculating the current preview
- Multi-sheet Excel export: employee master, attendance, leave, advances, recoveries, past payroll history and payroll preview
- PWA manifest and service worker shell caching
- Convex Auth and branch-scoped Convex HR data

## Run the application
Requirements: Node.js 20+ and npm.

1. Extract the ZIP.
2. Open terminal in the project directory.
3. Run `npm install`.
4. Run `npm run dev:convex` and follow the prompts to connect a Convex development deployment. The CLI writes its settings to the ignored `.env.local` file.
5. In a second terminal, run `npm run dev`.
6. Open the local URL shown by Vite.

Run the automated workflow tests with `npm test` and verify a production build with `npm run build`.
The Excel export uses the official SheetJS 0.20.3 package from SheetJS's CDN because the npm registry's `xlsx` package is outdated and affected by reported advisories.

## Convex accounts and branches
Convex Auth uses username/password accounts; the sign-up form accepts an email address as the username. New accounts do not receive HR access automatically. Verify a person's identity outside the app, then create a branch document and an `hrProfiles` document in the Convex dashboard:
- `branches`: `branch_code`, `name`, `timezone` (for example `Asia/Kolkata`), and `is_active: true`
- `hrProfiles`: `authUserId` (the account's document ID from `users`), `full_name`, `role`, `branch_id` (the branch document ID), and `is_active: true`

Create the first owner profile manually in the dashboard. Additional users can sign up and must also be assigned a branch and role manually in the dashboard; in-app account provisioning is not implemented. Unassigned, inactive, or employee-role accounts cannot access HR data. Owners, admins, and HR can access branch HR/payroll records; managers can access employees without salary, attendance, and leave.

The app now reads and writes HR data through Convex. It does not import Supabase or browser-local records automatically. Supabase data is left untouched; export and reconcile it before any deliberate migration. Supabase passwords cannot be transferred to Convex Auth, so users must create new accounts.

Convex data requires an internet connection; offline writes are not queued. Set `VITE_CONVEX_URL` in the hosting environment for a deployed frontend. Do not use real employee records until roles, branch access, payroll rules, backups, and account provisioning have been validated.

## Payroll rule
Daily rate = monthly gross salary / actual calendar days in selected month.
Loss of pay = daily rate × approved unpaid days.
For new daily attendance, absent or unpaid leave counts as one unpaid day, and half day counts as 0.5 day. Existing morning/evening shift records retain their original calculation: each absent or unpaid shift counts as 0.5 day, and a half-day shift counts as 0.25 day.
Payroll net = gross + approved earnings - LOP - advance recoveries - authorised deductions.

Payroll shows each employee's total advance amount and outstanding balance alongside the monthly recovery. Advance recoveries are entered manually for each employee and payroll month. A saved recovery is included as a payroll deduction and reduces the advance register balance. The recovery cannot exceed the employee's outstanding advance balance or the preview's net pay before advance recovery.

Payroll payment status and method (Cash or Online) are tracked per employee and selected payroll month. Marking an employee paid records the current date and selected method; it does not initiate a bank transfer. The status can be changed back to unpaid.

Past payroll history is stored separately from the current payroll preview. Gross earnings, LOP, advance recovery, other deductions and actual net pay are entered as recorded; changing current attendance or salary does not recalculate those historical values.

The current payroll preview derives unpaid days from daily attendance marked `absent`, `unpaid_leave`, or `half_day`, while retaining the legacy calculation for older shift records. It does not yet apply paid leave approval reconciliation, weekly-off rosters, effective-dated mid-month salary changes, statutory calculations, or all legal edge cases. Review and approve payroll manually.

## Important limitations before production
This is a substantial runnable starter, not a certified production payroll product or a deployed service. Before using real employee records, complete:
- In-app account/branch provisioning and verified email or MFA; account-to-profile assignment is currently manual and usernames are not email-verified
- The main workspace loads up to 1,000 records per table; Attendance History is paginated to show all attendance, while the daily register, monthly calendars, payroll, and Excel export use the 1,000 most recent attendance records. Other large tables still need pagination.
- Attendance/leave conflict handling and a complete manager approval workflow
- Salary history and mid-month proration
- Indian statutory payroll rules as applicable (PF, ESI, Professional Tax, TDS etc.)
- Server-side payroll generation, approval, locking, correction workflow and audit enforcement
- Bank/payment-provider integration and payment reconciliation
- PDF payslips
- Automated server-side Excel file storage/synchronisation
- Deliberate Supabase data export/import with reconciliation (existing data is not migrated)
- Backup, monitoring, security review and deployment

HR data is shared through authenticated Convex functions that enforce role and branch checks. The service worker only caches the application shell; it does not make employee records available offline.
