import React from 'react'
import { Box, Typography } from '@mui/material'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import formatCurrency from '@/utils/sims/program/formatCurrency.util'
import { buildBreakEvenSeries } from './computeBreakEven.js'

/** Axis label: MX$160M, not MX$160,000,000.00 (it does not fit the axis). */
const compactMoney = (value, currency = 'USD') =>
  Number(value).toLocaleString('en-US', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 })

/**
 * RF-62: "Punto de Equilibrio" chart (Estado R rows 64+, without exposing the
 * underlying units-sold table itself - RF-61, deliberately left out).
 */
function BreakEvenChart({ fixedCosts, variableCostPerUnit, salePrice, breakEvenUnits, currency, title = 'Punto de Equilibrio' }) {
  const money = (value) => formatCurrency(value, currency)
  const data = buildBreakEvenSeries({ fixedCosts, variableCostPerUnit, salePrice, breakEvenUnits })

  return (
    <Box sx={{ mt: 3 }}>
      <Typography variant="h6" sx={{ fontWeight: 600, fontSize: 19, color: '#073a5a', mb: 1 }}>
        {title}
      </Typography>
      <ResponsiveContainer width="100%" height={320}>
        <LineChart data={data} margin={{ top: 10, right: 24, left: 8, bottom: 8 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="units" tick={{ fontSize: 14 }} />
          {/* tickFormatter passes (value, index): never hand it formatCurrency itself (index → currency → "—"). */}
          <YAxis tickFormatter={(value) => compactMoney(value, currency)} tick={{ fontSize: 14 }} width={112} />
          <Tooltip formatter={(value) => money(value)} labelFormatter={(units) => `${units} units`} contentStyle={{ fontSize: 15 }} />
          <Legend wrapperStyle={{ fontSize: 15 }} />
          <Line type="monotone" dataKey="Cost" stroke="#073a5a" strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="Sales" stroke="#0891b2" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </Box>
  )
}

export default BreakEvenChart
