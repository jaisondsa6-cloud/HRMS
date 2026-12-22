import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
import { createWorkbook } from "../src/export.js";

test("workbook export includes the expected sheets and payroll values", () => {
  const workbook = createWorkbook({
    employees: [{
      employee_code: "EMP-001",
      first_name: "=1+1",
      last_name: "Patel",
      phone: "9876543210",
      email: "",
      department: "Kitchen",
      designation: "Chef",
      date_of_joining: "2026-01-01",
      status: "active",
      monthly_gross: 30000
    }],
    attendance: [],
    leaves: [],
    advances: [],
    advanceRecoveries: [],
    historicalPayroll: [],
    payroll: [{
      id: "employee-1",
      employee_code: "EMP-001",
      employee_name: "Patel",
      calendarDays: 31,
      monthlyGross: 30000,
      unpaidDays: 0.5,
      lopDeduction: 483.87,
      advanceAmount: 1000,
      advanceOutstanding: 800,
      advanceRecovery: 200,
      overtime: 0,
      bonus: 0,
      otherDeductions: 0,
      netPay: 29316.13,
      status: "active"
    }, {
      id: "employee-2",
      employee_code: "EMP-002",
      employee_name: "Shah",
      calendarDays: 31,
      monthlyGross: 25000,
      unpaidDays: 0,
      lopDeduction: 0,
      advanceAmount: 0,
      advanceOutstanding: 0,
      advanceRecovery: 0,
      overtime: 0,
      bonus: 0,
      otherDeductions: 0,
      netPay: 25000,
      status: "active"
    }],
    payrollPayments: [{
      employee_id: "employee-1",
      status: "paid",
      payment_date: "2026-01-30",
      payment_method: "cash"
    }, {
      employee_id: "employee-2",
      status: "unpaid",
      payment_date: null
    }],
    month: "2026-01"
  });

  assert.deepEqual(workbook.SheetNames, [
    "Employee Master",
    "Attendance",
    "Leave Register",
    "Employee Advances",
    "Advance Recoveries",
    "Payroll History",
    "Payroll Summary"
  ]);

  const employeeCell = workbook.Sheets["Employee Master"].B2;
  assert.equal(employeeCell.v, "=1+1");
  assert.equal(employeeCell.t, "s");
  assert.equal(employeeCell.f, undefined);

  const [payrollRow, unpaidPayrollRow] = XLSX.utils.sheet_to_json(workbook.Sheets["Payroll Summary"]);
  assert.equal(payrollRow.Employee_ID, "EMP-001");
  assert.equal(payrollRow.Month, "2026-01");
  assert.equal(payrollRow.Advance_Recovery, 200);
  assert.equal(payrollRow.Net_Pay, 29316.13);
  assert.equal(payrollRow.Payment_Status, "Paid");
  assert.equal(payrollRow.Payment_Method, "Cash");
  assert.equal(payrollRow.Payment_Date, "2026-01-30");
  assert.equal(unpaidPayrollRow.Payment_Status, "Unpaid");
  assert.equal(unpaidPayrollRow.Payment_Method, "");
  assert.equal(unpaidPayrollRow.Payment_Date, "");
});
