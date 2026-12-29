import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { currentSessionRequest, logoutRequest } from '@/sims/project-feasibility/api/auth.api'
import { resetSessionInvalidGuard, setSessionInvalidHandler } from '@/utils/worker.util'
import { LEGACY_USER_STORAGE_KEY } from '../utils/constants/network.js'

const AuthContext = createContext()


export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}

export const AuthProvider = ({ children }) => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const authChangedDuringRestore = useRef(false)

  const login = useCallback((safeUser) => {
    resetSessionInvalidGuard()
    authChangedDuringRestore.current = true
    setUser(safeUser)
    setIsLoading(false)
  }, [])

  const logout = useCallback(async () => {
    try {
      await logoutRequest()
    } catch (err) {
      console.error('logout request failed', err)
    }
    authChangedDuringRestore.current = true
    localStorage.removeItem(LEGACY_USER_STORAGE_KEY)
    setUser(null)
    setIsLoading(false)
    queryClient.clear()
  }, [queryClient])

  useEffect(() => {
    setSessionInvalidHandler(async () => {
      await logout()
      navigate('/login', { replace: true })
    })
    return () => setSessionInvalidHandler(null)
  }, [logout, navigate])

  useEffect(() => {
    let active = true
    localStorage.removeItem(LEGACY_USER_STORAGE_KEY)

    currentSessionRequest()
      .then(({ user: currentUser }) => {
        if (active && !authChangedDuringRestore.current) setUser(currentUser)
      })
      .catch((error) => {
        if (active && !authChangedDuringRestore.current) {
          setUser(null)
          console.error('session restore failed', error)
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, isLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}
