import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import schema from "../convex/schema.ts";
import { api, components } from "../convex/_generated/api.js";
import {
  activeProfileForUser,
  assertRoleAllowed,
  attendanceRoles,
  employeeRoles,
  projectEmployeeForRole,
  requireEmployee,
} from "../convex/authz.ts";

const modules = import.meta.glob("../convex/**/*.*s");

if (!process.env.CONVEX_CLOUD_URL) {
  process.env.CONVEX_CLOUD_URL = "https://happy-animal-123.convex.cloud";
}

async function seedWorkspace(t) {
  return await t.run(async (ctx) => {
    const branchA = await ctx.db.insert("branches", {
      branch_code: "A",
      name: "Branch A",
      timezone: "Asia/Kolkata",
      is_active: true,
    });
    const branchB = await ctx.db.insert("branches", {
      branch_code: "B",
      name: "Branch B",
      timezone: "Asia/Kolkata",
      is_active: true,
    });
    const managerUser = await ctx.db.insert("users", {});
    await ctx.db.insert("hrProfiles", {
      authUserId: managerUser,
      full_name: "Branch A Manager",
      role: "manager",
      branch_id: branchA,
      is_active: true,
    });
    const employeeA = await ctx.db.insert("employees", {
      id: "employee-a",
      branchId: branchA,
      employee_code: "EMP-A",
      first_name: "A",
      last_name: "",
      phone: "",
      email: "",
      department: "Kitchen",
      designation: "Chef",
      date_of_joining: "2026-01-01",
      status: "active",
      monthly_gross: 30000,
    });
    const employeeB = await ctx.db.insert("employees", {
      id: "employee-b",
      branchId: branchB,
      employee_code: "EMP-B",
      first_name: "B",
      last_name: "",
      phone: "",
      email: "",
      department: "Service",
      designation: "Server",
      date_of_joining: "2026-01-01",
      status: "active",
      monthly_gross: 20000,
    });
    return { branchA, branchB, managerUser, employeeA, employeeB };
  });
}

async function seedPayrollOwner(t) {
  return await t.run(async (ctx) => {
    const branchId = await ctx.db.insert("branches", {
      branch_code: "PAY",
      name: "Payroll Branch",
      timezone: "Asia/Kolkata",
      is_active: true,
    });
    const userId = await ctx.db.insert("users", {});
    await ctx.db.insert("hrProfiles", {
      authUserId: userId,
      full_name: "Payroll Owner",
      role: "owner",
      branch_id: branchId,
      is_active: true,
    });
    const employeeId = await ctx.db.insert("employees", {
      id: "payroll-employee",
      branchId,
      employee_code: "PAY-001",
      first_name: "Payroll",
      last_name: "Employee",
      phone: "",
      email: "",
      department: "Accounts",
      designation: "Accountant",
      date_of_joining: "2026-01-01",
      status: "active",
      monthly_gross: 30000,
    });
    return { userId, employeeId };
  });
}

async function signInOwner(t, userId) {
  registerCore(t);
  const tokens = await t.mutation(components.auth.public._internal_dangerous_signIn, {
    claims: { method: "test", profile: {} },
    componentPath: "test",
    userId,
    accessTokenTtlSeconds: 60,
    refreshInactivityTimeoutSeconds: 60 * 60 * 24,
    sessionMaxLifetimeSeconds: 60 * 60 * 24 * 30,
  });
  return t.withIdentity(sessionIdentity(tokens));
}

