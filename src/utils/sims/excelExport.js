import ExcelJS from 'exceljs';

// Elements marked with this attribute (e.g. the export button itself) are
// left out of the export.
export const EXPORT_SKIP_ATTR = 'data-export-skip';

const MAX_SHEET_NAME = 31;
const INVALID_SHEET_CHARS = /[\\/?*[\]:]/g;

function isSkipped(el) {
    return Boolean(el.closest(`[${EXPORT_SKIP_ATTR}]`));
}

function cleanText(el) {
    return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

/** Nearest heading text above an element (a section/table title). */
function findTitle(el) {
    let node = el;
    for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
        let sibling = node.previousElementSibling;
        while (sibling) {
            const heading = sibling.matches('h1,h2,h3,h4,h5,h6,[role="heading"]')
                ? sibling
                : sibling.querySelector('h1,h2,h3,h4,h5,h6,[role="heading"]');
            if (heading) {
                const text = cleanText(heading);
                if (text) return text;
            }
            sibling = sibling.previousElementSibling;
        }
        const own = node.querySelector(':scope > h1,:scope > h2,:scope > h3,:scope > h4,:scope > h5,:scope > h6');
        if (own && cleanText(own)) return cleanText(own);
    }
    return '';
}

/**
 * Turns a displayed value into a number when it is one. Keeps the sign of
 * "(1,234)" and "-MX$3", drops currency codes, and maps "12.5%" to 0.125 with
 * a percent format. Anything else stays text (e.g. "N/A", "—").
 */
export function parseCellValue(text) {
    const value = String(text ?? '').trim();
    if (value === '') return '';
    const negative = /^\(.*\)$/.test(value) || value.startsWith('-');
    const percent = value.endsWith('%');
    const digits = value
        .replace(/[()]/g, '')
        .replace(/[A-Za-z$€£\s,%]/g, '')
        .replace(/^-/, '');
    if (!/^\d*\.?\d+$/.test(digits)) return value;
    let number = Number(digits);
    if (negative) number = -number;
    return percent ? { value: number / 100, numFmt: '0.00%' } : number;
}

/** Every <table> under root (outside skipped elements) as { title, rows }. */
function extractTables(root) {
    return Array.from(root.querySelectorAll('table'))
        .filter((table) => !isSkipped(table))
        .map((table, index) => {
            const rows = Array.from(table.querySelectorAll('tr'))
                .map((tr) => Array.from(tr.querySelectorAll('th,td')).map((cell) => parseCellValue(cleanText(cell))));
            return {
                title: findTitle(table) || `Table ${index + 1}`,
                rows: rows.filter((row) => row.length > 0),
            };
        })
        .filter((table) => table.rows.length > 0);
}

/** Visible form fields (number/text inputs and selects) as [label, value] rows. */
function extractInputs(root) {
    return Array.from(root.querySelectorAll('input, select, textarea'))
        .filter((field) => !isSkipped(field) && field.type !== 'hidden' && field.type !== 'checkbox' && field.type !== 'radio')
        .map((field) => {
            const label = field.getAttribute('aria-label')
                || field.getAttribute('name')
                || field.getAttribute('placeholder')
                || cleanText(field.closest('label') || field.parentElement);
            return [label || field.id || 'Field', parseCellValue(field.value)];
        });
}

function svgToPng(svg) {
    const rect = svg.getBoundingClientRect();
    const width = Math.round(rect.width) || Number(svg.getAttribute('width')) || 700;
    const height = Math.round(rect.height) || Number(svg.getAttribute('height')) || 400;
    const clone = svg.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));
    const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = width * 2;
            canvas.height = height * 2;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.scale(2, 2);
            ctx.drawImage(img, 0, 0, width, height);
            URL.revokeObjectURL(url);
            resolve({ png: canvas.toDataURL('image/png'), width, height });
        };
        img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
        img.src = url;
    });
}

