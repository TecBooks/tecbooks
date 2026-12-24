import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import useTableRows from './useTableRows.js'
import { replaceTableRowsRequest } from '@/sims/project-feasibility/api/rows.api.js'
import {
  STANDARD_EDITS_TABLE_KEY,
  editsFromRows,
  rowsFromEdits,
} from '@/sims/project-feasibility/standard/standardEdits.js'

const SAVE_DEBOUNCE_MS = 800

/**
 * Input-cell edits of a Standard project (standardEdits.js), saved in D1
 * row_table. Same guards as useOverridesSync: nothing is written before the
 * saved edits are loaded (an empty PUT is a DELETE), and a pending save is
 * flushed when leaving the project.
 *
 * @returns {{ edits: Record<string, number>, ready: boolean, setEdit: Function, resetEdits: Function }}
 */
export default function useStandardEdits(gameId) {
  const queryClient = useQueryClient()
  const { data, isSuccess } = useTableRows(gameId)
  const [edits, setEdits] = useState({})
  const hydratedFor = useRef(null)
  const dirty = useRef(false)
  const saveTimer = useRef(null)
  const pendingSave = useRef(null)

  useEffect(() => {
    if (!isSuccess || hydratedFor.current === gameId) return
    hydratedFor.current = gameId
    dirty.current = false
    setEdits(editsFromRows(data?.[STANDARD_EDITS_TABLE_KEY]))
  }, [isSuccess, data, gameId])

  const save = useCallback(
    (targetGameId, next) => {
      const rows = rowsFromEdits(next)
      // Keep the cached GET in step, so coming back to the project shows them.
      queryClient.setQueryData(['table-rows', targetGameId], (current) => ({
        ...(current ?? {}),
        [STANDARD_EDITS_TABLE_KEY]: rows,
      }))
      return replaceTableRowsRequest(targetGameId, STANDARD_EDITS_TABLE_KEY, rows)
    },
    [queryClient],
  )

  useEffect(() => {
    if (hydratedFor.current !== gameId || !dirty.current) return
    if (!Number.isInteger(gameId) || gameId < 1) return
    clearTimeout(saveTimer.current)
    pendingSave.current = { gameId, edits }
    saveTimer.current = setTimeout(() => {
      pendingSave.current = null
      save(gameId, edits)
    }, SAVE_DEBOUNCE_MS)
    return () => clearTimeout(saveTimer.current)
  }, [edits, gameId, save])

  useEffect(() => {
    return () => {
      const pending = pendingSave.current
      if (!pending) return
      pendingSave.current = null
      save(pending.gameId, pending.edits)
    }
  }, [gameId, save])

  const setEdit = useCallback((key, value) => {
    dirty.current = true
    setEdits((current) => ({ ...current, [key]: value }))
  }, [])

  const resetEdits = useCallback(() => {
    dirty.current = true
    setEdits({})
  }, [])

  return { edits, ready: hydratedFor.current === gameId, setEdit, resetEdits }
}
