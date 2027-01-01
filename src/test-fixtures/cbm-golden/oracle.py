"""Independent oracle for the CBM golden tests.

Reads each recalculated workbook (cached values) and computes, in Python and without
touching the JS code, what the CBM pipeline should produce from those inputs. The rules
are the template's own (BOM!I3, Capacity row "Annual Capacity", Employees_2 "Integrated
Salary") plus the documented TecBooks rules (CO projection, price and cost escalation,
labor categories). Writes one JSON with every case.

Usage: python oracle.py <dir with case*.xlsx> <out.json>
"""
import json
import math
import sys
import unicodedata
from pathlib import Path

import openpyxl

SHEETS = {
    'premises': ['Premises', 'Premisas'], 'capacity': ['Capacity', 'Capacidad'],
    'investment': ['Investment', 'Inversion'], 'employees': ['Employees_2', 'Empleados_2'],
    'cos': ['COs'], 'bom': ['BOM'],
}


def sheet(wb, key):
    for name in SHEETS[key]:
        if name in wb.sheetnames:
            return wb[name]
    raise KeyError(key)


def norm(text):
    text = unicodedata.normalize('NFD', str(text or '')).encode('ascii', 'ignore').decode()
    return ' '.join(text.lower().replace('.', ' ').split())


def num(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) else None


def row_series(ws, row, first_col=2, n=11):
    return [num(ws.cell(row, first_col + i).value) for i in range(n)]


def classify(name, kind):
    upper = str(name or '').upper()
    if upper.startswith(('MOD ', 'DL ')):
        return 'direct'
    if upper.startswith(('MOID ', 'IL ')):
        return 'indirect'
    if upper.startswith(('IM ', 'ME ')) or 'INGENIERO' in upper or 'ENGINEER' in upper:
        return 'engineering'
    if upper in ('GERENTE DE OPERACIONES', 'OPERATIONS MANAGER'):
        return 'engineering'
    k = str(kind or '').strip().lower()
    if k in ('administracion', 'administration'):
        return 'administrative'
    if k in ('operacion', 'operations'):
        return 'indirect'
    return None


def escalate(base, years, inflation):
    """value[y0] = base; value[y] = value[y-1] * (1 + inflation[y])  (Ingresos!C23 = B23*(1+Premisas!C12))."""
    out, value = [], base
    for i in range(len(years)):
        if i > 0:
            value *= 1 + (inflation[i] or 0)
        out.append(value)
    return out


