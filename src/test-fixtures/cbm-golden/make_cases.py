"""Build the 3 CBM golden-test workbooks from official-input-template_EN_4.xlsx.

case1_base_en        F1 as delivered (English, year zero 2026, CO totals given for every year,
                     machinery in BOTH Investment and Capacity, inflation that changes by year).
case2_projection_en  Same F1, but CO totals only for year zero (rest projected with Annual Demand),
                     capacity that changes mid-horizon, no machinery block in Investment
                     (falls back to Capacity's machine list), a van bought in 2029, flat inflation.
case3_es_edge        Spanish sheet names and labels, year zero 2025, MOD/MOID/IM prefixes,
                     CO totals given only through 2030, a 30% markup, ISR 34%, and one
                     employee with an unknown category.
Usage: python make_cases.py <EN_4 template> <ES reference template> <out dir>
"""
import sys
from copy import copy

import openpyxl
from openpyxl.utils import get_column_letter

SRC, ES_REF, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
YEAR_COLS = [get_column_letter(i) for i in range(2, 13)]  # B..L = 11 years


def case1():
    wb = openpyxl.load_workbook(SRC)
    wb.save(f'{OUT}/case1_base_en.xlsx')


def case2():
    wb = openpyxl.load_workbook(SRC)
    pr, cos, cap, inv = wb['Premises'], wb['COs'], wb['Capacity'], wb['Investment']

    # Premises: flat 4% inflation, 60-month loan, 2.5M opening cash, 8% demand growth.
    for col in YEAR_COLS:
        pr[f'{col}12'] = 0.04
    pr['B32'], pr['B33'], pr['B34'] = 60, 2_500_000, 0.08

    # COs: keep only the year-zero total (H2/I2); later years are projected.
    for row in range(3, 13):
        cos[f'H{row}'] = None
        cos[f'I{row}'] = None
    cos['K3'] = 'Only year zero is given: later years are projected with Annual Demand'

    # Capacity: yield ramps up, a 3rd shift from 2029, a 3rd line from 2031.
    yields = [0.90, 0.92, 0.94, 0.95, 0.96, 0.96, 0.97, 0.97, 0.97, 0.97, 0.97]
    for col, value in zip(YEAR_COLS, yields):
        cap[f'{col}2'] = value
    for col in YEAR_COLS[3:]:   # 2029+
        cap[f'{col}6'] = 3
    for col in YEAR_COLS[5:]:   # 2031+
        cap[f'{col}7'] = 3

    # Investment: drop the machinery block (rows 6-22) so machinery comes from Capacity,
    # and add a third van bought in 2029 in the blank row 5.
    for row in range(5, 24):
        for col in ['A'] + YEAR_COLS:
            inv[f'{col}{row}'] = None
    inv['A5'] = 'Delivery van 3'
    for i, col in enumerate(YEAR_COLS):
        inv[f'{col}5'] = 0 if i < 3 else 750_000
    for col in YEAR_COLS:
        inv[f'{col}5'].number_format = inv['B4'].number_format
        inv[f'{col}5'].font = copy(inv['B4'].font)
    wb.save(f'{OUT}/case2_projection_en.xlsx')


def copy_labels(src_ws, dst_ws, cells):
    for ref in cells:
        dst_ws[ref] = src_ws[ref].value


