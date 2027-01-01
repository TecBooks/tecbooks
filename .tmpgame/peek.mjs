import fs from 'fs'
import * as XLSX from 'xlsx'
import { StandardReader } from '/src/sims/project-feasibility/domain/readers/StandardReader.js'
for (const name of ['human_capital','real_estate','agribusiness','transformative','f1_manufacturing']) {
  const wb = XLSX.read(fs.readFileSync(`src/test-fixtures/standard/${name}.xlsx`), { type: 'buffer' })
  const r = new StandardReader().read(wb, { fileName: name })
  const cbm = r.project ?? r.cbm ?? r
  console.log('==', name, Object.keys(r), cbm.metadata?.family, Object.keys(cbm.standard?.sheets ?? {}))
  for (const [sn, sh] of Object.entries(cbm.standard?.sheets ?? {})) {
    if (!/demand|premises/i.test(sn)) continue
    sh.tables.forEach((t, ti) => console.log('  ', sn, ti, t.title, 'years', t.years.length, 'rows', t.rows.slice(0,4).map(r => r.key + ':' + JSON.stringify(r.byYear ?? {}).slice(0,40))))
  }
}
