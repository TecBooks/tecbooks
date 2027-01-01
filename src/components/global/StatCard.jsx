import React from 'react'

/** One figure with its label (MARR, IRR, NPV...). `highlight` = amber card. */
function StatCard({ label, value, highlight = false }) {
  return (
    <div
      className={`h-full rounded-xl border p-3 ${
        highlight ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50/60'
      }`}
    >
      <p className="text-[15px] text-slate-500">{label}</p>
      <p className="mt-0.5 text-[19px] font-semibold text-slate-900 tabular-nums">{value}</p>
    </div>
  )
}

export default StatCard
