import fs from 'fs'
import { parseNovusProject } from '/src/sims/project-feasibility/parse/parseNovusProject.js'
const { project } = parseNovusProject(fs.readFileSync('public/official-input-template.xlsx'))
console.log(JSON.stringify(project.bom.parts[0]), project.bom.parts.length)
console.log(Object.keys(project.premises).slice(0,40).join(','))
console.log(JSON.stringify(project.employees[0]))
console.log(project.timeline.years)