describe("Convex branch and role policies", () => {
  it("limits manager capabilities to the manager role set", () => {
    expect(() => assertRoleAllowed("manager", attendanceRoles)).not.toThrow();
    expect(() => assertRoleAllowed("manager", employeeRoles)).toThrow(/not permitted/);
  });

  it("resolves only active branch profiles and blocks cross-branch employee access", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedWorkspace(t);
    const profile = await t.query((ctx) => activeProfileForUser(ctx, seeded.managerUser));

    expect(profile?.branch.name).toBe("Branch A");
    await expect(
      t.query((ctx) => requireEmployee(ctx, seeded.branchA, "employee-b")),
    ).rejects.toThrow(/does not belong to your branch/);
    await expect(
      t.query((ctx) => requireEmployee(ctx, seeded.branchA, "employee-a")),
    ).resolves.toMatchObject({ employee_code: "EMP-A" });
  });

  it("removes salary from the manager directory projection", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedWorkspace(t);
    const employee = await t.run((ctx) => ctx.db.get("employees", seeded.employeeA));
    const managerRow = projectEmployeeForRole("manager", employee);
    const hrRow = projectEmployeeForRole("hr", employee);

    expect(managerRow).not.toHaveProperty("monthly_gross");
    expect(hrRow.monthly_gross).toBe(30000);
  });

  it("updates attendance for the same employee and date without creating duplicates", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedPayrollOwner(t);
    const asOwner = await signInOwner(t, seeded.userId);
    const record = {
      id: "attendance-daily-1",
      employee_id: "payroll-employee",
      employee_code: "PAY-001",
      employee_name: "Payroll Employee",
      work_date: "2026-12-22",
      status: "present",
      morning_status: null,
      evening_status: null,
      check_in: null,
      check_out: null,
      evening_check_in: null,
      evening_check_out: null,
      notes: "",
    };

    await asOwner.mutation(api.hrms.saveAttendanceBatch, { records: [record] });
    await asOwner.mutation(api.hrms.saveAttendanceBatch, {
      records: [{ ...record, status: "half_day" }],
    });

    const records = await t.run((ctx) => ctx.db.query("attendanceRecords").collect());
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ employee_id: "payroll-employee", work_date: "2026-12-22", status: "half_day" });
  });

  it("allows clearing an unrecovered advance amount without reducing recovered funds", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedPayrollOwner(t);
    const asOwner = await signInOwner(t, seeded.userId);
    const firstAdvance = {
      id: "advance-first",
      employee_id: "payroll-employee",
      employee_code: "PAY-001",
      employee_name: "Payroll Employee",
      amount: 100,
      issue_date: "2026-01-15",
      notes: "",
    };
    const secondAdvance = { ...firstAdvance, id: "advance-second", amount: 200, issue_date: "2026-02-05" };

    await expect(
      asOwner.mutation(api.hrms.saveAdvance, { advance: { ...firstAdvance, amount: 0 } }),
    ).rejects.toThrow(/greater than zero/);
    await asOwner.mutation(api.hrms.saveAdvance, { advance: firstAdvance });
    await asOwner.mutation(api.hrms.saveAdvance, { advance: { ...firstAdvance, amount: 0 } });
    await asOwner.mutation(api.hrms.saveAdvance, { advance: firstAdvance });
    await asOwner.mutation(api.hrms.saveAdvance, { advance: secondAdvance });
    await asOwner.mutation(api.hrms.saveAdvanceRecoveries, {
      recoveries: [{
        id: "repayment-march",
        employee_id: "payroll-employee",
        employee_code: "PAY-001",
        employee_name: "Payroll Employee",
        payroll_month: "2026-03-01",
        amount: 100,
      }],
    });

    await expect(
      asOwner.mutation(api.hrms.saveAdvance, { advance: { ...firstAdvance, amount: 99 } }),
    ).rejects.toThrow(/already recovered/);
    await asOwner.mutation(api.hrms.saveAdvance, { advance: { ...secondAdvance, amount: 0 } });

    const advances = await t.run((ctx) => ctx.db.query("employeeAdvances").collect());
    expect(advances).toHaveLength(2);
    expect(advances.find((advance) => advance.id === "advance-first")?.amount).toBe(100);
    expect(advances.find((advance) => advance.id === "advance-second")?.amount).toBe(0);
  });

  it("persists monthly payroll payment status and clears the date when unpaid", async () => {
    const t = convexTest(schema, modules);
    const seeded = await seedPayrollOwner(t);
    const asOwner = await signInOwner(t, seeded.userId);
    const payment = {
      employee_id: "payroll-employee",
      employee_code: "PAY-001",
      employee_name: "Payroll Employee",
      payroll_month: "2026-12-01",
      status: "paid",
      payment_date: "2026-12-22",
      payment_method: "cash",
    };

    await expect(
      asOwner.mutation(api.hrms.setPayrollPaymentStatus, {
        ...payment,
        payment_method: null,
      }),
    ).rejects.toThrow(/Select Cash or Online/);

    await asOwner.mutation(api.hrms.setPayrollPaymentStatus, payment);
    await expect(
      asOwner.query(api.hrms.getPayrollPayments, { payroll_month: "2026-12-01" }),
    ).resolves.toMatchObject([{ employee_id: "payroll-employee", status: "paid", payment_date: "2026-12-22", payment_method: "cash" }]);

    await asOwner.mutation(api.hrms.setPayrollPaymentStatus, {
      ...payment,
      payment_method: "online",
    });
    await expect(
      asOwner.query(api.hrms.getPayrollPayments, { payroll_month: "2026-12-01" }),
    ).resolves.toMatchObject([{ employee_id: "payroll-employee", status: "paid", payment_date: "2026-12-22", payment_method: "online" }]);

    await asOwner.mutation(api.hrms.setPayrollPaymentStatus, {
      ...payment,
      status: "unpaid",
      payment_date: null,
      payment_method: null,
    });
    const unpaidRows = await asOwner.query(api.hrms.getPayrollPayments, { payroll_month: "2026-12-01" });
    expect(unpaidRows).toMatchObject([{ employee_id: "payroll-employee", status: "unpaid", payment_date: null }]);
    expect(unpaidRows[0]).not.toHaveProperty("payment_method");
  });
});