def case(path):
    wb = openpyxl.load_workbook(path, data_only=True)
    pr, cos, cap = sheet(wb, 'premises'), sheet(wb, 'cos'), sheet(wb, 'capacity')
    bom, inv, emp = sheet(wb, 'bom'), sheet(wb, 'investment'), sheet(wb, 'employees')

    year0 = int(pr['B2'].value)
    years = [year0 + i for i in range(11)]
    labels = {norm(pr.cell(r, 1).value): r for r in range(1, pr.max_row + 1) if pr.cell(r, 1).value}

    def prem(*names):
        for name in names:
            if norm(name) in labels:
                return row_series(pr, labels[norm(name)])
        raise KeyError(names)

    inflation = prem('Domestic Inflation', 'Inflación Nacional')
    leading = prem('Domestic benchmark rate', 'Tasa lider nacional')
    isr = prem('Income Tax (ISR) Rate', 'Tasa ISR')
    periods = pr['B32'].value
    opening = pr['B33'].value
    growth = pr['B34'].value

    # Capacity: the sheet's own rows.
    yield_ = row_series(cap, 2)
    units_per_hour = row_series(cap, 4)
    annual_capacity = row_series(cap, 11)

    # BOM: the template's own Raw Material Cost (I3) and sale price (I2).
    material0, price0 = bom['I3'].value, bom['I2'].value
    parts = [r for r in range(3, 60) if bom.cell(r, 1).value and bom.cell(r, 3).value is not None]
    material_sum = sum(bom.cell(r, 3).value * bom.cell(r, 4).value for r in parts)

    # COs.
    shares = [num(cos.cell(r, 2).value) or 0 for r in range(2, 14)]
    stub = [num(cos.cell(r, 3).value) or 0 for r in range(2, 14)]
    history = [num(cos.cell(r, 6).value) for r in range(2, 20) if num(cos.cell(r, 5).value)]
    given = {int(cos.cell(r, 8).value): num(cos.cell(r, 9).value)
             for r in range(2, 20) if num(cos.cell(r, 8).value) and num(cos.cell(r, 9).value) is not None}
    year_zero_total = given[year0]
    last = max(i for i, v in enumerate(stub) if v > 0)
    annualized = sum(stub[:last + 1]) / sum(s for s, v in zip(shares[:last + 1], stub[:last + 1]) if v > 0)
    base = (annualized + sum(history)) / (1 + len(history))
    purchase_orders = []
    for i, year in enumerate(years):
        if i == 0:
            purchase_orders.append(year_zero_total)
        elif year in given:
            purchase_orders.append(given[year])
        else:
            purchase_orders.append(base * (1 + growth) ** i)

    price = escalate(price0, years, inflation)
    material = escalate(material0, years, inflation)
    net_sales = [q * p for q, p in zip(purchase_orders, price)]
    work_orders = [q / y for q, y in zip(purchase_orders, yield_)]
    raw_material = [w * m for w, m in zip(work_orders, material)]

    # Employees_2: the template's own "Integrated Salary" (col M) and Quantity (col N).
    employees = []
    for r in range(2, emp.max_row + 1):
        name = emp.cell(r, 1).value
        if not name:
            continue
        employees.append({
            'name': name, 'category': classify(name, emp.cell(r, 2).value),
            'integratedSalary': emp.cell(r, 13).value, 'quantity': emp.cell(r, 14).value,
        })
    monthly = {c: 0.0 for c in ('direct', 'indirect', 'engineering', 'administrative')}
    for e in employees:
        if e['category']:
            monthly[e['category']] += e['integratedSalary'] * e['quantity']
    compound, index = [], 1.0
    for i in range(len(years)):
        if i > 0:
            index *= 1 + inflation[i]
        compound.append(index)
    payroll_by_year = {c: [v * 12 * compound[i] for i in range(len(years))] for c, v in monthly.items()}

    # Investment: capex event = first year an asset shows a value > 0.
    capex = {}
    block = None
    for r in range(1, inv.max_row + 1):
        a = inv.cell(r, 1).value
        b = inv.cell(r, 2).value
        if a and isinstance(b, (int, float)) and b >= 1900 and r in (1, 6, 24, 29) and b == year0:
            block = norm(a)
            continue
        if not a:
            continue
        series = row_series(inv, r)
        if block is None or all(v is None for v in series):
            continue
        first = next((i for i, v in enumerate(series) if v and v > 0), None)
        if first is None:
            continue
        capex.setdefault(block, [0.0] * 11)[first] += series[first]
    machines_total = sum(num(cap.cell(r, 6).value) or 0 for r in range(18, 34))

    return {
        'years': years,
        'premises': {'inflation': inflation, 'leadingRate': leading, 'isr': isr,
                     'periods': periods, 'openingBalance': opening, 'demandGrowth': growth},
        'capacity': {'qualityYield': yield_, 'unitsPerHour': units_per_hour,
                     'annualCapacity': annual_capacity, 'machineCount': 16,
                     'machinesTotal': machines_total},
        'bom': {'productName': bom['B1'].value, 'partCount': len(parts),
                'materialCostPerUnit': material0, 'materialCostCheck': material_sum,
                'salePrice': price0},
        'demand': {'monthShareSum': sum(shares), 'yearZeroTotal': year_zero_total,
                   'annualizedYearZero': annualized, 'projectionBase': base,
                   'givenYears': sorted(given)},
        'production': {'purchaseOrders': purchase_orders, 'salesPricePerUnit': price,
                       'materialCostPerUnit': material, 'netSales': net_sales,
                       'workOrders': work_orders, 'rawMaterial': raw_material},
        'employees': employees,
        'payroll': {'monthlyByCategory': monthly, 'inflationIndex': compound,
                    'annualByCategory': payroll_by_year},
        'capexByBlock': capex,
    }


out = {Path(p).stem: case(p) for p in sorted(Path(sys.argv[1]).glob('case*.xlsx'))}
json.dump(out, open(sys.argv[2], 'w'), indent=1, ensure_ascii=False)
for name, data in out.items():
    print(name, 'CO', [round(v) for v in data['production']['purchaseOrders']])
    print('   capex', {k: [round(x) for x in v if x] for k, v in data['capexByBlock'].items()})
    print('   monthly payroll', {k: round(v, 2) for k, v in data['payroll']['monthlyByCategory'].items()})
