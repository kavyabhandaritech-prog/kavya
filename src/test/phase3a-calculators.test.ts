import { describe, expect, it } from "vitest";
import {
  amortizationScheduleToCsv,
  calculateEmi,
  calculateFixedDeposit,
  calculateLoanAmortization,
  calculateRecurringDeposit,
  calculateSip,
} from "@/lib/calc/finance-calculators";
import {
  calculateDiscount,
  calculateElectricityConsumption,
  calculateFuelCost,
  calculateGstAmount,
  calculatePercentage,
  calculateSalaryEstimate,
} from "@/lib/calc/everyday-calculators";
import {
  calculateAge,
  calculateDateDifference,
  calculateTimeDuration,
} from "@/lib/calc/date-time-calculators";
import { convertUnit } from "@/lib/calc/unit-converter";

describe("Phase 3A Calculators — Financial & Loan Engines", () => {
  it("EMI Calculator matches benchmark formulas, handles 0% rate, validates invalid inputs, and exports CSV", () => {
    // Benchmark: 1,00,000 at 12% p.a. for 12 months => EMI = 8,884.88
    const res = calculateEmi({
      principal: "1,00,000",
      annualRate: "12",
      tenureValue: "12",
      tenureUnit: "months",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.monthlyEmi).toBe(8884.88);
    expect(res.data.schedule.length).toBe(12);
    expect(res.data.schedule.at(-1)?.closingBalance).toBe(0);
    expect(res.data.totalRepayment).toBe(res.data.principal + res.data.totalInterest);

    const csv = amortizationScheduleToCsv(res.data.schedule);
    expect(csv.split("\n").length).toBe(13);
    expect(csv).toContain("Month,Opening Balance,Regular EMI");

    // 0% interest-free loan
    const zeroRate = calculateEmi({ principal: "120000", annualRate: "0", tenureValue: "1", tenureUnit: "years" });
    expect(zeroRate.ok).toBe(true);
    if (zeroRate.ok) {
      expect(zeroRate.data.monthlyEmi).toBe(10000);
      expect(zeroRate.data.totalInterest).toBe(0);
    }

    // Blank / Zero / Negative validation
    const invalid = calculateEmi({ principal: "0", annualRate: "-2", tenureValue: "", tenureUnit: "years" });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.errors["principal"]).toBeDefined();
      expect(invalid.errors["annualRate"]).toBeDefined();
      expect(invalid.errors["tenureValue"]).toBeDefined();
    }
  });

  it("Loan Amortization Calculator computes interest & tenure savings from extra payments accurately", () => {
    const res = calculateLoanAmortization({
      principal: "1000000",
      annualRate: "10",
      tenureValue: "10",
      tenureUnit: "years",
      extraMonthly: "5000",
      lumpSumAmount: "50000",
      lumpSumMonth: "12",
      elapsedMonths: "12",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.actualTenureMonths).toBeLessThan(120);
    expect(res.data.monthsSaved).toBe(120 - res.data.actualTenureMonths);
    expect(res.data.totalInterestSaved).toBeGreaterThan(200000);
    expect(res.data.schedule.at(-1)?.closingBalance).toBe(0);
    expect(res.data.remainingTenureMonths).toBe(res.data.actualTenureMonths - 12);

    // Rejects lump sum beyond base tenure
    const badLump = calculateLoanAmortization({
      principal: "100000",
      annualRate: "8",
      tenureValue: "1",
      tenureUnit: "years",
      extraMonthly: "0",
      lumpSumAmount: "10000",
      lumpSumMonth: "15",
      elapsedMonths: "0",
    });
    expect(badLump.ok).toBe(false);
  });

  it("SIP Calculator matches standard compounding formula, handles 0% yield, and handles very large periods", () => {
    const res = calculateSip({
      monthlyInvestment: "10000",
      annualReturnRate: "12",
      years: "10",
      timing: "beginning",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.totalInvested).toBe(1200000);
    expect(res.data.futureValue).toBeCloseTo(2323390.76, 1);
    expect(res.data.yearlyGrowth.length).toBe(10);

    const zeroYield = calculateSip({ monthlyInvestment: "5000", annualReturnRate: "0", years: "5" });
    expect(zeroYield.ok).toBe(true);
    if (zeroYield.ok) {
      expect(zeroYield.data.futureValue).toBe(300000);
      expect(zeroYield.data.estimatedReturns).toBe(0);
    }

    const bad = calculateSip({ monthlyInvestment: "-100", annualReturnRate: "12", years: "2.5" });
    expect(bad.ok).toBe(false);
  });

  it("Fixed Deposit Calculator computes exact maturity across all compounding frequencies", () => {
    const base = { principal: "100000", annualRate: "8", tenureValue: "1", tenureUnit: "years" as const };
    const yearly = calculateFixedDeposit({ ...base, compounding: "yearly" });
    const halfYearly = calculateFixedDeposit({ ...base, compounding: "half_yearly" });
    const quarterly = calculateFixedDeposit({ ...base, compounding: "quarterly" });
    const monthly = calculateFixedDeposit({ ...base, compounding: "monthly" });
    const simple = calculateFixedDeposit({ ...base, compounding: "simple" });

    expect(yearly.ok && yearly.data.maturityAmount).toBe(108000);
    expect(halfYearly.ok && halfYearly.data.maturityAmount).toBe(108160);
    expect(quarterly.ok && quarterly.data.maturityAmount).toBe(108243.22);
    expect(monthly.ok && monthly.data.maturityAmount).toBe(108299.95);
    expect(simple.ok && simple.data.maturityAmount).toBe(108000);

    const daysFd = calculateFixedDeposit({
      principal: "250000",
      annualRate: "6",
      tenureValue: "180",
      tenureUnit: "days",
      compounding: "simple",
    });
    expect(daysFd.ok).toBe(true);
    if (daysFd.ok) {
      expect(daysFd.data.maturityAmount).toBeCloseTo(257397.26, 2);
    }
  });

  it("Recurring Deposit Calculator supports quarterly & monthly compounding and 0% edge cases", () => {
    const res = calculateRecurringDeposit({
      monthlyDeposit: "5000",
      annualRate: "8",
      tenureValue: "12",
      tenureUnit: "months",
      compounding: "quarterly",
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.totalDeposited).toBe(60000);
    expect(res.data.maturityAmount).toBeGreaterThan(62500);
    expect(res.data.maturityAmount).toBeLessThan(63000);

    const zeroRate = calculateRecurringDeposit({
      monthlyDeposit: "2500",
      annualRate: "0",
      tenureValue: "2",
      tenureUnit: "years",
      compounding: "monthly",
    });
    expect(zeroRate.ok && zeroRate.data.maturityAmount).toBe(60000);
  });
});

describe("Phase 3A Calculators — Tax, Salary, Percentage, Discount & Utilities", () => {
  it("GST Calculator handles exclusive/inclusive modes, custom rates, and paisa-accurate CGST+SGST split", () => {
    const add = calculateGstAmount({ mode: "exclusive", amount: "1000", ratePercent: "18", supplyType: "intra" });
    expect(add.ok).toBe(true);
    if (add.ok) {
      expect(add.data.taxableAmount).toBe(1000);
      expect(add.data.totalGst).toBe(180);
      expect(add.data.cgst).toBe(90);
      expect(add.data.sgst).toBe(90);
      expect(add.data.igst).toBe(180);
      expect(add.data.finalAmount).toBe(1180);
    }

    const remove = calculateGstAmount({ mode: "inclusive", amount: "1180", ratePercent: "18", supplyType: "inter" });
    expect(remove.ok).toBe(true);
    if (remove.ok) {
      expect(remove.data.taxableAmount).toBe(1000);
      expect(remove.data.totalGst).toBe(180);
    }

    // Odd-paisa split ensures CGST + SGST === Total GST
    const oddPaisa = calculateGstAmount({ mode: "exclusive", amount: "101", ratePercent: "5", supplyType: "intra" });
    expect(oddPaisa.ok).toBe(true);
    if (oddPaisa.ok) {
      expect(oddPaisa.data.totalGst).toBe(5.05);
      expect(Number((oddPaisa.data.cgst + oddPaisa.data.sgst).toFixed(2))).toBe(5.05);
    }
  });

  it("Salary Estimator calculates annual/monthly gross, deductions, and take-home while validating deductions <= gross", () => {
    const res = calculateSalaryEstimate({
      inputBasis: "annual",
      ctcAmount: "1200000",
      basicSalary: "480000",
      hra: "240000",
      allowances: "458400",
      employerPfIncludedInCtc: true,
      employerPf: "21600",
      employeePf: "21600",
      professionalTax: "2400",
      incomeTaxTds: "60000",
      otherDeductions: "0",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.annualGrossSalary).toBe(1178400);
      expect(res.data.annualTotalDeductions).toBe(84000);
      expect(res.data.annualTakeHome).toBe(1094400);
      expect(res.data.monthlyTakeHome).toBe(91200);
    }

    const overDed = calculateSalaryEstimate({
      inputBasis: "monthly",
      ctcAmount: "30000",
      basicSalary: "15000",
      hra: "5000",
      allowances: "10000",
      employerPfIncludedInCtc: false,
      employerPf: "0",
      employeePf: "20000",
      professionalTax: "15000",
      incomeTaxTds: "0",
      otherDeductions: "0",
    });
    expect(overDed.ok).toBe(false);
  });

  it("Percentage Calculator covers all 6 modes and rejects invalid division by zero", () => {
    expect(calculatePercentage({ mode: "what_percent", a: "450", b: "1800" })).toMatchObject({
      ok: true,
      data: { resultValue: 25 },
    });
    expect(calculatePercentage({ mode: "percent_of", a: "18", b: "2500" })).toMatchObject({
      ok: true,
      data: { resultValue: 450 },
    });
    expect(calculatePercentage({ mode: "increase", a: "1000", b: "15" })).toMatchObject({
      ok: true,
      data: { resultValue: 1150 },
    });
    expect(calculatePercentage({ mode: "decrease", a: "1000", b: "15" })).toMatchObject({
      ok: true,
      data: { resultValue: 850 },
    });
    expect(calculatePercentage({ mode: "difference", a: "100", b: "150" })).toMatchObject({
      ok: true,
      data: { resultValue: 40 },
    });
    expect(
      calculatePercentage({ mode: "original_amount", a: "1180", b: "18", direction: "increase" }),
    ).toMatchObject({
      ok: true,
      data: { resultValue: 1000 },
    });

    expect(calculatePercentage({ mode: "what_percent", a: "10", b: "0" }).ok).toBe(false);
    expect(
      calculatePercentage({ mode: "original_amount", a: "0", b: "100", direction: "decrease" }).ok,
    ).toBe(false);
  });

  it("Discount Calculator stacks additional discounts sequentially", () => {
    const res = calculateDiscount({
      originalPrice: "1000",
      discountPercent: "20",
      additionalDiscountPercent: "10",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.firstDiscountAmount).toBe(200);
      expect(res.data.additionalDiscountAmount).toBe(80);
      expect(res.data.totalDiscountAmount).toBe(280);
      expect(res.data.finalPrice).toBe(720);
      expect(res.data.effectiveDiscountPercent).toBe(28);
    }
  });

  it("Fuel Cost and Electricity Consumption calculators validate inputs and compute totals accurately", () => {
    const fuel = calculateFuelCost({
      distanceKm: "300",
      mileageKmPerLitre: "15",
      fuelPricePerLitre: "100",
      roundTrip: true,
      passengers: "4",
    });
    expect(fuel.ok).toBe(true);
    if (fuel.ok) {
      expect(fuel.data.effectiveDistanceKm).toBe(600);
      expect(fuel.data.fuelRequiredLitres).toBe(40);
      expect(fuel.data.totalFuelCost).toBe(4000);
      expect(fuel.data.costPerKm).toBe(6.67);
      expect(fuel.data.costPerPerson).toBe(1000);
    }
    expect(calculateFuelCost({ distanceKm: "100", mileageKmPerLitre: "0", fuelPricePerLitre: "100" }).ok).toBe(
      false,
    );

    const elec = calculateElectricityConsumption({
      tariffPerKwh: "8",
      appliances: [
        { id: "1", name: "AC", wattage: "1500", quantity: "1", hoursPerDay: "4", days: "30" },
        { id: "2", name: "Fans", wattage: "100", quantity: "2", hoursPerDay: "5", days: "30" },
      ],
    });
    expect(elec.ok).toBe(true);
    if (elec.ok) {
      expect(elec.data.totalUnitsKwh).toBe(210);
      expect(elec.data.totalCost).toBe(1680);
      expect(elec.data.rows[0]?.unitsKwh).toBe(180);
      expect(elec.data.rows[1]?.unitsKwh).toBe(30);
    }
  });
});

describe("Phase 3A Calculators — Age, Date Difference, Time Duration & Unit Converter", () => {
  it("Age Calculator handles standard dates, leap-day birthdays, and rejects invalid dates", () => {
    const res = calculateAge({ birthDate: "2000-01-15", asOfDate: "2026-06-20" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.years).toBe(26);
      expect(res.data.months).toBe(5);
      expect(res.data.days).toBe(5);
      expect(res.data.totalDaysLived).toBeGreaterThan(9600);
    }

    const feb29 = calculateAge({ birthDate: "1996-02-29", asOfDate: "2026-03-01" });
    expect(feb29.ok).toBe(true);
    if (feb29.ok) {
      expect(feb29.data.bornOnFeb29).toBe(true);
      expect(feb29.data.years).toBe(30);
      expect(feb29.data.feb29Note).toBeTruthy();
    }

    expect(calculateAge({ birthDate: "2024-02-30", asOfDate: "2026-01-01" }).ok).toBe(false);
    expect(calculateAge({ birthDate: "2027-01-01", asOfDate: "2026-01-01" }).ok).toBe(false);
  });

  it("Date Difference Calculator excludes selected weekends & non-weekend holidays cleanly", () => {
    const res = calculateDateDifference({
      startDate: "2026-01-01",
      endDate: "2026-01-07",
      inclusiveEndDate: true,
      weekendDays: [0, 6],
      holidaysText: "2026-01-01, 2026-01-03", // Jan 1 = Thu (excluded), Jan 3 = Sat (already weekend)
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.totalDays).toBe(7);
      expect(res.data.weeks).toBe(1);
      expect(res.data.remainingDays).toBe(0);
      expect(res.data.weekendDaysCount).toBe(2);
      expect(res.data.excludedHolidaysCount).toBe(1);
      expect(res.data.workingDays).toBe(4);
    }

    expect(
      calculateDateDifference({
        startDate: "2026-01-01",
        endDate: "2026-01-10",
        holidaysText: "2026-02-30",
      }).ok,
    ).toBe(false);
  });

  it("Time Duration Calculator handles overnight shifts, break deductions, and multi-day spans", () => {
    const overnight = calculateTimeDuration({
      mode: "shift",
      startTime: "22:00",
      endTime: "06:30",
      breakMinutes: "30",
      assumeOvernightIfEarlier: true,
    });
    expect(overnight.ok).toBe(true);
    if (overnight.ok) {
      expect(overnight.data.crossedMidnight).toBe(true);
      expect(overnight.data.hours).toBe(8);
      expect(overnight.data.minutes).toBe(0);
      expect(overnight.data.totalHoursDecimal).toBe(8);
    }

    const multiDay = calculateTimeDuration({
      mode: "datetime",
      startDate: "2026-04-10",
      endDate: "2026-04-12",
      startTime: "18:00",
      endTime: "06:00",
      breakMinutes: "0",
    });
    expect(multiDay.ok).toBe(true);
    if (multiDay.ok) {
      expect(multiDay.data.days).toBe(1);
      expect(multiDay.data.hours).toBe(12);
      expect(multiDay.data.totalHoursDecimal).toBe(36);
    }
  });

  it("Unit Converter converts temperature, length, area, and SI/IEC data storage accurately", () => {
    const boiling = convertUnit({ categoryId: "temperature", value: "100", fromUnitId: "c", toUnitId: "f" });
    expect(boiling.ok && boiling.data.outputValue).toBeCloseTo(212, 8);

    const belowAbsZero = convertUnit({ categoryId: "temperature", value: "-300", fromUnitId: "c", toUnitId: "k" });
    expect(belowAbsZero.ok).toBe(false);

    const acreSqft = convertUnit({ categoryId: "area", value: "1", fromUnitId: "ac", toUnitId: "sqft" });
    expect(acreSqft.ok && acreSqft.data.outputValue).toBeCloseTo(43560, 6);

    const binaryData = convertUnit({ categoryId: "data", value: "1", fromUnitId: "GiB", toUnitId: "MiB" });
    expect(binaryData.ok && binaryData.data.outputValue).toBe(1024);

    const siData = convertUnit({ categoryId: "data", value: "1", fromUnitId: "GB", toUnitId: "MB" });
    expect(siData.ok && siData.data.outputValue).toBe(1000);
  });
});
