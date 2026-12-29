// Genera, para cada familia, el documento LaTeX, el Markdown con Mermaid y el
// HTML con el grafo causal interactivo a partir de un solo archivo de datos:
//   docs/modelos/<familia>/modelo.data.mjs  →  <archivo>.tex, <archivo>.md, <archivo>.html
//
// Uso:  node docs/modelos/_generador/build.mjs                  (todas las familias)
//       node docs/modelos/_generador/build.mjs agribusiness
//       node docs/modelos/_generador/build.mjs --pdf            (además imprime <archivo>.pdf con Chrome)
//
// Los textos del archivo de datos aceptan formato en línea: $math$, `código`,
// **negritas** y *cursivas*. Las ecuaciones (eqs) son LaTeX puro.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const GROUPS = {
  input: { label: 'Entradas (hojas)', css: '#3b6fd8', tikz: 'blue!8', tikzLine: 'blue!60!black' },
  calendar: { label: 'Calendario / selector', css: '#d98a1f', tikz: 'orange!14', tikzLine: 'orange!70!black' },
  driver: { label: 'Drivers', css: '#2f9a6a', tikz: 'green!12', tikzLine: 'green!45!black' },
  statement: { label: 'Estados financieros', css: '#1f8a9a', tikz: 'cyan!10', tikzLine: 'cyan!45!black' },
  evaluation: { label: 'Evaluación', css: '#c2453d', tikz: 'red!10', tikzLine: 'red!60!black' },
}

