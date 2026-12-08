import React, { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  createProgramRequest,
  getFileGateError,
  getProgramFileCountError,
  parseNovusProjectFile,
  validateProgram,
  Logger,
} from '@/sims/project-feasibility'
import { isSessionInvalidError } from '@/utils/worker.util'

const logger = new Logger('Staging')

const StagingContext = createContext(null)

export function useStaging() {
  const context = useContext(StagingContext)
  if (!context) {
    throw new Error('useStaging must be used within StagingProvider')
  }
  return context
}

export function StagingProvider({ children }) {
  const queryClient = useQueryClient()
  const [programName, setProgramName] = useState('')
  const [items, setItems] = useState([])
  const [fileErrors, setFileErrors] = useState([])
  const [confirmError, setConfirmError] = useState(null)
  const [isParsing, setIsParsing] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const addFiles = useCallback(async (files) => {
    const incoming = Array.from(files ?? [])
    if (!incoming.length) return

    setConfirmError(null)
    const countError = getProgramFileCountError([
      ...items,
      ...incoming,
    ])
    if (countError && incoming.length + items.length > 10) {
      setFileErrors([{ fileName: '', messages: [countError] }])
      return
    }

    setIsParsing(true)
    const nextErrors = []
    const accepted = []

    for (const file of incoming) {
      const gate = getFileGateError(file)
      if (gate) {
        nextErrors.push({ fileName: file.name, messages: [gate] })
        continue
      }
      const { project, validation, yearZero, template, strategy } = await parseNovusProjectFile(file)
      if (!project) {
        nextErrors.push({
          fileName: file.name,
          messages: validation.errors?.length ? validation.errors : ['Could not parse the file'],
        })
        continue
      }
      // Staged even when invalid: most errors are year problems the user
      // fixes by picking another year zero (re-parse, see setYearZero) -
      // canConfirm still requires every staged item to be valid.
      accepted.push({ fileName: file.name, file, project, validation, yearZero, template, strategy })
      logger.info('staged project CBM (client, before POST)', {
        fileName: file.name,
        yearZero,
        errors: validation.errors,
        warnings: validation.warnings,
        derivedBase: project.derivedBase,
        project,
      })
    }

    setItems((prev) => [...prev, ...accepted])
    setFileErrors(nextErrors)
    setIsParsing(false)
  }, [items])

  // Re-reads one staged workbook against the horizon the user picked:
  // { yearZero, projectionYears } - either one, the other keeps its value.
  const setHorizon = useCallback(async (index, changes) => {
    const item = items[index]
    if (!item) return
    const options = {
      yearZero: changes.yearZero ?? item.yearZero?.selected,
      projectionYears: changes.projectionYears ?? item.yearZero?.projectionYears,
    }
    setIsParsing(true)
    try {
      const { project, validation, yearZero, template, strategy } = await parseNovusProjectFile(item.file, options)
      if (!project) return
      setItems((prev) =>
        prev.map((current, i) => (i === index ? { ...current, project, validation, yearZero, template, strategy } : current)),
      )
    } finally {
      setIsParsing(false)
    }
  }, [items])

  const remove = useCallback((index) => {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }, [])

  const canConfirm = useMemo(() => {
    const nameOk = Boolean(programName.trim())
    const hasProjects = items.length > 0
    const allValid = items.every((item) => item.validation?.valid)
    return nameOk && hasProjects && allValid && !isParsing && !isSubmitting
  }, [programName, items, isParsing, isSubmitting])

  const confirm = useCallback(async () => {
    setConfirmError(null)
    const payload = {
      name: programName.trim(),
      projects: items.map(({ project, fileName }) => {
        const { derivedBase: _derivedBase, ...cbm } = project
        const name = String(
          project.metadata?.name || project.general?.company_name || fileName || 'Project',
        ).trim()
        return {
          name: name || 'Project',
          cbm,
        }
      }),
      files: items.map(({ file }) => file),
    }
    const programCheck = validateProgram(payload)
    if (!programCheck.valid) {
      setConfirmError(programCheck.errors.join('. '))
      return null
    }
    logger.info('POST /api/programs payload (derivedBase stripped)', {
      name: payload.name,
      fileNames: payload.files.map((file) => file.name),
      projects: payload.projects,
    })
    setIsSubmitting(true)
    try {
      const createdProgram = await createProgramRequest(payload)
      await queryClient.invalidateQueries({ queryKey: ['programs'] })
      setItems([])
      setFileErrors([])
      return createdProgram
    } catch (error) {
      const message =
        isSessionInvalidError(error)
          ? 'Sign in to upload the program'
          : error.response?.data?.error || error.message || 'Could not save the program'
      setConfirmError(message)
      return null
    } finally {
      setIsSubmitting(false)
    }
  }, [programName, items, queryClient])

  const value = {
    programName,
    setProgramName,
    items,
    fileErrors,
    confirmError,
    isParsing,
    isSubmitting,
    canConfirm,
    addFiles,
    setHorizon,
    remove,
    confirm,
  }

  return <StagingContext.Provider value={value}>{children}</StagingContext.Provider>
}