def case3():
    wb = openpyxl.load_workbook(SRC)
    es = openpyxl.load_workbook(ES_REF)
    renames = {'Premises': 'Premisas', 'Capacity': 'Capacidad', 'Investment': 'Inversion',
               'Employees_2': 'Empleados_2', 'Employees': 'Empleados', 'Services': 'Servicios'}
    for old, new in renames.items():
        wb[old].title = new
    pr, cos, cap, bom = wb['Premisas'], wb['COs'], wb['Capacidad'], wb['BOM']
    inv, emp, srv = wb['Inversion'], wb['Empleados_2'], wb['Servicios']

    # Labels copied from the Spanish reference template (same row positions).
    copy_labels(es['Premisas'], pr, [f'A{r}' for r in range(1, 35)])
    copy_labels(es['COs'], cos, ['A1', 'B1', 'C1', 'E1', 'F1', 'H1', 'I1'] + [f'A{r}' for r in range(2, 15)])
    copy_labels(es['Capacidad'], cap, [f'A{r}' for r in range(1, 12)] + ['A17', 'B17', 'C17', 'D17', 'E17'])
    copy_labels(es['BOM'], bom, ['A1', 'A2', 'B2', 'C2', 'D2', 'E2', 'H2'])
    bom['I2'] = '=I3*1.3'
    copy_labels(es['Empleados_2'], emp, [f'{c}1' for c in 'ABCDEFGHIJKMN'])
    copy_labels(es['Servicios'], srv, ['A1', 'B1', 'C1', 'D1', 'E1'])
    srv['A2'], srv['A6'], srv['A9'] = 'Servicios Básicos', 'Otros Servicios', 'Gastos Administrativos'

    # Year zero 2025 everywhere (headers chain with =B2+1, so only the first cell changes).
    for ws, ref in [(pr, 'B2'), (pr, 'B11'), (pr, 'B19'), (cap, 'B1'), (cap, 'F17'),
                    (inv, 'B1'), (inv, 'B6'), (inv, 'B24'), (inv, 'B29')]:
        ws[ref] = 2025
    cos['E2'], cos['E3'] = 2023, 2024
    for i, row in enumerate(range(2, 13)):
        cos[f'H{row}'] = 2025 + i
    # Totals given only through 2030, and NOT on the 6% path, so a given year is easy to
    # tell apart from a projected one; 2031-2035 are projected.
    for row, total in zip(range(3, 8), [9500, 10100, 10900, 11800, 12600]):
        cos[f'I{row}'] = total
    for row in range(8, 13):
        cos[f'H{row}'] = None
        cos[f'I{row}'] = None

    pr['B13'] = 0.34
    for col in YEAR_COLS[1:]:
        pr[f'{col}13'] = 0.34

    inv['A1'], inv['A6'], inv['A24'], inv['A29'] = (
        'EQUIPO DE TRANSPORTE.', 'MAQUINARIA Y EQUIPO.', 'EDIFICIOS.', 'EQUIPO DE COMPUTO.')

    names = {
        'DL Operator': 'MOD Operador', 'IL Materials': 'MOID Materiales',
        'IL Test Technician': 'MOID Técnico Pruebas', 'IL Warehouse': 'MOID Almacén',
        'DL Supervisor': 'MOD Supervisor', 'IL Quality Technician': 'MOID Técnico Calidad',
        'IL Product Technician': 'MOID Técnico Producto', 'IL Logistics Technician': 'MOID Técnico Logística',
        'ME Process Engineer': 'IM Ingeniero Procesos', 'ME Quality Engineer': 'IM Ingeniero de Calidad',
        'Product Engineer': 'Ingeniero de Producto', 'Maintenance Engineer': 'Ingeniero de Mtto',
        'Operations Manager': 'Gerente de Operaciones', 'Human Resources': 'Recursos humanos',
        'Finance and Accounting': 'Finanzas y Contabilidad', 'Purchasing': 'Compras', 'IT': 'IT',
        'Marketing': 'Mercadotecnia', 'Logistics': 'Logistica', 'Executive Assistant': 'Secretaria Ejecutiva',
        'Administrative Manager': 'Gerente Administrativo', 'General Manager': 'Gerente General',
        'Cleaning and Maintenance': 'Limpieza y Mtto', 'Security': 'Seguridad', 'Secretary': 'Secretaria',
    }
    types = {'operations': 'operacion', 'administration': 'administracion'}
    for row in range(2, 27):
        name = emp[f'A{row}'].value
        if name not in names:
            raise SystemExit(f'unmapped employee {name!r}')
        emp[f'A{row}'] = names[name]
        emp[f'B{row}'] = types[emp[f'B{row}'].value]
    # Row 27: a position with no recognizable category (must be excluded, with a warning).
    for col in 'ABCDEFGHIJKLMN':
        src = emp[f'{col}26']
        dst = emp[f'{col}27']
        dst._style = copy(src._style)
        value = src.value
        if isinstance(value, str) and value.startswith('='):
            value = value.replace('26', '27')
        dst.value = value
    emp['A27'], emp['B27'], emp['C27'], emp['N27'] = 'Becario de Proyectos', 'practicante', 8000, 2
    wb.save(f'{OUT}/case3_es_edge.xlsx')


case1()
case2()
case3()
print('ok')