// ---------------------------------------------------------------------------
// Formato en línea
// ---------------------------------------------------------------------------
const TOKEN = /(\$[^$]+\$|`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g
const tokens = (text) => String(text ?? '').split(TOKEN).filter((part) => part !== '')
const kind = (part) =>
  part.startsWith('$') ? 'math' : part.startsWith('`') ? 'code' : part.startsWith('**') ? 'bold' : part.startsWith('*') && part.length > 2 ? 'em' : 'text'
const inner = (part) => (kind(part) === 'bold' ? part.slice(2, -2) : part.slice(1, -1))

const escHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const TEX_UNICODE = {
  '×': '$\\times$', '÷': '$\\div$', '≥': '$\\geq$', '≤': '$\\leq$', '→': '$\\rightarrow$', '←': '$\\leftarrow$',
  '›': '$\\triangleright$', '−': '-', 'Σ': '$\\Sigma$', 'π': '$\\pi$', 'ρ': '$\\rho$', 'κ': '$\\kappa$',
  'δ': '$\\delta$', 'θ': '$\\theta$', 'Δ': '$\\Delta$', '·': '$\\cdot$', '²': '$^2$', '…': '\\dots{}',
  '≈': '$\\approx$', '—': '---', '–': '--', 'α': '$\\alpha$', 'β': '$\\beta$', 'τ': '$\\tau$', 'φ': '$\\varphi$',
  'μ': '$\\mu$', '∞': '$\\infty$', '±': '$\\pm$', '≠': '$\\neq$', '✓': '$\\checkmark$', '“': '``', '”': "''",
}
const escTex = (text) =>
  String(text)
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([%&#_{}])/g, '\\$1')
    .replace(/\^/g, '\\^{}')
    .replace(/~/g, '\\~{}')
    .replace(/[×÷≥≤→←›−Σπρκδθ∆Δ·²…≈—–αβτφμ∞±≠✓“”]/g, (char) => TEX_UNICODE[char] ?? char)

const inlineHtml = (text) =>
  tokens(text)
    .map((part) => {
      switch (kind(part)) {
        case 'math': return `<span class="m" data-tex="${escHtml(inner(part))}">${escHtml(inner(part))}</span>`
        case 'code': return `<code>${escHtml(inner(part))}</code>`
        case 'bold': return `<b>${escHtml(inner(part))}</b>`
        case 'em': return `<i>${escHtml(inner(part))}</i>`
        default: return escHtml(part)
      }
    })
    .join('')

const inlineTex = (text) =>
  tokens(text)
    .map((part) => {
      switch (kind(part)) {
        case 'math': return part
        case 'code': return `\\texttt{${escTex(inner(part))}}`
        case 'bold': return `\\textbf{${escTex(inner(part))}}`
        case 'em': return `\\emph{${escTex(inner(part))}}`
        default: return escTex(part)
      }
    })
    .join('')

const inlineMd = (text) => String(text ?? '')
const mdCell = (text) => inlineMd(text).replace(/\|/g, '\\|')

// ---------------------------------------------------------------------------
// Grafo: capas = camino más largo desde las entradas; orden = baricentro.
// ---------------------------------------------------------------------------
function parseEdges(edges) {
  return edges.trim().split(/\s+/).map((pair) => pair.split('>'))
}

function layout(nodes, edges) {
  const parents = (id) => edges.filter(([, to]) => to === id).map(([from]) => from)
  const depth = {}
  const depthOf = (id, trail = new Set()) => {
    if (depth[id] !== undefined) return depth[id]
    if (trail.has(id)) throw new Error(`Ciclo en el grafo causal en ${id}`)
    trail.add(id)
    const ps = parents(id)
    depth[id] = ps.length ? 1 + Math.max(...ps.map((p) => depthOf(p, trail))) : 0
    return depth[id]
  }
  nodes.forEach((node) => depthOf(node.id))
  const columns = []
  nodes.forEach((node) => (columns[depth[node.id]] ??= []).push(node))
  const row = {}
  columns.forEach((column, c) => {
    if (c > 0) {
      const avg = (id) => {
        const ys = parents(id).map((p) => row[p]).filter((y) => y !== undefined)
        return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0
      }
      column.sort((a, b) => avg(a.id) - avg(b.id))
    }
    const height = Math.max(...columns.map((col) => col.length))
    const offset = (height - column.length) / 2
    column.forEach((node, r) => { row[node.id] = offset + r })
  })
  return { columns, depth, row }
}

function checkData(data) {
  const ids = new Set(data.nodes.map((node) => node.id))
  for (const [from, to] of parseEdges(data.edges)) {
    if (!ids.has(from) || !ids.has(to)) throw new Error(`${data.slug}: arista con nodo desconocido ${from}>${to}`)
  }
  const steps = new Set(data.steps.map((step) => step.n))
  for (const node of data.nodes) {
    if (!steps.has(node.step)) throw new Error(`${data.slug}: el nodo ${node.id} apunta al paso ${node.step}, que no existe`)
    if (!GROUPS[node.group]) throw new Error(`${data.slug}: grupo desconocido ${node.group}`)
  }
}

// Color de un paso = grupo de su primer nodo del grafo (liga pasos y grafo).
const stepGroup = (data, n) => data.nodes.find((node) => node.step === n)?.group ?? 'input'
const decisionTone = (text) => (/rechaz/i.test(text) ? 'bad' : /acept/i.test(text) ? 'good' : 'neutral')

// ---------------------------------------------------------------------------
// LaTeX
// ---------------------------------------------------------------------------
const BANNER = `%${'='.repeat(74)}`
const TEX_TONE = { good: 'green!45!black', bad: 'red!60!black', neutral: 'tbmuted' }

function texTable(table) {
  const spec = table.head.map(() => '>{\\raggedright\\arraybackslash}X').join(' ')
  const line = (cells) => cells.map(inlineTex).join(' & ') + ' \\\\'
  return [
    '\\begin{center}\\small',
    '\\rowcolors{2}{tbrow}{white}',
    `\\begin{tabularx}{\\linewidth}{${spec}}`,
    '\\toprule',
    `\\rowcolor{tbhead} ${line(table.head.map((cell) => `**${cell}**`))}`,
    '\\midrule',
    ...table.rows.map(line),
    '\\bottomrule',
    '\\end{tabularx}',
    '\\end{center}',
  ].join('\n')
}

// Cada fórmula se centra y, si no cabe en el ancho, se reduce (nunca se agranda).
const texEquation = (eq) => `\\adjustbox{max width=\\linewidth}{$\\displaystyle ${eq.trim()}$}`

function texStep(data, step) {
  const color = `grp${stepGroup(data, step.n)}`
  const title = escTex(step.title)
  const block = []
  block.push(BANNER, `% PASO ${step.n}: ${step.title}`, BANNER)
  block.push(`\\phantomsection\\label{paso:${step.n}}`)
  block.push(`\\addcontentsline{toc}{subsection}{Paso ${step.n} -- ${title}}`)
  block.push(`\\begin{paso}{${color}}{${step.n}}{${title}}`)
  block.push('\\etiqueta{Qué hace}', inlineTex(step.what))
  if (step.reads) block.push('', '\\etiqueta{Lee}', inlineTex(step.reads))
  if (step.eqs?.length) {
    block.push('', '\\etiqueta{Fórmulas}', '\\begin{formula}', step.eqs.map(texEquation).join('\n\\par\\vspace{2.5mm}\n'), '\\end{formula}')
  }
  if (step.notes?.length) {
    block.push('', '\\etiqueta{Notas}', '\\begin{itemize}[leftmargin=1.3em,itemsep=2pt,topsep=2pt]\\small')
    block.push(...step.notes.map((note) => `  \\item ${inlineTex(note)}`))
    block.push('\\end{itemize}')
  }
  if (step.table) block.push('', texTable(step.table))
  block.push('', `\\begin{aviso}{green}\\textsf{\\textbf{\\color{green!35!black}Produce:}}\\ ${inlineTex(step.out)}\\end{aviso}`)
  block.push('\\end{paso}')
  return block.join('\n')
}

function buildTex(data) {
  const edges = parseEdges(data.edges)
  const { row, depth } = layout(data.nodes, edges)
  const X = 3.1
  const Y = 1.15
  const styles = Object.entries(GROUPS)
    .map(([key, group]) => `  ${key}/.style={draw=${group.tikzLine},rounded corners,fill=${group.tikz},font=\\scriptsize\\sffamily,align=center,minimum width=2.6cm,minimum height=8mm}`)
    .join(',\n')
  const tikzNodes = data.nodes
    .map((node) => `\\node[${node.group}] (${node.id}) at (${(depth[node.id] * X).toFixed(2)},${(-row[node.id] * Y).toFixed(2)}) {\\textbf{${escTex(node.label)}}\\\\${escTex(node.sub ?? '')}};`)
    .join('\n')
  const tikzEdges = edges.map(([from, to]) => `\\draw[e] (${from}.east) to[out=0,in=180] (${to}.west);`).join('\n')
  const colors = Object.entries(GROUPS).map(([key, group]) => `\\colorlet{grp${key}}{${group.tikzLine}}`).join('\n')
  const legend = Object.values(GROUPS)
    .map((group) => `\\tikz[baseline=-0.6ex]\\draw[draw=${group.tikzLine},fill=${group.tikz},rounded corners=1pt] (0,-0.12) rectangle (0.32,0.16);\\ ${escTex(group.label)}`)
    .join('\\qquad\n')

  const map = [
    '\\rowcolors{2}{tbrow}{white}',
    '\\begin{longtable}{>{\\raggedleft\\arraybackslash}p{0.8cm} >{\\raggedright\\arraybackslash}p{5.2cm} >{\\raggedright\\arraybackslash}p{8.4cm} r}',
    '\\toprule',
    '\\rowcolor{tbhead} \\textbf{Paso} & \\textbf{Qué calcula} & \\textbf{Produce} & \\textbf{Pág.} \\\\',
    '\\midrule',
    '\\endhead',
    ...data.steps.map((step) => `\\hyperref[paso:${step.n}]{\\textbf{${step.n}}} & ${escTex(step.title)} & ${inlineTex(step.out)} & \\pageref{paso:${step.n}} \\\\`),
    '\\bottomrule',
    '\\end{longtable}',
  ].join('\n')

  const notation = [
    '\\rowcolors{2}{tbrow}{white}',
    '\\begin{longtable}{>{$}p{3.2cm}<{$} >{\\raggedright\\arraybackslash}p{6.6cm} >{\\raggedright\\arraybackslash}p{5.8cm}}',
    '\\toprule',
    '\\rowcolor{tbhead} \\textbf{Símbolo} & \\textbf{Significado} & \\textbf{Origen (hoja $\\triangleright$ key)} \\\\',
    '\\midrule',
    '\\endhead',
    ...data.notation.map(([symbol, meaning, origin]) => `${symbol} & ${inlineTex(meaning)} & ${inlineTex(origin)} \\\\`),
    '\\bottomrule',
    '\\end{longtable}',
  ].join('\n')

  const example = data.example
    ? [
        BANNER,
        '% EJEMPLO RESUELTO',
        BANNER,
        `\\section{Ejemplo resuelto: ${escTex(data.example.title)}}`,
        '',
        inlineTex(data.example.intro),
        '',
        '\\begin{center}\\small',
        '\\rowcolors{2}{tbrow}{white}',
        '\\begin{tabularx}{\\linewidth}{>{\\raggedright\\arraybackslash}X >{\\raggedleft\\arraybackslash}p{5.6cm}}',
        '\\toprule',
        '\\rowcolor{tbhead} \\textbf{Concepto} & \\textbf{Valor} \\\\',
        '\\midrule',
        ...data.example.rows.map(([concept, value]) => `${inlineTex(concept)} & ${inlineTex(value)} \\\\`),
        '\\midrule',
        `\\rowcolor{${TEX_TONE[decisionTone(data.example.decision)]}!12} \\textbf{Decisión} & \\textbf{${inlineTex(data.example.decision)}} \\\\`,
        '\\bottomrule',
        '\\end{tabularx}',
        '\\end{center}',
        '',
        `\\begin{aviso}{blue}\\textsf{\\textbf{Lectura.}}\\ ${inlineTex(data.example.reading)}\\end{aviso}`,
      ].join('\n')
    : ''

  return `% Modelo matemático y causal - ${data.title} (TECBooks)
% GENERADO por docs/modelos/_generador/build.mjs desde modelo.data.mjs: no editar a mano.
% Compilar con pdflatex o xelatex (dos pasadas, para el índice y las páginas).
\\documentclass[11pt,a4paper]{article}

${BANNER}
% PAQUETES
${BANNER}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage[spanish,es-noshorthands]{babel}
\\usepackage{lmodern}
\\usepackage{microtype}
\\usepackage[margin=2.2cm,headheight=14pt]{geometry}
\\usepackage{amsmath,amssymb}
\\usepackage[table]{xcolor}
\\usepackage{booktabs,longtable,array,tabularx}
\\usepackage{graphicx,adjustbox}
\\usepackage{enumitem}
\\usepackage{pdflscape}
\\usepackage{titlesec}
\\usepackage{fancyhdr}
\\usepackage[skins,breakable]{tcolorbox}
\\usepackage{tikz}
\\usetikzlibrary{arrows.meta,babel}
\\usepackage{hyperref}

${BANNER}
% ESTILO: colores, títulos, encabezado y cajas
${BANNER}
\\definecolor{tbink}{HTML}{1D2430}
\\definecolor{tbmuted}{HTML}{5B6575}
\\definecolor{tbline}{HTML}{D8DDE5}
\\definecolor{tbformula}{HTML}{F3F5F9}
\\definecolor{tbrow}{HTML}{F6F7F9}
\\definecolor{tbhead}{HTML}{E8ECF2}
${colors}

\\hypersetup{colorlinks=true,linkcolor=blue!50!black,urlcolor=blue!50!black,pdftitle={Modelo matemático y causal: ${escTex(data.title)}}}
\\setlength{\\parskip}{0.5em}
\\setlength{\\parindent}{0pt}
\\renewcommand{\\arraystretch}{1.25}
\\setcounter{secnumdepth}{0}

\\titleformat{\\section}{\\LARGE\\sffamily\\bfseries\\color{tbink}}{}{0em}{}[\\vspace{-0.6em}{\\color{tbline}\\rule{\\linewidth}{0.8pt}}]
\\titlespacing*{\\section}{0pt}{1.6em}{0.9em}

\\pagestyle{fancy}
\\fancyhf{}
\\fancyhead[L]{\\small\\sffamily\\color{tbmuted}TECBooks \\textbar\\ ${escTex(data.title)}}
\\fancyhead[R]{\\small\\sffamily\\color{tbmuted}\\thepage}
\\renewcommand{\\headrulewidth}{0.4pt}

% Caja de un paso: {color}{número}{título}
\\newtcolorbox{paso}[3]{enhanced,breakable,colback=white,colframe=#1,colbacktitle=#1,
  coltitle=white,fonttitle=\\large\\sffamily\\bfseries,arc=2mm,boxrule=0.7pt,
  left=4mm,right=4mm,top=2mm,bottom=3mm,before skip=5mm,after skip=5mm,
  title={Paso #2\\hspace{0.7em}{\\normalfont\\textbar}\\hspace{0.7em}#3}}
% Caja gris de fórmulas
\\newtcolorbox{formula}{enhanced,colback=tbformula,colframe=tbformula,boxrule=0pt,arc=1.5mm,
  left=3mm,right=3mm,top=2mm,bottom=2mm,before skip=1mm,after skip=2mm,halign=center}
% Aviso con barra lateral: {color base}
\\newtcolorbox{aviso}[1]{enhanced,breakable,colback=#1!5,colframe=#1!60!black,boxrule=0pt,
  leftrule=2.5pt,sharp corners,left=3mm,right=3mm,top=1.5mm,bottom=1.5mm,before skip=3mm,after skip=3mm}
% Etiqueta de bloque dentro de un paso
\\newcommand{\\etiqueta}[1]{\\par\\smallskip{\\sffamily\\footnotesize\\bfseries\\color{tbmuted}\\MakeUppercase{#1}}\\par\\nobreak\\vspace{0.2em}}

\\begin{document}

${BANNER}
% PORTADA E ÍNDICE
${BANNER}
\\thispagestyle{empty}
\\begin{center}
\\vspace*{2cm}
{\\sffamily\\color{tbmuted}TECBooks -- Project Feasibility}\\\\[0.8em]
{\\Huge\\sffamily\\bfseries\\color{tbink}Modelo matemático y causal}\\\\[0.6em]
{\\LARGE\\sffamily ${escTex(data.title)}}\\\\[0.5em]
{\\sffamily\\color{tbmuted}Motor ${escTex(data.engine)} \\textbar\\ ${data.steps.length} pasos \\textbar\\ ${data.nodes.length} nodos causales}
\\vspace{1.5cm}
\\end{center}
\\tableofcontents
\\newpage

${BANNER}
% INTRODUCCIÓN
${BANNER}
\\section{Qué es este documento}

${data.intro.map(inlineTex).join('\n\n')}

\\begin{aviso}{blue}\\textsf{\\textbf{Cómo se comprueba.}}\\ ${inlineTex(data.verification)}\\end{aviso}

\\begin{aviso}{orange}\\textsf{\\textbf{Regla de lectura dinámica.}}\\ ${inlineTex(data.dynamicRule)}\\end{aviso}

\\section{Mapa rápido}

Los pasos van en el orden del código. Cada caja de paso tiene el color de su grupo en el grafo causal.

${map}

\\section{Notación}

${notation}

$\\mathbf{1}[\\cdot]$ vale 1 si la condición se cumple y 0 si no.

${BANNER}
% PASOS DEL CÁLCULO
${BANNER}
\\section{Pasos del cálculo}

${data.steps.map((step) => texStep(data, step)).join('\n\n')}

${BANNER}
% MODELO CAUSAL (página horizontal)
${BANNER}
\\begin{landscape}
\\section{Modelo causal}

Cada flecha $X\\to Y$ significa \`\`$Y$ se calcula con $X$''. Las columnas van en el
orden del cálculo; no hay ciclos, así que el modelo se calcula de una sola pasada.

\\begin{center}
\\adjustbox{max width=\\linewidth,max totalheight=0.78\\textheight}{%
\\begin{tikzpicture}[
  >={Stealth[length=2mm]},
${styles},
  e/.style={->,draw=black!40}
]
${tikzNodes}
${tikzEdges}
\\end{tikzpicture}}

\\vspace{0.6em}
{\\small\\sffamily
${legend}}
\\end{center}
\\end{landscape}

\\section{Efectos causales clave}

\\begin{itemize}[itemsep=4pt]
${data.causal.map((item) => `  \\item ${inlineTex(item)}`).join('\n')}
\\end{itemize}

${example}

\\end{document}
`
}

// ---------------------------------------------------------------------------
// Markdown + Mermaid
// ---------------------------------------------------------------------------
const mermaidLabel = (text) => String(text ?? '').replace(/"/g, "'")

function buildMd(data) {
  const edges = parseEdges(data.edges)
  const order = [
    '```mermaid',
    'flowchart TD',
    ...data.steps.map((step) => `  P${step.n}["${step.n} · ${mermaidLabel(step.title)}"]`),
    ...data.steps.slice(1).map((step, index) => `  P${data.steps[index].n} --> P${step.n}`),
    '```',
  ].join('\n')
  const subgraphs = Object.entries(GROUPS)
    .map(([key, group]) => {
      const members = data.nodes.filter((node) => node.group === key)
      if (!members.length) return ''
      return [
        `  subgraph G_${key}["${group.label}"]`,
        ...members.map((node) => `    ${node.id}["${mermaidLabel(node.label)}<br/>${mermaidLabel(node.sub ?? '')}"]`),
        '  end',
      ].join('\n')
    })
    .filter(Boolean)
  const causalGraph = ['```mermaid', 'flowchart LR', ...subgraphs, ...edges.map(([from, to]) => `  ${from} --> ${to}`), '```'].join('\n')

  const notation = [
    '| Símbolo | Significado | Origen (hoja › key) |',
    '|---|---|---|',
    ...data.notation.map(([symbol, meaning, origin]) => `| $${symbol}$ | ${mdCell(meaning)} | ${mdCell(origin)} |`),
  ].join('\n')

  const table = (t) => [
    `| ${t.head.map(mdCell).join(' | ')} |`,
    `|${t.head.map(() => '---').join('|')}|`,
    ...t.rows.map((r) => `| ${r.map(mdCell).join(' | ')} |`),
  ].join('\n')

  const back = '<sub>[↑ Volver al índice](#indice)</sub>'
  const steps = data.steps
    .map((step) =>
      [
        `<a id="paso-${step.n}"></a>`,
        '',
        `### Paso ${step.n} · ${step.title}`,
        '',
        `**Qué hace.** ${inlineMd(step.what)}`,
        step.reads ? `\n**Lee.** ${inlineMd(step.reads)}` : '',
        step.mermaid ? `\n**Diagrama**\n\n\`\`\`mermaid\n${step.mermaid.trim()}\n\`\`\`` : '',
        step.eqs?.length ? `\n**Fórmulas**\n${step.eqs.map((eq) => `\n$$\n${eq.trim()}\n$$`).join('\n')}` : '',
        step.notes?.length ? `\n**Notas**\n\n${step.notes.map((note) => `- ${inlineMd(note)}`).join('\n')}` : '',
        step.table ? `\n${table(step.table)}` : '',
        `\n> **Produce →** ${inlineMd(step.out)}`,
        `\n${back}`,
      ]
        .filter((part) => part !== '')
        .join('\n'),
    )
    .join('\n\n---\n\n')

  const map = [
    '| Paso | Qué calcula | Produce |',
    '|---:|---|---|',
    ...data.steps.map((step) => `| [${step.n}](#paso-${step.n}) | ${mdCell(step.title)} | ${mdCell(step.out)} |`),
  ].join('\n')

  const example = data.example
    ? [
        '<a id="ejemplo"></a>',
        '',
        `## Ejemplo resuelto: ${data.example.title}`,
        '',
        inlineMd(data.example.intro),
        '',
        '| Concepto | Valor |',
        '|---|---:|',
        ...data.example.rows.map(([concept, value]) => `| ${mdCell(concept)} | ${mdCell(value)} |`),
        `| **Decisión** | **${mdCell(data.example.decision)}** |`,
        '',
        `> **Lectura.** ${inlineMd(data.example.reading)}`,
      ].join('\n')
    : ''

  return `<!-- GENERADO por docs/modelos/_generador/build.mjs desde modelo.data.mjs: no editar a mano. -->
# Modelo matemático y causal: ${data.title}

${data.intro.map(inlineMd).join('\n\n')}

| Formato | Para qué |
|---|---|
| Este Markdown | Leer en GitHub o VS Code: Mermaid y fórmulas sin instalar nada |
| [${data.file}.html](${data.file}.html) | Grafo causal interactivo (clic en un nodo) |
| [${data.file}.pdf](${data.file}.pdf) | Imprimir o compartir |
| [${data.file}.tex](${data.file}.tex) | Fuente LaTeX del documento formal |

> **Cómo se comprueba.** ${inlineMd(data.verification)}

> **Regla de lectura dinámica.** ${inlineMd(data.dynamicRule)}

<a id="indice"></a>

## Índice

1. [Mapa rápido](#mapa)
2. [Modelo causal completo](#causal)
3. [Notación](#notacion)
4. [Pasos del cálculo](#pasos) (${data.steps.length} pasos)
${data.example ? '5. [Ejemplo resuelto](#ejemplo)\n' : ''}
---

<a id="mapa"></a>

## Mapa rápido

${map}

${order}

---

<a id="causal"></a>

## Modelo causal completo

Cada flecha \`X → Y\` significa "**Y se calcula con X**". El grafo no tiene ciclos: se calcula de una sola pasada.

${causalGraph}

**Efectos causales clave**

${data.causal.map((item) => `- ${inlineMd(item)}`).join('\n')}

---

<a id="notacion"></a>

## Notación

${notation}

$\\mathbf{1}[\\cdot]$ vale 1 si la condición se cumple y 0 si no.

---

<a id="pasos"></a>

## Pasos del cálculo

${steps}

---

${example}
`
}

// ---------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------
function buildHtml(data) {
  const tableHtml = (t) =>
    `<table><tr>${t.head.map((cell) => `<th>${inlineHtml(cell)}</th>`).join('')}</tr>${t.rows
      .map((r) => `<tr>${r.map((cell) => `<td>${inlineHtml(cell)}</td>`).join('')}</tr>`)
      .join('')}</table>`
  const payload = {
    steps: data.steps.map((step) => ({
      n: step.n,
      title: step.title,
      what: inlineHtml(step.what),
      reads: step.reads ? inlineHtml(step.reads) : '',
      out: inlineHtml(step.out),
      tex: step.eqs ?? [],
      notes: (step.notes ?? []).map(inlineHtml),
      table: step.table ? tableHtml(step.table) : '',
      mermaid: step.mermaid ? step.mermaid.trim() : '',
      color: GROUPS[stepGroup(data, step.n)].css,
    })),
    nodes: data.nodes,
    edges: parseEdges(data.edges),
    groups: Object.fromEntries(Object.entries(GROUPS).map(([key, group]) => [key, { label: group.label, color: group.css }])),
  }
  const json = JSON.stringify(payload).replace(/</g, '\\u003c')
  const hasMermaid = data.steps.some((step) => step.mermaid)
  const notationRows = data.notation
    .map(([symbol, meaning, origin]) => `<tr><td><span class="m" data-tex="${escHtml(symbol)}">${escHtml(symbol)}</span></td><td>${inlineHtml(meaning)}</td><td>${inlineHtml(origin)}</td></tr>`)
    .join('')
  const example = data.example
    ? `<section class="steps" id="ejemplo"><h2>Ejemplo resuelto: ${escHtml(data.example.title)}</h2><div class="card stepcard">
      <p>${inlineHtml(data.example.intro)}</p>
      <table class="wide"><tr><th>Concepto</th><th class="num">Valor</th></tr>${data.example.rows
        .map(([concept, value]) => `<tr><td>${inlineHtml(concept)}</td><td class="num">${inlineHtml(value)}</td></tr>`)
        .join('')}<tr class="decision ${decisionTone(data.example.decision)}"><th>Decisión</th><th class="num">${inlineHtml(data.example.decision)}</th></tr></table>
      <div class="callout info"><b>Lectura.</b> ${inlineHtml(data.example.reading)}</div></div></section>`
    : ''
  const toc = [
    '<a href="#notacion">Notación</a>',
    ...data.steps.map((step) => `<a href="#step-${step.n}" data-step="${step.n}"><span class="n" style="--c:${GROUPS[stepGroup(data, step.n)].css}">${step.n}</span>${escHtml(step.title)}</a>`),
    data.example ? '<a href="#ejemplo">Ejemplo resuelto</a>' : '',
  ].join('\n      ')

  return `<!DOCTYPE html>
<!-- GENERADO por docs/modelos/_generador/build.mjs desde modelo.data.mjs: no editar a mano. -->
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Modelo matemático y causal: ${escHtml(data.title)} (TECBooks)</title>
<!-- KaTeX dibuja las fórmulas (y Mermaid los diagramas de paso); sin internet se ven como texto. -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>
<style>
  :root { --ink: #1d2430; --muted: #5b6575; --line: #d8dde5; --bg: #f4f6f9; --card: #fff; --up: #3b6fd8; --down: #c2453d; --good: #2f8a4e; --bad: #c2453d; }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body { margin: 0; font: 16px/1.65 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--ink); background: var(--bg); }
  header, main { max-width: 1400px; margin: 0 auto; padding: 0 32px; }
  header { padding-top: 34px; padding-bottom: 6px; }
  main { padding-bottom: 64px; }
  .kicker { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); margin: 0 0 4px; }
  h1 { margin: 0 0 10px; font-size: 30px; line-height: 1.25; }
  header p { margin: 6px 0; max-width: 900px; }
  .badges { display: flex; gap: 8px; flex-wrap: wrap; margin: 10px 0 4px; }
  .badges span { font-size: 13px; padding: 2px 10px; border-radius: 999px; background: #e8ecf2; color: var(--muted); }
  .callouts { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 12px; margin: 16px 0 20px; }
  .callout { border-left: 4px solid var(--c, #3b6fd8); background: color-mix(in srgb, var(--c, #3b6fd8) 7%, #fff); border-radius: 0 8px 8px 0; padding: 10px 14px; }
  .callout.info { --c: #3b6fd8; }
  .callout.warn { --c: #d98a1f; }
  .callout.out { --c: #2f8a4e; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 10px; }
  .graph { padding: 10px; overflow-x: auto; }
  .toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 4px 6px 10px; }
  .toolbar button { font: inherit; padding: 5px 12px; border: 1px solid var(--line); border-radius: 6px; background: #fff; cursor: pointer; }
  .toolbar button:hover { background: #eef2f8; }
  .step-label { color: var(--muted); margin-left: 6px; }
  .legend { display: flex; gap: 14px; flex-wrap: wrap; margin-left: auto; font-size: 13px; color: var(--muted); }
  .legend span::before { content: ""; display: inline-block; width: 11px; height: 11px; border-radius: 3px; margin-right: 5px; vertical-align: -1px; background: var(--c); }
  #graph { display: block; min-width: 1100px; width: 100%; height: auto; }
  .mermaid svg { max-width: 100%; height: auto; }
  .node rect { rx: 7; stroke-width: 1.5; cursor: pointer; transition: opacity .15s; }
  .node text { font-size: 12px; pointer-events: none; }
  .node .sub { font-size: 10.5px; fill: var(--muted); }
  .edge { fill: none; stroke: #9aa4b2; stroke-width: 1.2; opacity: .55; transition: opacity .15s; }
  .dim .node:not(.on) { opacity: .18; }
  .dim .edge:not(.on) { opacity: .06; }
  .edge.on { opacity: 1; stroke-width: 2; }
  .edge.up { stroke: var(--up); }
  .edge.down { stroke: var(--down); }
  .node.sel rect { stroke-width: 3; }
  .panel { padding: 16px 18px; position: fixed; right: 16px; top: 16px; width: 420px; max-width: calc(100vw - 32px); max-height: calc(100vh - 32px); overflow: auto; box-shadow: 0 10px 30px rgba(20, 30, 50, .18); display: none; z-index: 5; }
  .panel.open { display: block; }
  .panel .close { position: absolute; right: 10px; top: 8px; border: 0; background: none; font-size: 20px; cursor: pointer; color: var(--muted); }
  .panel h2 { margin: 0 0 4px; font-size: 18px; padding-right: 20px; }
  .panel .stepname { color: var(--muted); font-size: 13px; margin-bottom: 10px; }
  .panel h3 { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); margin: 14px 0 4px; }
  .panel .katex-display { font-size: .9em; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chip { font-size: 12px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--line); cursor: pointer; background: #fafbfc; }
  .formula { overflow-x: auto; padding: 4px 0; }
  .formula code { font-size: 12.5px; white-space: pre-wrap; }
  .intro { padding: 16px 22px; margin-top: 18px; }
  .intro h2 { margin: 0 0 6px; font-size: 19px; }
  .intro ul { margin: 6px 0; padding-left: 20px; }
  .intro li { margin: 6px 0; }
  .layout { display: grid; grid-template-columns: 250px minmax(0, 1fr); gap: 32px; align-items: start; margin-top: 8px; }
  nav.toc { position: sticky; top: 16px; max-height: calc(100vh - 32px); overflow: auto; padding: 12px 8px; font-size: 14px; line-height: 1.35; }
  nav.toc .t { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); padding: 2px 8px 8px; }
  nav.toc a { display: flex; gap: 8px; align-items: flex-start; padding: 5px 8px; border-radius: 6px; color: var(--ink); text-decoration: none; }
  nav.toc a:hover { background: #eef2f8; }
  nav.toc a.here { background: #e6ecf7; font-weight: 600; }
  nav.toc .n { flex: none; width: 22px; height: 22px; line-height: 22px; border-radius: 50%; text-align: center; font-size: 11px; color: #fff; background: var(--c); }
  .content { min-width: 0; max-width: 960px; }
  section.steps { margin-top: 30px; scroll-margin-top: 12px; }
  section.steps > h2 { font-size: 23px; margin: 0 0 14px; }
  .stepcard { padding: 18px 24px 16px; margin-bottom: 18px; scroll-margin-top: 12px; border-left: 5px solid var(--c, var(--line)); }
  .sh { display: flex; align-items: center; gap: 12px; margin-bottom: 4px; }
  .sh h3 { margin: 0; font-size: 20px; line-height: 1.3; flex: 1; }
  .sh .n { flex: none; width: 34px; height: 34px; line-height: 34px; text-align: center; border-radius: 50%; background: var(--c, var(--ink)); color: #fff; font-size: 15px; font-weight: 600; }
  .sh button { font: inherit; font-size: 13px; padding: 3px 10px; border: 1px solid var(--line); border-radius: 6px; background: #fff; cursor: pointer; color: var(--muted); }
  .sh button:hover { background: #eef2f8; }
  .stepcard.active { box-shadow: 0 0 0 2px var(--down); }
  .stepcard p { margin: 4px 0 8px; }
  .lbl { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); margin: 14px 0 4px; }
  .formulas { background: #f3f5f9; border-radius: 8px; padding: 6px 14px; }
  .formulas .formula + .formula { border-top: 1px dashed var(--line); }
  ul.notes { margin: 2px 0; padding-left: 20px; color: #3e4757; font-size: 15px; }
  ul.notes li { margin: 3px 0; }
  .stepcard .callout.out { margin-top: 14px; }
  .nodes { margin-top: 10px; }
  .meta { font-size: 13px; color: var(--muted); }
  .mermaid { background: #fafbfc; border: 1px solid var(--line); border-radius: 8px; padding: 10px; overflow-x: auto; text-align: center; }
  table { border-collapse: collapse; margin: 10px 0; font-size: 15px; }
  table.wide { width: 100%; }
  th, td { border-bottom: 1px solid var(--line); padding: 7px 12px; text-align: left; vertical-align: top; }
  th { background: #e8ecf2; font-weight: 600; }
  tr:nth-child(even) td { background: #f8f9fb; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  tr.decision th { font-size: 16px; }
  tr.decision.good th { background: color-mix(in srgb, var(--good) 14%, #fff); color: var(--good); }
  tr.decision.bad th { background: color-mix(in srgb, var(--bad) 14%, #fff); color: var(--bad); }
  @media (max-width: 1000px) { .layout { display: block; } nav.toc { display: none; } }
  @media print {
    @page { size: A4; margin: 14mm 12mm; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { background: #fff; font-size: 11pt; line-height: 1.5; }
    header, main { max-width: none; padding: 0; }
    .toolbar, .panel, nav.toc, .sh button, .graph .meta { display: none !important; }
    .layout { display: block; }
    .content { max-width: none; }
    .graph { border: 0; padding: 0; break-after: page; }
    #graph { min-width: 0; }
    .card, .callout, .formulas, .mermaid, table, tr { break-inside: avoid; }
    .stepcard { border-top: 1px solid var(--line); border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); }
    h2, .sh { break-after: avoid; }
    a { color: inherit; text-decoration: none; }
  }
</style>
</head>
<body>
<header>
  <p class="kicker">TECBooks · Project Feasibility</p>
  <h1>Modelo matemático y causal: ${escHtml(data.title)}</h1>
  <div class="badges"><span>Motor ${escHtml(data.engine)}</span><span>${data.steps.length} pasos</span><span>${data.nodes.length} nodos causales</span></div>
  ${data.intro.map((paragraph) => `<p>${inlineHtml(paragraph)}</p>`).join('\n  ')}
</header>
<main>
  <div class="callouts">
    <div class="callout info"><b>Cómo se comprueba.</b> ${inlineHtml(data.verification)}</div>
    <div class="callout warn"><b>Regla de lectura dinámica.</b> ${inlineHtml(data.dynamicRule)}</div>
  </div>

  <div class="card graph">
    <div class="toolbar">
      <button id="prev">◀ Paso anterior</button>
      <button id="next">Paso siguiente ▶</button>
      <button id="reset">Ver todo</button>
      <span class="step-label" id="stepLabel">Haz clic en un nodo o recorre los pasos.</span>
      <div class="legend" id="legend"></div>
    </div>
    <svg id="graph" role="img" aria-label="Grafo causal del modelo"></svg>
    <p class="meta" style="padding:0 8px">Cada flecha X → Y significa «Y se calcula con X». Al seleccionar un nodo, en azul se ve de qué depende y en rojo a qué alimenta. El grafo no tiene ciclos: se calcula de una sola pasada, de izquierda a derecha.</p>
  </div>
  <aside class="card panel" id="panel"></aside>

  <div class="card intro">
    <h2>Efectos causales clave</h2>
    <ul>${data.causal.map((item) => `<li>${inlineHtml(item)}</li>`).join('')}</ul>
  </div>

  <div class="layout">
    <nav class="toc card" id="toc">
      <div class="t">Contenido</div>
      ${toc}
    </nav>
    <div class="content">
      <section class="steps" id="notacion">
        <h2>Notación</h2>
        <div class="card stepcard"><table class="wide"><tr><th>Símbolo</th><th>Significado</th><th>Origen (hoja › key)</th></tr>${notationRows}</table>
        <p class="meta"><span class="m" data-tex="\\mathbf{1}[\\cdot]"></span> vale 1 si la condición se cumple y 0 si no.</p></div>
      </section>

      <section class="steps">
        <h2>Pasos del cálculo, en orden</h2>
        <div id="steps"></div>
      </section>
      ${example}
    </div>
  </div>
</main>

<script>
const DATA = ${json}
const { steps: STEPS, nodes: NODES, edges: EDGES, groups: GROUPS } = DATA
const byId = Object.fromEntries(NODES.map((node) => [node.id, node]))
const stepByN = Object.fromEntries(STEPS.map((step) => [step.n, step]))
const parents = (id) => EDGES.filter(([, to]) => to === id).map(([from]) => from)
const children = (id) => EDGES.filter(([from]) => from === id).map(([, to]) => to)
const closure = (id, next) => {
  const seen = new Set()
  const walk = (current) => next(current).forEach((other) => { if (!seen.has(other)) { seen.add(other); walk(other) } })
  walk(id)
  return seen
}
function tex(target, source, display = true) {
  if (window.katex) {
    try { window.katex.render(source, target, { displayMode: display, throwOnError: false }); return } catch (_) { /* texto */ }
  }
  target.textContent = source
}
const renderInline = (root = document) => root.querySelectorAll('.m').forEach((span) => tex(span, span.dataset.tex, false))

document.getElementById('legend').innerHTML = Object.values(GROUPS).map((g) => \`<span style="--c:\${g.color}">\${g.label}</span>\`).join('')

// --- layout por capas ---
const depth = {}
const depthOf = (id) => (depth[id] ??= parents(id).length ? 1 + Math.max(...parents(id).map(depthOf)) : 0)
NODES.forEach((node) => depthOf(node.id))
const columns = []
NODES.forEach((node) => (columns[depth[node.id]] ??= []).push(node))
const W = 140, H = 44, GAP_X = 50, GAP_Y = 16, PAD = 18
const position = {}
const height = Math.max(...columns.map((column) => column.length)) * (H + GAP_Y) + PAD * 2
const avgParentY = (id) => {
  const ys = parents(id).map((p) => position[p]?.y).filter((y) => y !== undefined)
  return ys.length ? ys.reduce((a, b) => a + b, 0) / ys.length : 0
}
columns.forEach((column, c) => {
  if (c > 0) column.sort((a, b) => avgParentY(a.id) - avgParentY(b.id))
  const top = (height - column.length * (H + GAP_Y) + GAP_Y) / 2
  column.forEach((node, r) => { position[node.id] = { x: PAD + c * (W + GAP_X), y: top + r * (H + GAP_Y) } })
})
const width = PAD * 2 + columns.length * (W + GAP_X) - GAP_X

// --- dibujo ---
const NS = 'http://www.w3.org/2000/svg'
const svg = document.getElementById('graph')
svg.setAttribute('viewBox', \`0 0 \${width} \${height}\`)
const el = (name, attrs, parent) => {
  const node = document.createElementNS(NS, name)
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v))
  parent.appendChild(node)
  return node
}
const marker = el('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, el('defs', {}, svg))
el('path', { d: 'M0,0 L10,5 L0,10 z', fill: '#9aa4b2' }, marker)
const edgeLayer = el('g', {}, svg)
const nodeLayer = el('g', {}, svg)
const edgeEls = EDGES.map(([from, to]) => {
  const a = position[from], b = position[to]
  const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x - 2, y2 = b.y + H / 2, mx = (x1 + x2) / 2
  return { from, to, path: el('path', { class: 'edge', d: \`M\${x1},\${y1} C\${mx},\${y1} \${mx},\${y2} \${x2},\${y2}\`, 'marker-end': 'url(#arrow)' }, edgeLayer) }
})
const nodeEls = {}
NODES.forEach((node) => {
  const { x, y } = position[node.id]
  const color = GROUPS[node.group].color
  const g = el('g', { class: 'node', transform: \`translate(\${x},\${y})\`, tabindex: 0 }, nodeLayer)
  el('rect', { width: W, height: H, fill: color + '1f', stroke: color }, g)
  el('text', { x: 10, y: 18, 'font-weight': 600 }, g).textContent = node.label
  el('text', { x: 10, y: 34, class: 'sub' }, g).textContent = node.sub ?? ''
  g.addEventListener('click', () => select(node.id))
  g.addEventListener('keydown', (event) => { if (event.key === 'Enter') select(node.id) })
  nodeEls[node.id] = g
})

// --- selección ---
const panel = document.getElementById('panel')
const stepIndex = STEPS.map((step) => step.n)
let current = -1
function clear() {
  svg.classList.remove('dim')
  Object.values(nodeEls).forEach((g) => g.classList.remove('on', 'sel'))
  edgeEls.forEach(({ path }) => path.classList.remove('on', 'up', 'down'))
  document.querySelectorAll('.stepcard').forEach((card) => card.classList.remove('active'))
}
function highlight(ids, stepN) {
  clear()
  svg.classList.add('dim')
  const up = new Set(), down = new Set()
  ids.forEach((id) => { closure(id, parents).forEach((p) => up.add(p)); closure(id, children).forEach((c) => down.add(c)) })
  new Set([...ids, ...up, ...down]).forEach((id) => nodeEls[id].classList.add('on'))
  ids.forEach((id) => nodeEls[id].classList.add('sel'))
  edgeEls.forEach(({ from, to, path }) => {
    if ((up.has(from) || ids.includes(from)) && (ids.includes(to) || up.has(to)) && !down.has(to)) path.classList.add('on', 'up')
    else if ((ids.includes(from) || down.has(from)) && down.has(to)) path.classList.add('on', 'down')
  })
  document.getElementById('step-' + stepN)?.classList.add('active')
}
const chips = (title, ids) => ids.length ? \`<h3>\${title}</h3><div class="chips">\${ids.map((id) => \`<span class="chip" data-id="\${id}">\${byId[id].label}</span>\`).join('')}</div>\` : ''
function showStep(step, nodeId) {
  panel.classList.add('open')
  panel.innerHTML = \`<button class="close" aria-label="Cerrar">×</button>
    <h2>\${nodeId ? byId[nodeId].label : step.title}</h2>
    <div class="stepname">Paso \${step.n} · \${step.title}</div>
    <p>\${step.what}</p>
    \${step.reads ? \`<p><b>Lee:</b> \${step.reads}</p>\` : ''}
    <div id="panelTex"></div>
    <p><b>Produce:</b> \${step.out}</p>
    \${nodeId ? chips('Se calcula con', parents(nodeId)) + chips('Alimenta a', children(nodeId)) : ''}
    <p style="margin-top:14px"><a href="#step-\${step.n}">Ver el paso \${step.n} completo ↓</a></p>\`
  const box = panel.querySelector('#panelTex')
  step.tex.forEach((source) => { const div = document.createElement('div'); div.className = 'formula'; box.appendChild(div); tex(div, source) })
  renderInline(panel)
  panel.querySelectorAll('.chip').forEach((chip) => chip.addEventListener('click', () => select(chip.dataset.id)))
  panel.querySelector('.close').addEventListener('click', reset)
}
function select(id) {
  const node = byId[id]
  current = stepIndex.indexOf(node.step)
  highlight([id], node.step)
  showStep(stepByN[node.step], id)
  document.getElementById('stepLabel').textContent = \`Nodo: \${node.label} (paso \${node.step})\`
}
function goStep(index) {
  current = Math.max(0, Math.min(STEPS.length - 1, index))
  const step = STEPS[current]
  const ids = NODES.filter((node) => node.step === step.n).map((node) => node.id)
  if (ids.length) highlight(ids, step.n); else { clear(); document.getElementById('step-' + step.n)?.classList.add('active') }
  showStep(step)
  document.getElementById('stepLabel').textContent = \`Paso \${step.n} de \${STEPS.at(-1).n}: \${step.title}\`
}
function reset() {
  clear()
  current = -1
  panel.classList.remove('open')
  document.getElementById('stepLabel').textContent = 'Haz clic en un nodo o recorre los pasos.'
}
document.getElementById('next').addEventListener('click', () => goStep(current + 1))
document.getElementById('prev').addEventListener('click', () => goStep(current <= 0 ? 0 : current - 1))
document.getElementById('reset').addEventListener('click', reset)
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') reset() })

// --- pasos ---
const stepsBox = document.getElementById('steps')
const block = (label, html) => \`<div class="lbl">\${label}</div>\${html}\`
STEPS.forEach((step, index) => {
  const card = document.createElement('div')
  card.className = 'card stepcard'
  card.id = 'step-' + step.n
  card.style.setProperty('--c', step.color)
  const nodeIds = NODES.filter((node) => node.step === step.n).map((node) => node.id)
  card.innerHTML = [
    \`<div class="sh"><span class="n">\${step.n}</span><h3>\${step.title}</h3><button type="button">Ver en el grafo ↑</button></div>\`,
    block('Qué hace', \`<p>\${step.what}</p>\`),
    step.reads ? block('Lee', \`<p>\${step.reads}</p>\`) : '',
    step.mermaid ? block('Diagrama', '<pre class="mermaid"></pre>') : '',
    step.tex.length ? block('Fórmulas', '<div class="formulas"></div>') : '',
    step.notes.length ? block('Notas', \`<ul class="notes">\${step.notes.map((note) => \`<li>\${note}</li>\`).join('')}</ul>\`) : '',
    step.table,
    \`<div class="callout out"><b>Produce →</b> \${step.out}</div>\`,
    nodeIds.length ? \`<div class="chips nodes">\${nodeIds.map((id) => \`<span class="chip" data-id="\${id}">\${byId[id].label}</span>\`).join('')}</div>\` : '',
  ].join('')
  if (step.mermaid) card.querySelector('.mermaid').textContent = step.mermaid
  const formulas = card.querySelector('.formulas')
  step.tex.forEach((source) => { const div = document.createElement('div'); div.className = 'formula'; div.dataset.tex = source; formulas.appendChild(div) })
  const toGraph = () => { goStep(index); document.querySelector('.graph').scrollIntoView({ behavior: 'smooth' }) }
  card.querySelector('.sh button').addEventListener('click', toGraph)
  card.querySelectorAll('.chip').forEach((chip) => chip.addEventListener('click', () => { select(chip.dataset.id); document.querySelector('.graph').scrollIntoView({ behavior: 'smooth' }) }))
  stepsBox.appendChild(card)
})
const renderAll = () => { document.querySelectorAll('[data-tex]:not(.m)').forEach((div) => tex(div, div.dataset.tex)); renderInline() }
renderAll()
window.addEventListener('load', renderAll)

// --- índice: marca el paso visible ---
const tocLinks = Object.fromEntries([...document.querySelectorAll('#toc a[data-step]')].map((a) => [a.dataset.step, a]))
if ('IntersectionObserver' in window) {
  const seen = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (!entry.isIntersecting) return
    Object.values(tocLinks).forEach((a) => a.classList.remove('here'))
    tocLinks[entry.target.id.slice(5)]?.classList.add('here')
  }), { rootMargin: '-15% 0px -70% 0px' })
  document.querySelectorAll('.stepcard[id^="step-"]').forEach((card) => seen.observe(card))
}
</script>
${hasMermaid ? `<script type="module">
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs'
mermaid.initialize({ startOnLoad: false, theme: 'neutral' })
// Uno por uno y con id propio: en paralelo los diagramas se pisan entre sí.
const boxes = [...document.querySelectorAll('pre.mermaid')]
for (const [index, box] of boxes.entries()) {
  try {
    const { svg } = await mermaid.render('mmd-' + index, box.textContent)
    box.innerHTML = svg
    box.dataset.processed = 'true'
  } catch (error) { box.dataset.error = String(error) }
}
document.body.dataset.ready = 'true'
</script>` : ''}
</body>
</html>
`
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
// PDF: imprime el HTML con Chrome/Edge sin interfaz (KaTeX y Mermaid se cargan
// del CDN, así que necesita internet). Ruta del navegador: variable CHROME o la
// instalación habitual de Windows/macOS/Linux.
const BROWSERS = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean)

function printPdf(htmlFile, pdfFile) {
  const browser = BROWSERS.find((candidate) => fs.existsSync(candidate))
  if (!browser) throw new Error('No encontré Chrome ni Edge; define la variable CHROME con su ruta.')
  execFileSync(browser, [
    '--headless=new',
    '--disable-gpu',
    '--no-pdf-header-footer',
    '--print-to-pdf-no-header',
    '--virtual-time-budget=20000',
    `--print-to-pdf=${pdfFile}`,
    pathToFileURL(htmlFile).href,
  ], { stdio: 'ignore', timeout: 120000 })
  if (!fs.existsSync(pdfFile)) throw new Error(`Chrome no generó ${pdfFile}`)
}

const args = process.argv.slice(2)
const withPdf = args.includes('--pdf')
const wanted = args.filter((arg) => !arg.startsWith('--'))
const families = fs
  .readdirSync(ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(ROOT, entry.name, 'modelo.data.mjs')))
  .map((entry) => entry.name)
  .filter((name) => wanted.length === 0 || wanted.includes(name))

for (const family of families) {
  const folder = path.join(ROOT, family)
  const data = (await import(pathToFileURL(path.join(folder, 'modelo.data.mjs')).href)).default
  checkData(data)
  fs.writeFileSync(path.join(folder, `${data.file}.tex`), buildTex(data))
  fs.writeFileSync(path.join(folder, `${data.file}.md`), buildMd(data))
  fs.writeFileSync(path.join(folder, `${data.file}.html`), buildHtml(data))
  if (withPdf) printPdf(path.join(folder, `${data.file}.html`), path.join(folder, `${data.file}.pdf`))
  console.log(`${family}: ${data.file}.tex, .md, .html${withPdf ? ', .pdf' : ''} (${data.steps.length} pasos, ${data.nodes.length} nodos)`)
}