/** Charts under root as PNG images: Highcharts/Recharts SVGs and Chart.js canvases. */
async function captureCharts(root) {
    const charts = [];
    const svgs = Array.from(root.querySelectorAll('svg'))
        .filter((svg) => !isSkipped(svg) && !svg.closest('button') && svg.getBoundingClientRect().width >= 150);
    for (const svg of svgs) {
        const image = await svgToPng(svg);
        if (image) charts.push({ title: findTitle(svg) || `Chart ${charts.length + 1}`, ...image });
    }
    Array.from(root.querySelectorAll('canvas'))
        .filter((canvas) => !isSkipped(canvas) && canvas.width >= 150)
        .forEach((canvas) => {
            charts.push({
                title: findTitle(canvas) || `Chart ${charts.length + 1}`,
                png: canvas.toDataURL('image/png'),
                width: canvas.clientWidth || canvas.width,
                height: canvas.clientHeight || canvas.height,
            });
        });
    return charts;
}

function safeSheetName(name, used) {
    const base = String(name || 'Sheet').replace(INVALID_SHEET_CHARS, ' ').trim().slice(0, MAX_SHEET_NAME) || 'Sheet';
    let candidate = base;
    let counter = 2;
    while (used.has(candidate.toLowerCase())) {
        const suffix = ` ${counter}`;
        candidate = base.slice(0, MAX_SHEET_NAME - suffix.length) + suffix;
        counter += 1;
    }
    used.add(candidate.toLowerCase());
    return candidate;
}

/**
 * Collects everything shown under root as sheets: one sheet per table (named
 * after its heading), an "Inputs" sheet for form fields and a "Charts" sheet
 * with each chart as an image. `prefix` is added to every sheet name (used when
 * several screens go into one workbook).
 */
export async function collectSheets(root, prefix = '') {
    if (!root) return [];
    const label = (name) => (prefix ? `${prefix} - ${name}` : name);
    const sheets = [];

    const inputs = extractInputs(root);
    if (inputs.length) sheets.push({ name: label('Inputs'), rows: [['Field', 'Value'], ...inputs] });

    extractTables(root).forEach((table) => {
        sheets.push({ name: label(table.title), rows: table.rows });
    });

    const charts = await captureCharts(root);
    if (charts.length) {
        sheets.push({
            name: label('Charts'),
            rows: [['Chart'], ...charts.map((chart) => [chart.title])],
            images: charts,
        });
    }
    return sheets;
}

/**
 * Builds the workbook from sheets: [{ name, rows, images? }]. Image entries
 * are { png, width, height } and are placed below the rows.
 */
export async function buildWorkbook(sheets) {
    const workbook = new ExcelJS.Workbook();
    const used = new Set();
    sheets.forEach((sheet) => {
        const ws = workbook.addWorksheet(safeSheetName(sheet.name, used));
        const rows = sheet.rows ?? [];
        rows.forEach((row) => {
            const added = ws.addRow(row.map((cell) => (cell && typeof cell === 'object' && 'value' in cell ? cell.value : cell)));
            row.forEach((cell, index) => {
                if (cell && typeof cell === 'object' && cell.numFmt) added.getCell(index + 1).numFmt = cell.numFmt;
            });
        });
        const columnCount = rows.reduce((max, row) => Math.max(max, row.length), 0);
        for (let c = 1; c <= columnCount; c += 1) ws.getColumn(c).width = c === 1 ? 34 : 18;
        if (rows.length > 0) ws.getRow(1).font = { bold: true };

        let nextRow = rows.length + 2;
        (sheet.images ?? []).forEach((image) => {
            const imageId = workbook.addImage({ base64: image.png.split(',')[1], extension: 'png' });
            ws.addImage(imageId, {
                tl: { col: 0, row: nextRow },
                ext: { width: Math.min(image.width, 900), height: Math.min(image.height, 500) },
            });
            nextRow += Math.ceil(Math.min(image.height, 500) / 20) + 2;
        });
    });
    return workbook;
}

export async function downloadWorkbook(workbook, fileName) {
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One call for a single calculator: everything under root → one .xlsx. */
export async function exportRoot(root, fileName, extraSheets = []) {
    const sheets = [...(await collectSheets(root)), ...extraSheets];
    if (sheets.length === 0) throw new Error('Nothing to export on this screen yet.');
    await downloadWorkbook(await buildWorkbook(sheets), fileName);
}
